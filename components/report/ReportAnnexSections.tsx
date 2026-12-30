"use client";

import type { ReactNode } from "react";
import { cn } from "@/app/utils/cn";
import { PrintDisclosure } from "@/components/report/PrintDisclosure";
import { RecapTimeline } from "@/components/recap/RecapTimeline";
import { StructuredExamReport } from "@/components/simulator/StructuredExamReport";
import type { RecapKind } from "@/lib/simulator/session-recap";
import type { ReportAnnexes } from "@/lib/reports/report-annexes";
import type { ConsentStatus } from "@/lib/services/informed-consent-policy";
import type { RelationalAuditResult } from "@/lib/services/relational-audit-service";
import { decodeHtmlEntities } from "@/lib/text/report-text";

const dateTimeFormat = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Rome",
});

function dateTime(value: string | null): string {
  return value ? dateTimeFormat.format(new Date(value)) : "non disponibile";
}

export function durationLabel(minutes: number | null): string {
  if (minutes === null) return "non disponibile";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${minutes} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

const CONSENT_LABEL: Record<ConsentStatus, { label: string; tone: string }> = {
  VALID: { label: "Raccolto correttamente", tone: "text-[var(--aequan-status-safe)]" },
  LATE: { label: "Raccolto in ritardo", tone: "text-[#B45309]" },
  MISSING: { label: "Mancante", tone: "text-[#E11D48]" },
  NOT_REQUIRED: { label: "Modulo non necessario", tone: "text-[var(--aequan-brand-primary)]" },
  EXEMPT: { label: "Non esigibile per urgenza", tone: "text-[var(--aequan-brand-primary)]" },
};

const RELATIONAL_LABEL: Record<RelationalAuditResult["overallVerdict"], string> = {
  EXCELLENT_RELATIONAL_CARE: "Relazione di cura eccellente",
  SATISFACTORY_RELATIONAL_CARE: "Relazione di cura soddisfacente",
  MECHANICAL_TRANSACTIONAL: "Relazione meccanica, centrata sul compito",
  RELATIONAL_FAIL_OR_IATROGENIC_DISTRESS: "Relazione critica, con disagio del paziente",
};

/** Le voci salvate dal motore sono in inglese e con sigle: allo studente si mostra il comportamento. */
const CARE_DIMENSION: Record<string, { label: string; note: string }> = {
  Listening: { label: "Ascolto", note: "Domande aperte su sintomi, timori e aspettative." },
  "Emotional validation": { label: "Validazione emotiva", note: "Risposta esplicita all'emozione del paziente." },
  Explanation: { label: "Spiegazione", note: "Informazioni cliniche in parole comprensibili." },
  "Helping to take control": { label: "Coinvolgimento nelle scelte", note: "Opzioni presentate e discusse insieme." },
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-[var(--aequan-text-secondary)]">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--aequan-brand-primary)]">{children}</dd>
    </div>
  );
}

function SubTitle({ children }: { children: ReactNode }) {
  return <h3 className="print-heading text-[13px] font-semibold text-[var(--aequan-brand-primary)]">{children}</h3>;
}

function RelationalAudit({ audit }: { audit: RelationalAuditResult }) {
  const metrics = audit.riasMetrics;
  const detected = audit.empathicOpportunitiesDetected;
  return (
    <div className="space-y-4 text-sm leading-relaxed text-[var(--aequan-text-primary)]">
      <p className="font-semibold text-[var(--aequan-brand-primary)]">
        {RELATIONAL_LABEL[audit.overallVerdict] ?? "Giudizio non disponibile"}
      </p>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Validazioni empatiche">{metrics.empathyValidationCount ?? 0}</Field>
        <Field label="Termini tecnici non spiegati">{metrics.jargonWithoutExplanationCount ?? 0}</Field>
        <Field label="Ascolto attivo">{Math.round(metrics.activeListeningScore ?? 0)}/100</Field>
        <Field label="Decisione condivisa">{Math.round(metrics.sharedDecisionMakingScore ?? 0)}/100</Field>
        {typeof detected === "number" && detected > 0 ? (
          <Field label="Occasioni empatiche colte">
            {audit.empathicOpportunitiesCaptured ?? 0} su {detected}
          </Field>
        ) : null}
        {audit.spikesProtocolCompliance?.isApplicable ? (
          <Field label="Aderenza SPIKES">{Math.round(audit.spikesProtocolCompliance.adherenceScorePercentage)}%</Field>
        ) : null}
      </dl>
      {audit.careMeasureChecklist.length > 0 ? (
        <div>
          <SubTitle>Comportamenti osservati</SubTitle>
          <ul className="mt-1.5 space-y-2">
            {audit.careMeasureChecklist.map((item, index) => (
              <li key={`${item.dimension}-${index}`}>
                <span className="font-medium">{CARE_DIMENSION[item.dimension]?.label ?? decodeHtmlEntities(item.dimension ?? "")}</span>
                <span className={item.observed ? "text-[var(--aequan-status-safe)]" : "text-[#B45309]"}>
                  {item.observed ? " · osservato" : " · non osservato"}
                </span>
                {item.evidenceUtterance ? (
                  <span className="block text-[13px] text-[var(--aequan-text-secondary)]">
                    «{decodeHtmlEntities(item.evidenceUtterance)}»
                  </span>
                ) : null}
                {item.clinicalImpactNote ? (
                  <span className="block text-[13px] text-[var(--aequan-text-secondary)]">
                    {CARE_DIMENSION[item.dimension]?.note ?? decodeHtmlEntities(item.clinicalImpactNote)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {audit.criticalRelationalFlaws.length > 0 ? (
        <div>
          <SubTitle>Criticità e alternative</SubTitle>
          <ul className="mt-1.5 space-y-2">
            {audit.criticalRelationalFlaws.map((flaw, index) => (
              <li key={index}>
                <span className="font-medium">{decodeHtmlEntities(flaw.doctorUtteranceOrOmission ?? "")}</span>
                {flaw.psychologicalImpact ? (
                  <span className="block text-[13px] text-[var(--aequan-text-secondary)]">
                    {decodeHtmlEntities(flaw.psychologicalImpact)}
                  </span>
                ) : null}
                {flaw.suggestedEvidenceBasedAlternative ? (
                  <span className="block text-[13px]">
                    Alternativa: {decodeHtmlEntities(flaw.suggestedEvidenceBasedAlternative)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-xs text-[var(--aequan-text-secondary)]">
        Analisi descrittiva. Il voto di empatia è quello del pilastro.
      </p>
    </div>
  );
}

/** Fascia con la durata, in testa al report. */
export function SessionTimesStrip({ annexes }: { annexes: ReportAnnexes }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-[var(--aequan-border)] px-5 py-4 sm:grid-cols-4 sm:px-7">
      <Field label="Durata della simulazione">{durationLabel(annexes.elapsedMinutes)}</Field>
      <Field label="Tempo limite del caso">{durationLabel(annexes.timeLimitMinutes)}</Field>
      <Field label="Inizio">{dateTime(annexes.openedAt)}</Field>
      <Field label="Chiusura">{dateTime(annexes.closedAt)}</Field>
    </dl>
  );
}

/** Quante azioni sono state registrate. Assente nei report senza Recap. */
function SessionCounters({ annexes }: { annexes: ReportAnnexes }) {
  const count = (kind: RecapKind) => annexes.recap.events.filter((event) => event.kind === kind).length;
  const counters = [
    { label: "Esami", value: Math.max(annexes.exams.length, count("esame")) },
    { label: "Farmaci", value: count("farmaco") },
    { label: "Procedure", value: count("procedura") },
    { label: "Manovre", value: count("manovra") + count("pressione") },
  ];
  if (annexes.recap.events.length === 0) return null;
  return (
    <dl className="grid grid-cols-4 gap-x-4 border-b border-[var(--aequan-border)] px-5 py-3 sm:px-7">
      {counters.map((counter) => (
        <Field key={counter.label} label={counter.label}>
          {counter.value}
        </Field>
      ))}
    </dl>
  );
}

/** Documenti della sessione: ragionamento, consenso, relazione, referti, Recap e trascrizione. */
export function ReportAnnexSections({ annexes }: { annexes: ReportAnnexes }) {
  const { writtenReport, consent, relational, exams, recap, transcript } = annexes;
  const index = [
    { id: "sessione-ragionamento", label: "Ragionamento", show: writtenReport.length > 0 },
    { id: "sessione-consenso", label: "Consenso", show: Boolean(consent) },
    { id: "sessione-relazione", label: "Relazione", show: Boolean(relational) },
    { id: "sessione-referti", label: "Referti", show: exams.length > 0 },
    { id: "sessione-recap", label: "Recap", show: recap.events.length > 0 },
    { id: "sessione-chat", label: "Chat", show: transcript.length > 0 },
  ].filter((item) => item.show);
  return (
    <section aria-label="Documenti della sessione">
      <div className="print-heading border-b border-[var(--aequan-border)] bg-[var(--aequan-ui-bg)] px-5 py-3 sm:px-7">
        <h2 className="text-sm font-semibold text-[var(--aequan-brand-primary)]">Documenti della sessione</h2>
        {index.length > 1 ? (
          <nav aria-label="Vai alla sezione" className="no-print mt-2 flex flex-wrap gap-1.5">
            {index.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className="border border-[var(--aequan-border)] bg-[var(--aequan-panel-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--aequan-brand-primary)] transition hover:border-[var(--aequan-brand-primary)]"
              >
                {item.label}
              </a>
            ))}
          </nav>
        ) : null}
      </div>
      <SessionCounters annexes={annexes} />
      <div className="divide-y divide-[var(--aequan-border)] border-b border-[var(--aequan-border)]">
        {writtenReport.length > 0 ? (
          <PrintDisclosure id="sessione-ragionamento" title="Ragionamento clinico e referto dello studente">
            <div className="space-y-4">
              {writtenReport.map((section) => (
                <div key={section.title}>
                  <SubTitle>{section.title}</SubTitle>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--aequan-text-primary)]">
                    {section.text}
                  </p>
                </div>
              ))}
            </div>
          </PrintDisclosure>
        ) : null}

        {consent ? (
          <PrintDisclosure id="sessione-consenso" title="Consenso informato">
            <p className={cn("text-sm font-semibold", CONSENT_LABEL[consent.status].tone)}>
              {CONSENT_LABEL[consent.status].label}
            </p>
            <p className="mt-1 text-sm text-[var(--aequan-text-primary)]">
              {consent.formSigned
                ? `Modulo firmato${consent.signedAt ? ` il ${dateTime(consent.signedAt)}` : ""}.`
                : "Modulo non firmato."}
              {consent.rationale ? ` ${consent.rationale}` : ""}
            </p>
          </PrintDisclosure>
        ) : null}

        {relational ? (
          <PrintDisclosure id="sessione-relazione" title="Audit relazionale">
            <RelationalAudit audit={relational} />
          </PrintDisclosure>
        ) : null}

        {exams.length > 0 ? (
          <PrintDisclosure id="sessione-referti" title="Esami e referti completi" count={exams.length}>
            <ul className="space-y-3">
              {exams.map((exam) => (
                <li key={exam.id} className="border border-[var(--aequan-border)] px-4 py-3">
                  <SubTitle>{exam.name}</SubTitle>
                  <div className="mt-1">
                    {exam.report || exam.fallback ? (
                      <StructuredExamReport
                        state={
                          exam.report
                            ? { status: "ready", report: exam.report }
                            : { status: "fallback", text: exam.fallback }
                        }
                      />
                    ) : (
                      <p className="text-xs text-[var(--aequan-text-secondary)]">
                        Referto non conservato per questa sessione.
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </PrintDisclosure>
        ) : null}

        {recap.events.length > 0 ? (
          <PrintDisclosure id="sessione-recap" title="Recap cronologico" count={recap.events.length}>
            <RecapTimeline recap={recap} />
          </PrintDisclosure>
        ) : null}

        {transcript.length > 0 ? (
          <PrintDisclosure
            id="sessione-chat"
            title="Trascrizione della chat"
            count={transcript.length}
            hint="Apri per leggere il dialogo"
            defaultOpen={false}
          >
            <ol className="space-y-2.5">
              {transcript.map((turn, index) => (
                <li key={index} className="text-sm leading-relaxed text-[var(--aequan-text-primary)]">
                  <span className="font-semibold text-[var(--aequan-brand-primary)]">
                    {turn.role === "user" ? "Medico: " : "Paziente: "}
                  </span>
                  <span className="whitespace-pre-wrap break-words">{turn.content}</span>
                </li>
              ))}
            </ol>
          </PrintDisclosure>
        ) : null}
      </div>
    </section>
  );
}
