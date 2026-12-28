import { openai } from "@ai-sdk/openai";
import { embed } from "ai";
import { config } from "@/lib/config";
import { RAGServiceError } from "@/lib/errors";
import { createLogger, type Logger } from "@/lib/logger";
import { getPineconeIndex, type PineconeIndex } from "@/lib/pinecone";
import { prisma } from "@/lib/prisma";
import { sanitizeForExternalAI } from "@/lib/security/sanitize-for-ai";
import { truncateForLlmContext } from "@/lib/security/prompt-context";
import { embedQueryTextCached } from "@/lib/ai/embedding-cache";
import { formatSourceTitle, selectRelevantChunks } from "@/lib/services/rag-relevance";
import {
  canonicalSpecialtyName,
  EMPATHY_SPECIALTY,
  isPlaceholderGuidelineLabel,
  isUniversalSpecialty,
  pineconeSpecialtyInFilter,
  specialtyScopeValues,
  UNIVERSAL_SPECIALTY,
} from "@/lib/services/specialty-scope";

const LEGAL_TOP_K = 8;
const PROTOCOL_TOP_K = 4;
const ECONOMIC_TOP_K = 4;
/** Candidati per ogni posto: una parte cade perché bibliografia, indice o fuori tema. */
const CANDIDATE_FACTOR = 4;
const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;

/**
 * Legal RAG cosine floor for `text-embedding-3-small` on clinical-legal queries.
 * 0.70 dropped indexed statute PDFs; 0.40 keeps them without loosening clinical/economic (0.35).
 */
export const SIMILARITY_THRESHOLD_LEGAL = 0.40;

/**
 * Clinical protocol / general guideline retrieval threshold (unchanged baseline).
 */
export const SIMILARITY_THRESHOLD_PROTOCOL = 0.35;

/** @deprecated Prefer {@link SIMILARITY_THRESHOLD_PROTOCOL}. */
const MIN_PINECONE_SIMILARITY = SIMILARITY_THRESHOLD_PROTOCOL;

export type GuidelineChunk = {
  content: string;
  /** Source document title (fonte). */
  title: string;
  tags: string[];
  documentId?: string;
  kind: "legal" | "protocol" | "economic";
  /** Unique Pinecone vector / chunk id (e.g. `{documentId}-{index}`). */
  chunkId?: string;
  /** Normative section when present in vector metadata or inferred from text. */
  section?: string;
  /** Article / comma reference when present in metadata or inferred. */
  article?: string;
  /** Publication or normative year when present in metadata or inferred. */
  year?: number | string;
  /** Original source label (PDF filename, citation string, …). */
  sourceName?: string;
};

export type GuidelineRetrievalSection = {
  chunks: GuidelineChunk[];
  sources: string[];
  combinedText: string;
  source: "pinecone" | "postgres" | "none";
  /** True when at least one chunk passed retrieval + confidence filters. */
  hasContext: boolean;
  /** Count of accepted source titles (0 ⇒ soft-fail for this section). */
  ragSourcesCount: number;
};

export type RelevantGuidelines = {
  query: string;
  legal: GuidelineRetrievalSection;
  protocol: GuidelineRetrievalSection;
  /** Specialty-scoped legal corpus available for evaluation. */
  hasLegalContext: boolean;
  /** Specialty-scoped clinical protocol corpus available for evaluation. */
  hasProtocolContext: boolean;
  /** Tariffari / Note AIFA, inclusa la knowledge base condivisa `generale`. */
  economic: GuidelineRetrievalSection;
  hasEconomicContext: boolean;
};

export type GetRelevantGuidelinesParams = {
  finalDiagnosis?: string;
  caseContext?: string;
  /** Diagnosi, condizione e titolo del caso. Esclude i documenti dedicati ad altre patologie. */
  caseTopic?: string;
  reportText?: string;
  tags?: string[];
  /** Canonical specialty id from `MedicalSpecialty`. */
  specialtyId?: string;
  /** Human-readable specialty name (e.g. "Cardiologia"). */
  specialtyName?: string;
  /**
   * Comorbidities. Slugs or labels such as "cardiologia" / "Cardiologia".
   * Expanded into the Pinecone specialty `$in` filter together with
   * `generale` and `empatia`.
   */
  secondarySpecialties?: string[];
};

export type GuidelineDocumentRecord = {
  id: string;
  title: string;
  tags: string[];
  text: string;
};

/** Persistence port for active guideline documents (PostgreSQL via Prisma). */
export type GuidelineDocumentStore = {
  findActiveDocuments(): Promise<GuidelineDocumentRecord[]>;
};

export type EmbedFn = (params: {
  model: ReturnType<typeof openai.embedding>;
  value: string;
}) => Promise<{ embedding: number[] }>;

export type RagServiceDeps = {
  guidelineStore: GuidelineDocumentStore;
  getPineconeIndex: () => PineconeIndex | null;
  embed: EmbedFn;
  isPineconeConfigured: boolean;
  logger: Logger;
};

type PineconeMetadata = {
  content?: string;
  title?: string;
  tags?: string | string[];
  documentId?: string;
  medicalSpecialtyId?: string;
  specialty?: string;
  /** LEGAL | CLINICAL | ECONOMIC, written at ingest. Sole pillar discriminator. */
  pillar?: string;
  /** Extended citation metadata (ingested or legacy aliases). */
  section?: string;
  sez?: string;
  article?: string;
  articolo?: string;
  year?: string | number;
  anno?: string | number;
  source?: string;
  sourceName?: string;
  chunkId?: string;
};

function optionalMetaString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function optionalMetaYear(value: unknown): number | string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^(19|20)\d{2}$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

/** Infer article / section / year from normative text when metadata lacks them. */
function inferLegalCitationFromText(text: string): {
  article?: string;
  section?: string;
  year?: number;
} {
  const articleMatch = text.match(
    /\b(?:Art\.?|Articolo)\s*(\d+(?:\s*(?:bis|ter|quater))?)/i,
  );
  const sectionMatch = text.match(/\bSez(?:ione)?\.?\s*([A-Za-z0-9]+|\d+)/i);
  const yearMatch = text.match(/\b((?:19|20)\d{2})\b/);
  return {
    ...(articleMatch?.[1]
      ? { article: `Art. ${articleMatch[1].replace(/\s+/g, " ").trim()}` }
      : {}),
    ...(sectionMatch?.[1] ? { section: `Sezione ${sectionMatch[1]}` } : {}),
    ...(yearMatch?.[1] ? { year: Number(yearMatch[1]) } : {}),
  };
}

/**
 * Maps Pinecone match id + metadata into extended {@link GuidelineChunk} citation fields.
 * Prefers explicit vector metadata; falls back to inference from title/content.
 */
function mapPineconeChunkCitation(
  matchId: string | undefined,
  metadata: PineconeMetadata,
  title: string,
  content: string,
): Pick<GuidelineChunk, "chunkId" | "section" | "article" | "year" | "sourceName"> {
  const inferred = inferLegalCitationFromText(`${title}\n${content}`);
  const chunkId =
    optionalMetaString(metadata.chunkId) ??
    (typeof matchId === "string" && matchId.trim() ? matchId.trim() : undefined);

  return {
    chunkId,
    section:
      optionalMetaString(metadata.section) ??
      optionalMetaString(metadata.sez) ??
      inferred.section,
    article:
      optionalMetaString(metadata.article) ??
      optionalMetaString(metadata.articolo) ??
      inferred.article,
    year:
      optionalMetaYear(metadata.year) ??
      optionalMetaYear(metadata.anno) ??
      inferred.year,
    sourceName:
      optionalMetaString(metadata.sourceName) ?? optionalMetaString(metadata.source),
  };
}

function formatChunkCitationHeader(chunk: GuidelineChunk): string {
  const parts = [chunk.title];
  if (chunk.article) parts.push(chunk.article);
  if (chunk.section) parts.push(chunk.section);
  if (chunk.year != null && chunk.year !== "") parts.push(String(chunk.year));
  if (chunk.chunkId) parts.push(`id=${chunk.chunkId}`);
  return parts.join(" · ");
}

/**
 * When a case has a specialty, retrieve that specialty, any secondary
 * specialties, plus the shared `generale` and `empatia` corpora.
 * Postgres keeps null `medicalSpecialtyId` as the transversal row.
 * A known specialty name still scopes the query when the case has no id.
 */
function buildPostgresSpecialtyFilter(
  specialtyId?: string,
  specialtyName?: string,
): { OR: Array<Record<string, unknown>> } | Record<string, never> {
  const canonical = canonicalSpecialtyName(specialtyName);
  const named = canonical && !isUniversalSpecialty(canonical) ? canonical : undefined;
  if (!specialtyId && !named) return {};

  const OR: Array<Record<string, unknown>> = [{ medicalSpecialtyId: null }];
  if (specialtyId) OR.unshift({ medicalSpecialtyId: specialtyId });
  if (named) OR.unshift({ medicalSpecialty: { is: { name: named } } });
  return { OR };
}

function normalizeSecondarySpecialties(values?: string[]): string[] {
  if (!values || values.length === 0) return [];
  return values.map((value) => value.trim()).filter(Boolean);
}

/**
 * Cartelle `knowledge_base/<slug>` → nome riga `MedicalSpecialty`.
 * Matching is case-insensitive and keeps the exact display name
 * (`medicina d'emergenza-urgenza` → `Medicina d'Emergenza-Urgenza`).
 */
function expandSpecialtyLabels(raw: string | undefined): string[] {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return [];
  const display = canonicalSpecialtyName(trimmed);
  if (!display || display === trimmed) return [trimmed];
  return [display, trimmed];
}

function scopedSpecialtyLabels(specialtyName?: string, secondarySpecialties?: string[]): string[] {
  return [
    ...expandSpecialtyLabels(specialtyName),
    ...normalizeSecondarySpecialties(secondarySpecialties).flatMap((value) => expandSpecialtyLabels(value)),
  ];
}

function buildPineconeSpecialtyFilter(
  specialtyId?: string,
  specialtyName?: string,
  secondarySpecialties?: string[],
): Record<string, unknown> | undefined {
  const labels = scopedSpecialtyLabels(specialtyName, secondarySpecialties);
  if (!specialtyId && labels.length === 0) return undefined;

  const byName =
    labels.length > 0
      ? pineconeSpecialtyInFilter(labels[0] ?? "", labels.slice(1))
      : { specialty: { $in: specialtyScopeValues("") } };

  if (!specialtyId) return byName;

  return {
    $or: [byName, { medicalSpecialtyId: { $eq: specialtyId } }],
  };
}

function allowedSpecialtyLabels(
  specialtyName?: string,
  secondarySpecialties?: string[],
): Set<string> {
  const labels = scopedSpecialtyLabels(specialtyName, secondarySpecialties);
  const scoped =
    labels.length > 0
      ? specialtyScopeValues(labels[0] ?? "", labels.slice(1))
      : specialtyScopeValues("");
  return new Set(scoped.map((value) => value.toLowerCase()));
}

function isForeignSpecialtyChunk(
  metadata: PineconeMetadata,
  allowed: Set<string>,
  specialtyId?: string,
): boolean {
  const specialty = optionalMetaString(metadata.specialty)?.trim().toLowerCase();
  if (specialty && allowed.has(specialty)) return false;
  if (specialty === UNIVERSAL_SPECIALTY || specialty === EMPATHY_SPECIALTY) return false;
  if (!specialtyId) return false;
  return (
    typeof metadata.medicalSpecialtyId === "string" &&
    metadata.medicalSpecialtyId !== specialtyId
  );
}

type GuidelinePillar = "LEGAL" | "CLINICAL" | "ECONOMIC";

function metadataPillar(metadata: PineconeMetadata): GuidelinePillar | null {
  const raw = typeof metadata.pillar === "string" ? metadata.pillar.trim().toUpperCase() : "";
  if (raw === "LEGAL" || raw === "CLINICAL" || raw === "ECONOMIC") return raw;
  return null;
}

function isLegalGuideline(metadata: PineconeMetadata): boolean {
  return metadataPillar(metadata) === "LEGAL";
}

function isClinicalGuideline(metadata: PineconeMetadata): boolean {
  return metadataPillar(metadata) === "CLINICAL";
}

function isEconomicGuideline(metadata: PineconeMetadata): boolean {
  return metadataPillar(metadata) === "ECONOMIC";
}

/**
 * Seed rows written before the `[PILLAR]` title prefix. Classified only when
 * the title, tags, or source name say which pillar they belong to.
 */
function inferUnprefixedPillar(
  title: string,
  tags: string[],
  sourceName: string | null,
): GuidelinePillar | null {
  const blob = `${title} ${tags.join(" ")} ${sourceName ?? ""}`.toLowerCase();
  if (/\b(gelli|consenso|deontolog|normativ|legale|responsabilit\p{L}*|legge)\b/u.test(blob)) {
    return "LEGAL";
  }
  if (/\b(economic\p{L}*|tariff\p{L}*|nomenclat\p{L}*|aifa|appropriatezza|prontuario|ssn)\b/u.test(blob)) {
    return "ECONOMIC";
  }
  if (/\b(linee guida|protocollo|guideline|esc|sepsi|stroke|clinico|sintesi)\b/u.test(blob)) {
    return "CLINICAL";
  }
  return null;
}

function mergePineconeFilters(
  ...filters: Array<Record<string, unknown> | undefined>
): Record<string, unknown> | undefined {
  const present = filters.filter((f): f is Record<string, unknown> => Boolean(f));
  if (present.length === 0) return undefined;
  if (present.length === 1) return present[0];
  return { $and: present };
}

function chunkText(text: string, size = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  const chunks: string[] = [];
  let start = 0;

  while (start < normalized.length) {
    const end = Math.min(start + size, normalized.length);
    let chunk = normalized.slice(start, end);

    if (end < normalized.length) {
      const lastPeriod = chunk.lastIndexOf(".");
      if (lastPeriod > size * 0.5) {
        chunk = chunk.slice(0, lastPeriod + 1);
      }
    }

    chunks.push(chunk.trim());
    if (end === normalized.length) break;
    start = end - overlap;
  }

  return chunks.filter((c) => c.length > 0);
}

function normalizeTag(tag: string): string {
  return tag.toLowerCase().trim();
}

function buildSpecialtyTagHints(specialtyName?: string): string[] {
  if (!specialtyName?.trim()) return [];

  const normalized = normalizeTag(specialtyName);
  const hints = new Set<string>([normalized]);

  // Common Italian specialty shorthands used as document tags.
  const shorthandMap: Record<string, string[]> = {
    cardiologia: ["cardio", "cardiologico", "cuore"],
    emergenza: ["emergenze", "urgenza", "pronto soccorso", "ps"],
    "medicina interna": ["internistica", "interno"],
    neurologia: ["neuro", "neurologico"],
    pediatria: ["pediatrico", "pediatra"],
    chirurgia: ["chirurgico", "operatorio"],
    ginecologia: ["ginecologico", "ostetricia"],
    psichiatria: ["psichiatrico", "salute mentale"],
    reumatologia: ["reumatologico", "articolare", "artrite"],
    radiologia: ["radiologico", "imaging"],
    anestesia: ["anestesiologia", "rianimazione"],
  };

  for (const [key, variants] of Object.entries(shorthandMap)) {
    if (normalized.includes(key) || variants.some((v) => normalized.includes(v))) {
      hints.add(key);
      variants.forEach((v) => hints.add(v));
    }
  }

  return [...hints];
}

function parseMetadataTags(metadata: PineconeMetadata): string[] {
  if (Array.isArray(metadata.tags)) {
    return metadata.tags.map(String);
  }
  if (typeof metadata.tags === "string") {
    return metadata.tags.split(",").map((t) => t.trim());
  }
  return [];
}

function chunkMatchesSpecialty(tags: string[], specialtyHints: string[]): boolean {
  if (specialtyHints.length === 0) return false;
  const normalizedTags = tags.map(normalizeTag);
  return normalizedTags.some((tag) =>
    specialtyHints.some((hint) => tag.includes(hint) || hint.includes(tag)),
  );
}

function scoreChunkWithSpecialty(
  query: string,
  chunk: string,
  tags: string[],
  specialtyHints: string[],
): number {
  let score = scoreChunk(query, chunk);
  if (chunkMatchesSpecialty(tags, specialtyHints)) {
    score += 4;
  }
  return score;
}

function rankChunksByRelevance(
  chunks: Array<GuidelineChunk & { score: number }>,
  limit: number,
  specialtyHints: string[],
): GuidelineChunk[] {
  const specialtyMatched = chunks.filter((c) => chunkMatchesSpecialty(c.tags, specialtyHints));
  const generic = chunks.filter((c) => !chunkMatchesSpecialty(c.tags, specialtyHints));

  specialtyMatched.sort((a, b) => b.score - a.score);
  generic.sort((a, b) => b.score - a.score);

  const merged = [...specialtyMatched, ...generic];
  return merged.slice(0, limit).map(({ score: _score, ...chunk }) => chunk);
}

function buildRagQuery(params: GetRelevantGuidelinesParams): string {
  const { finalDiagnosis, caseContext, reportText, tags, specialtyName } = params;
  const caseKeywords = caseContext?.trim().slice(0, 800) ?? "";
  const tagHints = tags?.filter(Boolean).join(" ") ?? "";
  const specialtyHints = buildSpecialtyTagHints(specialtyName).join(" ");

  const parts = [
    finalDiagnosis?.trim() ? sanitizeForExternalAI(finalDiagnosis.trim()) : undefined,
    caseKeywords ? sanitizeForExternalAI(caseKeywords) : undefined,
    specialtyName?.trim(),
    specialtyHints,
    tagHints,
    "tutela medico-legale responsabilità professionale documentazione consenso informato",
  ].filter((part) => part && part.length > 0);

  if (parts.length > 0) return parts.join("\n");
  return reportText?.trim()
    ? sanitizeForExternalAI(reportText.trim())
    : "valutazione clinica simulazione medico-legale";
}

function scoreChunk(query: string, chunk: string): number {
  const queryTokens = new Set(
    query
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length > 3),
  );
  if (queryTokens.size === 0) return 0;

  const chunkLower = chunk.toLowerCase();
  let score = 0;
  for (const token of queryTokens) {
    if (chunkLower.includes(token)) score += 1;
  }
  return score;
}

function toSection(
  chunks: GuidelineChunk[],
  source: "pinecone" | "postgres" | "none",
): GuidelineRetrievalSection {
  const safeChunks = Array.isArray(chunks) ? chunks.filter((c) => c?.content?.trim()) : [];
  const sources = [...new Set(safeChunks.map((c) => c.title).filter(Boolean))];
  const hasContext = safeChunks.length > 0 && source !== "none";
  const rawCombined = safeChunks
    .map((c) => `[${formatChunkCitationHeader(c)}]\n${c.content}`)
    .join("\n---\n");
  return {
    chunks: safeChunks,
    sources,
    combinedText: truncateForLlmContext(rawCombined),
    source: hasContext ? source : "none",
    hasContext,
    ragSourcesCount: sources.length,
  };
}

const defaultGuidelineStore: GuidelineDocumentStore = {
  findActiveDocuments: () =>
    prisma.guidelineDocument.findMany({
      where: { isActive: true },
      select: { id: true, title: true, tags: true, text: true },
      orderBy: { updatedAt: "desc" },
    }),
};

/**
 * Retrieves legal and clinical protocol guidelines via Pinecone with PostgreSQL fallback.
 */
export class RagService {
  constructor(private readonly deps: RagServiceDeps) {}

  /**
   * Builds a semantic query and retrieves the most relevant legal and protocol chunks.
   */
  async getRelevantGuidelines(params: GetRelevantGuidelinesParams): Promise<RelevantGuidelines> {
    const specialtyId = params.specialtyId?.trim() || undefined;
    const specialtyName =
      canonicalSpecialtyName(params.specialtyName) ?? (params.specialtyName?.trim() || undefined);
    const secondarySpecialties = normalizeSecondarySpecialties(params.secondarySpecialties).map(
      (value) => canonicalSpecialtyName(value) ?? value,
    );
    const query = buildRagQuery({ ...params, specialtyName, secondarySpecialties });
    const specialtyHints = buildSpecialtyTagHints(specialtyName);
    const log = this.deps.logger.child({
      specialtyId,
      specialtyName: params.specialtyName,
    });

    const caseTopic = params.caseTopic?.trim() || params.finalDiagnosis;
    const relevant = (candidates: GuidelineChunk[], limit: number) =>
      selectRelevantChunks(candidates, caseTopic, limit).map((chunk) => ({
        ...chunk,
        title: formatSourceTitle(chunk.title),
      }));

    let legalChunks: GuidelineChunk[] = [];
    let protocolChunks: GuidelineChunk[] = [];
    let economicChunks: GuidelineChunk[] = [];
    let legalSource: GuidelineRetrievalSection["source"] = "none";
    let protocolSource: GuidelineRetrievalSection["source"] = "none";
    let economicSource: GuidelineRetrievalSection["source"] = "none";

    try {
      const embedding = await this.embedQuery(query);
      if (embedding) {
        const [legalResult, protocolResult, economicResult] = await Promise.allSettled([
          this.retrieveLegalFromPinecone(
            query,
            embedding,
            specialtyHints,
            specialtyId,
            specialtyName,
            secondarySpecialties,
            LEGAL_TOP_K * CANDIDATE_FACTOR,
          ),
          this.retrieveProtocolFromPinecone(
            embedding,
            specialtyHints,
            specialtyId,
            specialtyName,
            secondarySpecialties,
            PROTOCOL_TOP_K * CANDIDATE_FACTOR,
          ),
          this.retrieveEconomicFromPinecone(
            query,
            embedding,
            specialtyHints,
            specialtyId,
            specialtyName,
            secondarySpecialties,
            ECONOMIC_TOP_K * CANDIDATE_FACTOR,
          ),
        ]);
        if (legalResult.status === "fulfilled") legalChunks = relevant(legalResult.value, LEGAL_TOP_K);
        else log.warn("Pinecone legal retrieval failed", { error: legalResult.reason });
        if (protocolResult.status === "fulfilled") protocolChunks = relevant(protocolResult.value, PROTOCOL_TOP_K);
        else log.warn("Pinecone protocol retrieval failed", { error: protocolResult.reason });
        if (economicResult.status === "fulfilled") economicChunks = relevant(economicResult.value, ECONOMIC_TOP_K);
        else log.warn("Pinecone economic retrieval failed", { error: economicResult.reason });
        if (legalChunks.length > 0) legalSource = "pinecone";
        if (protocolChunks.length > 0) protocolSource = "pinecone";
        if (economicChunks.length > 0) economicSource = "pinecone";
      }
    } catch (error) {
      log.warn("Pinecone retrieval failed, falling back to PostgreSQL", { error });
    }

    const postgresFallbacks: Array<Promise<void>> = [];
    if (legalChunks.length === 0) {
      postgresFallbacks.push(
        this.retrieveLegalFromPostgres(
          query,
          specialtyHints,
          specialtyId,
          specialtyName,
          LEGAL_TOP_K * CANDIDATE_FACTOR,
        )
          .then((candidates) => {
            const chunks = relevant(candidates, LEGAL_TOP_K);
            if (chunks.length > 0) {
              legalChunks = chunks;
              legalSource = "postgres";
            }
          })
          .catch((error) => {
            log.warn("PostgreSQL legal retrieval failed", { error });
          }),
      );
    }
    if (protocolChunks.length === 0) {
      postgresFallbacks.push(
        this.retrieveProtocolFromPostgres(
          query,
          specialtyHints,
          specialtyId,
          specialtyName,
          PROTOCOL_TOP_K * CANDIDATE_FACTOR,
        )
          .then((candidates) => {
            const chunks = relevant(candidates, PROTOCOL_TOP_K);
            if (chunks.length > 0) {
              protocolChunks = chunks;
              protocolSource = "postgres";
            }
          })
          .catch((error) => {
            log.warn("PostgreSQL protocol retrieval failed", { error });
          }),
      );
    }
    if (economicChunks.length === 0) {
      postgresFallbacks.push(
        this.retrieveEconomicFromPostgres(
          query,
          specialtyHints,
          specialtyId,
          specialtyName,
          ECONOMIC_TOP_K * CANDIDATE_FACTOR,
        )
          .then((candidates) => {
            const chunks = relevant(candidates, ECONOMIC_TOP_K);
            if (chunks.length > 0) {
              economicChunks = chunks;
              economicSource = "postgres";
            }
          })
          .catch((error) => {
            log.warn("PostgreSQL economic retrieval failed", { error });
          }),
      );
    }
    if (postgresFallbacks.length > 0) {
      await Promise.all(postgresFallbacks);
    }

    if (legalChunks.length === 0 && protocolChunks.length === 0 && economicChunks.length === 0) {
      log.info("No guidelines retrieved from any source (RAG soft-fail)", {
        queryLength: query.length,
      });
    } else {
      log.info("Guidelines retrieved with specialty scope", {
        specialtyId: specialtyId ?? null,
        specialtyHintCount: specialtyHints.length,
        legalChunks: legalChunks.length,
        protocolChunks: protocolChunks.length,
        economicChunks: economicChunks.length,
      });
    }

    const legal = toSection(legalChunks, legalSource);
    const protocol = toSection(protocolChunks, protocolSource);
    const economic = toSection(economicChunks, economicSource);

    return {
      query,
      legal,
      protocol,
      economic,
      hasLegalContext: legal.hasContext,
      hasProtocolContext: protocol.hasContext,
      hasEconomicContext: economic.hasContext,
    };
  }

  private async embedQuery(query: string): Promise<number[] | null> {
    if (!this.deps.isPineconeConfigured) {
      return null;
    }

    const index = this.deps.getPineconeIndex();
    if (!index) {
      return null;
    }

    try {
      // Production default: Upstash-cached OpenAI embeddings. Tests may inject deps.embed.
      if (this.deps.embed === embed) {
        return await embedQueryTextCached(query);
      }
      const { embedding } = await this.deps.embed({
        model: openai.embedding("text-embedding-3-small"),
        value: query,
      });
      return embedding;
    } catch (error) {
      throw RAGServiceError.fromUnknown(error);
    }
  }

  private async retrieveLegalFromPinecone(
    query: string,
    embedding: number[],
    specialtyHints: string[],
    specialtyId?: string,
    specialtyName?: string,
    secondarySpecialties?: string[],
    limit = LEGAL_TOP_K,
  ): Promise<GuidelineChunk[]> {
    const index = this.deps.getPineconeIndex();
    if (!index) return [];

    const specialtyFilter = buildPineconeSpecialtyFilter(
      specialtyId,
      specialtyName,
      secondarySpecialties,
    );
    const allowed = allowedSpecialtyLabels(specialtyName, secondarySpecialties);
    const legalFilter = mergePineconeFilters({ pillar: { $eq: "LEGAL" } }, specialtyFilter);
    const response = await index.namespace("guidelines").query({
      topK: Math.max(limit * 2, 18),
      vector: embedding,
      includeMetadata: true,
      ...(legalFilter ? { filter: legalFilter } : {}),
    });

    const ranked: Array<GuidelineChunk & { score: number }> = [];
    for (const match of response.matches ?? []) {
      const pineconeScore = typeof match.score === "number" ? match.score : 0;
      if (pineconeScore < SIMILARITY_THRESHOLD_LEGAL) continue;

      const metadata = (match.metadata ?? {}) as PineconeMetadata;
      const content = typeof metadata.content === "string" ? metadata.content.trim() : "";
      if (!content) continue;

      if (isForeignSpecialtyChunk(metadata, allowed, specialtyId)) continue;

      const title = typeof metadata.title === "string" ? metadata.title : "Documento legale";
      const tags = parseMetadataTags(metadata);
      if (!isLegalGuideline(metadata)) continue;
      if (isPlaceholderGuidelineLabel(title, metadata.sourceName, metadata.source)) continue;

      const citation = mapPineconeChunkCitation(
        typeof match.id === "string" ? match.id : undefined,
        metadata,
        title,
        content,
      );

      ranked.push({
        content,
        title,
        tags,
        documentId: typeof metadata.documentId === "string" ? metadata.documentId : undefined,
        kind: "legal",
        ...citation,
        score:
          pineconeScore +
          scoreChunkWithSpecialty(query, `${title} ${content}`, tags, specialtyHints) * 0.1,
      });
    }

    return rankChunksByRelevance(ranked, limit, specialtyHints);
  }

  private async retrieveProtocolFromPinecone(
    embedding: number[],
    specialtyHints: string[],
    specialtyId?: string,
    specialtyName?: string,
    secondarySpecialties?: string[],
    limit = PROTOCOL_TOP_K,
  ): Promise<GuidelineChunk[]> {
    const index = this.deps.getPineconeIndex();
    if (!index) return [];

    const specialtyFilter = buildPineconeSpecialtyFilter(
      specialtyId,
      specialtyName,
      secondarySpecialties,
    );
    const allowed = allowedSpecialtyLabels(specialtyName, secondarySpecialties);
    const protocolFilter = mergePineconeFilters(
      { pillar: { $eq: "CLINICAL" } },
      specialtyFilter,
    );

    // When specialtyId is set, skip the soft tag-hint query — ID filter is authoritative.
    const tagHintFilter =
      !specialtyId && specialtyHints.length > 0
        ? mergePineconeFilters({ pillar: { $eq: "CLINICAL" } }, { tags: { $in: specialtyHints } }, specialtyFilter)
        : undefined;

    const queries = [
      index.namespace("guidelines").query({
        topK: Math.max(limit * 2, 8),
        vector: embedding,
        includeMetadata: true,
        ...(protocolFilter ? { filter: protocolFilter } : {}),
      }),
      ...(tagHintFilter
        ? [
            index.namespace("guidelines").query({
              topK: Math.max(limit * 2, 8),
              vector: embedding,
              includeMetadata: true,
              filter: tagHintFilter,
            }),
          ]
        : []),
    ];

    const responses = await Promise.all(queries);
    const ranked: Array<GuidelineChunk & { score: number }> = [];

    for (const response of responses) {
      for (const match of response.matches ?? []) {
        const pineconeScore = typeof match.score === "number" ? match.score : 0;
        if (pineconeScore < SIMILARITY_THRESHOLD_PROTOCOL) continue;

        const metadata = (match.metadata ?? {}) as PineconeMetadata;
        const content = typeof metadata.content === "string" ? metadata.content.trim() : "";
        if (!content) continue;

        if (isForeignSpecialtyChunk(metadata, allowed, specialtyId)) continue;
        if (!isClinicalGuideline(metadata)) continue;

        const title = typeof metadata.title === "string" ? metadata.title : "Protocollo clinico";
        const tags = parseMetadataTags(metadata);
        if (isPlaceholderGuidelineLabel(title, metadata.sourceName, metadata.source)) continue;
        const citation = mapPineconeChunkCitation(
          typeof match.id === "string" ? match.id : undefined,
          metadata,
          title,
          content,
        );

        ranked.push({
          content,
          title,
          tags,
          documentId: typeof metadata.documentId === "string" ? metadata.documentId : undefined,
          kind: "protocol",
          ...citation,
          score:
            pineconeScore +
            (chunkMatchesSpecialty(tags, specialtyHints) ? 2 : 0) +
            (isClinicalGuideline(metadata) ? 1 : 0),
        });
      }
    }

    return rankChunksByRelevance(ranked, limit, specialtyHints);
  }

  private async loadFallbackDocuments(
    pillar: GuidelinePillar,
    specialtyId?: string,
    specialtyName?: string,
    takePrefixed = 15,
  ): Promise<
    Array<{ id: string; title: string; tags: string[]; text: string; sourceName: string | null }>
  > {
    const specialtyWhere = buildPostgresSpecialtyFilter(specialtyId, specialtyName);
    const select = { id: true, title: true, tags: true, text: true, sourceName: true } as const;
    const prefix = `[${pillar}]`;
    const [prefixed, seeds] = await Promise.all([
      prisma.guidelineDocument.findMany({
        where: {
          isActive: true,
          title: { startsWith: prefix },
          ...specialtyWhere,
        },
        select,
        take: takePrefixed,
      }),
      prisma.guidelineDocument.findMany({
        where: {
          isActive: true,
          AND: [
            { NOT: { title: { startsWith: "[LEGAL]" } } },
            { NOT: { title: { startsWith: "[CLINICAL]" } } },
            { NOT: { title: { startsWith: "[ECONOMIC]" } } },
          ],
          ...specialtyWhere,
        },
        select,
        take: 24,
      }),
    ]);

    const relevantSeeds = seeds.filter(
      (doc) => inferUnprefixedPillar(doc.title, doc.tags, doc.sourceName) === pillar,
    );
    return [...prefixed, ...relevantSeeds].filter(
      (doc) => !isPlaceholderGuidelineLabel(doc.title, doc.sourceName),
    );
  }

  private async retrieveLegalFromPostgres(
    query: string,
    specialtyHints: string[],
    specialtyId?: string,
    specialtyName?: string,
    limit = LEGAL_TOP_K,
  ): Promise<GuidelineChunk[]> {
    const docs = await this.loadFallbackDocuments("LEGAL", specialtyId, specialtyName, 15);
    const ranked: Array<GuidelineChunk & { score: number }> = [];

    for (const doc of docs) {
      let chunkIndex = 0;
      for (const content of chunkText(doc.text)) {
        const citation = inferLegalCitationFromText(`${doc.title}\n${content}`);
        ranked.push({
          content,
          title: doc.title,
          tags: doc.tags,
          documentId: doc.id,
          chunkId: `${doc.id}-${chunkIndex}`,
          kind: "legal",
          sourceName: doc.sourceName ?? undefined,
          ...citation,
          score: scoreChunkWithSpecialty(query, `${doc.title} ${content}`, doc.tags, specialtyHints),
        });
        chunkIndex += 1;
      }
    }

    return rankChunksByRelevance(ranked, limit, specialtyHints);
  }

  private async retrieveProtocolFromPostgres(
    query: string,
    specialtyHints: string[],
    specialtyId?: string,
    specialtyName?: string,
    limit = PROTOCOL_TOP_K,
  ): Promise<GuidelineChunk[]> {
    const docs = await this.loadFallbackDocuments("CLINICAL", specialtyId, specialtyName, 10);
    const ranked: Array<GuidelineChunk & { score: number }> = [];

    for (const doc of docs) {
      let chunkIndex = 0;
      for (const content of chunkText(doc.text)) {
        ranked.push({
          content,
          title: doc.title,
          tags: doc.tags,
          documentId: doc.id,
          chunkId: `${doc.id}-${chunkIndex}`,
          sourceName: doc.sourceName ?? undefined,
          kind: "protocol",
          score: scoreChunkWithSpecialty(query, `${doc.title} ${content}`, doc.tags, specialtyHints),
        });
        chunkIndex += 1;
      }
    }

    return rankChunksByRelevance(ranked, limit, specialtyHints);
  }

  private async retrieveEconomicFromPinecone(
    query: string,
    embedding: number[],
    specialtyHints: string[],
    specialtyId?: string,
    specialtyName?: string,
    secondarySpecialties?: string[],
    limit = ECONOMIC_TOP_K,
  ): Promise<GuidelineChunk[]> {
    const index = this.deps.getPineconeIndex();
    if (!index) return [];

    const allowed = allowedSpecialtyLabels(specialtyName, secondarySpecialties);
    const filter = mergePineconeFilters(
      { pillar: { $eq: "ECONOMIC" } },
      buildPineconeSpecialtyFilter(specialtyId, specialtyName, secondarySpecialties),
    );
    const response = await index.namespace("guidelines").query({
      topK: Math.max(limit * 2, 8),
      vector: embedding,
      includeMetadata: true,
      ...(filter ? { filter } : {}),
    });

    const ranked: Array<GuidelineChunk & { score: number }> = [];
    for (const match of response.matches ?? []) {
      const pineconeScore = typeof match.score === "number" ? match.score : 0;
      if (pineconeScore < SIMILARITY_THRESHOLD_PROTOCOL) continue;

      const metadata = (match.metadata ?? {}) as PineconeMetadata;
      const content = typeof metadata.content === "string" ? metadata.content.trim() : "";
      if (!content) continue;
      if (isForeignSpecialtyChunk(metadata, allowed, specialtyId)) continue;

      const title = typeof metadata.title === "string" ? metadata.title : "Tariffario SSN";
      const tags = parseMetadataTags(metadata);
      if (!isEconomicGuideline(metadata)) continue;
      if (isPlaceholderGuidelineLabel(title, metadata.sourceName, metadata.source)) continue;

      ranked.push({
        content,
        title,
        tags,
        documentId: typeof metadata.documentId === "string" ? metadata.documentId : undefined,
        kind: "economic",
        ...mapPineconeChunkCitation(
          typeof match.id === "string" ? match.id : undefined,
          metadata,
          title,
          content,
        ),
        score:
          pineconeScore +
          scoreChunkWithSpecialty(query, `${title} ${content}`, tags, specialtyHints) * 0.1,
      });
    }

    return rankChunksByRelevance(ranked, limit, specialtyHints);
  }

  private async retrieveEconomicFromPostgres(
    query: string,
    specialtyHints: string[],
    specialtyId?: string,
    specialtyName?: string,
    limit = ECONOMIC_TOP_K,
  ): Promise<GuidelineChunk[]> {
    const docs = await this.loadFallbackDocuments("ECONOMIC", specialtyId, specialtyName, 10);
    const ranked: Array<GuidelineChunk & { score: number }> = [];

    for (const doc of docs) {
      let chunkIndex = 0;
      for (const content of chunkText(doc.text)) {
        ranked.push({
          content,
          title: doc.title,
          tags: doc.tags,
          documentId: doc.id,
          chunkId: `${doc.id}-${chunkIndex}`,
          sourceName: doc.sourceName ?? undefined,
          kind: "economic",
          score: scoreChunkWithSpecialty(query, `${doc.title} ${content}`, doc.tags, specialtyHints),
        });
        chunkIndex += 1;
      }
    }

    return rankChunksByRelevance(ranked, limit, specialtyHints);
  }
}

/**
 * Factory for {@link RagService} with injectable dependencies (defaults to production wiring).
 */
export function createRagService(overrides: Partial<RagServiceDeps> = {}): RagService {
  return new RagService({
    guidelineStore: overrides.guidelineStore ?? defaultGuidelineStore,
    getPineconeIndex: overrides.getPineconeIndex ?? getPineconeIndex,
    embed: overrides.embed ?? embed,
    isPineconeConfigured: overrides.isPineconeConfigured ?? config.isPineconeConfigured,
    logger: overrides.logger ?? createLogger("rag-service"),
  });
}

const defaultRagService = createRagService();

/** Default RAG service wired with production dependencies. */
export const ragService = defaultRagService;

/** Convenience wrapper around the default {@link RagService} instance. */
export function getRelevantGuidelines(
  params: GetRelevantGuidelinesParams,
): Promise<RelevantGuidelines> {
  return defaultRagService.getRelevantGuidelines(params);
}
