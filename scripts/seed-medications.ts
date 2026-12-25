/**
 * Seed AIFA/SSN medication formulary for pharmacoeconomic scoring.
 *
 * Prices are EUR per commercial pack from AIFA Class A/H lists
 * (aggiornamento 30/04/2026, prezzo al pubblico) unless noted.
 * Catalog labels are Italian DCI. Former commercial names live in
 * searchAliases and keep the SSN operational tariffs (Furosemide ~1.76,
 * Pantoprazolo ~4.50, Amoxicillina/Acido clavulanico 7.90, Apixaban ~60.00,
 * Ceftriaxone ~4.50).
 *
 * Idempotent upsert on (commercialName, dosageForm), including a lookup by
 * the previous commercial name so an already seeded database is rewritten.
 * `category` is the specialty pillar (Cardiologia, Pneumologia,
 * Gastroenterologia, Urgenza, Neurologia, Oncologia, Malattie Infettive,
 * Psichiatria, Reumatologia, Geriatria), not a pharmacological class.
 *
 *   npx tsx scripts/seed-medications.ts
 *   npm run db:seed:medications
 */
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

loadEnv({ path: resolve(process.cwd(), ".env.local") });
loadEnv({ path: resolve(process.cwd(), ".env") });

const prisma = new PrismaClient();

type SeedMedication = {
  commercialName: string;
  activeIngredient: string;
  /** Former commercial names. Search only; never shown as the catalog label. */
  searchAliases: string[];
  dosageForm: string;
  price: number;
  category:
    | "Cardiologia"
    | "Pneumologia"
    | "Gastroenterologia"
    | "Urgenza"
    | "Neurologia"
    | "Oncologia"
    | "Malattie Infettive"
    | "Psichiatria"
    | "Reumatologia"
    | "Geriatria";
  /** AIC / AIFA note for audit — not persisted. */
  source: string;
};

function aifaBandFromSourceNote(source: string): "A" | "C" | "H" {
  const match = source.match(/classe\s*([ACH])/i);
  const letter = match?.[1]?.toUpperCase();
  return letter === "C" || letter === "H" ? letter : "A";
}

const MEDICATIONS: SeedMedication[] = [
  // --- Esempi obbligatori (tariffe operative SSN / AIFA) ---
  {
    commercialName: "Furosemide",
    activeIngredient: "Furosemide",
    searchAliases: ["Lasix"],
    dosageForm: "compresse 25mg",
    price: 1.76,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 023993013 LASIX*30 cpr 25 mg pubblico 1,72 € — tariffa didattica SSN 1,76 €",
  },
  {
    commercialName: "Pantoprazolo",
    activeIngredient: "Pantoprazolo",
    searchAliases: ["Pantorc/Peptazol", "Pantorc", "Peptazol"],
    dosageForm: "compresse 20mg",
    price: 4.5,
    category: "Gastroenterologia",
    source:
      "AIFA Classe A PANTORC*14 cpr 20 mg 5,74 € / PEPTAZOL 5,34 € / equivalente 3,94 € — tariffa SSN operativa 4,50 €",
  },
  {
    commercialName: "Amoxicillina/Acido clavulanico",
    activeIngredient: "Amoxicillina/Acido clavulanico",
    searchAliases: ["Augmentin"],
    dosageForm: "compresse 875/125mg",
    price: 7.9,
    category: "Urgenza",
    source:
      "AIFA Liste di Trasparenza gruppo CJA: prezzo di riferimento SSN 7,90 € (originatore GSK pubblico 10,20 €)",
  },
  {
    commercialName: "Apixaban",
    activeIngredient: "Apixaban",
    searchAliases: ["Eliquis"],
    dosageForm: "compresse 5mg",
    price: 60.0,
    category: "Cardiologia",
    source:
      "AIFA Classe A ELIQUIS*28 cpr 5 mg 49,01 € / *60 cpr 5 mg 105,00 € — tariffa mensile operativa SSN 60,00 €",
  },
  {
    commercialName: "Ceftriaxone",
    activeIngredient: "Ceftriaxone",
    searchAliases: ["Rocefin"],
    dosageForm: "fiale 1g",
    price: 4.5,
    category: "Urgenza",
    source:
      "AIFA Classe H ROCEFIN*1 fl EV 1 g ex-factory 4,51 € (IM 1 g pubblico 6,94 €) — tariffa ospedaliera 4,50 €",
  },

  // --- Cardiologia (AIFA Classe A, 30/04/2026) ---
  {
    commercialName: "Acido acetilsalicilico",
    activeIngredient: "Acido acetilsalicilico",
    searchAliases: ["Cardioaspirin"],
    dosageForm: "compresse gastroresistenti 100mg",
    price: 2.58,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 024840074 CARDIOASPIRIN*30 cpr gastroresistenti 100 mg",
  },
  {
    commercialName: "Clopidogrel",
    activeIngredient: "Clopidogrel",
    searchAliases: ["Plavix"],
    dosageForm: "compresse 75mg",
    price: 18.35,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 034128013 PLAVIX*28 cpr rivestite 75 mg",
  },
  {
    commercialName: "Ticagrelor",
    activeIngredient: "Ticagrelor",
    searchAliases: ["Brilique"],
    dosageForm: "compresse rivestite 90mg",
    price: 58.5,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 040546044 BRILIQUE*56 cpr rivestite 90 mg",
  },
  {
    commercialName: "Enoxaparina sodica",
    activeIngredient: "Enoxaparina sodica",
    searchAliases: ["Clexane"],
    dosageForm: "siringhe 4000 UI",
    price: 30.38,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 026966046 CLEXANE*6 siringhe 4.000 UI 0,4 ml",
  },
  {
    commercialName: "Amiodarone",
    activeIngredient: "Amiodarone",
    searchAliases: ["Cordarone"],
    dosageForm: "compresse 200mg",
    price: 5.42,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 025035015 CORDARONE*20 cpr 200 mg",
  },
  {
    commercialName: "Bisoprololo",
    activeIngredient: "Bisoprololo",
    searchAliases: ["Concor"],
    dosageForm: "compresse 10mg",
    price: 6.34,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 026573016 CONCOR*28 cpr rivestite 10 mg",
  },
  {
    commercialName: "Amlodipina",
    activeIngredient: "Amlodipina",
    searchAliases: ["Norvasc"],
    dosageForm: "compresse 5mg",
    price: 5.53,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 027428010 NORVASC*28 cpr 5 mg",
  },
  {
    commercialName: "Enalapril",
    activeIngredient: "Enalapril",
    searchAliases: ["Enapren"],
    dosageForm: "compresse 20mg",
    price: 4.91,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 025682028 ENAPREN*14 cpr 20 mg",
  },
  {
    commercialName: "Spironolattone",
    activeIngredient: "Spironolattone",
    searchAliases: ["Aldactone"],
    dosageForm: "compresse 100mg",
    price: 4.46,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 019822030 ALDACTONE*10 cpr rivestite 100 mg",
  },
  {
    commercialName: "Digossina",
    activeIngredient: "Digossina",
    searchAliases: ["Lanoxin"],
    dosageForm: "compresse 0.125mg",
    price: 2.07,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 015724038 LANOXIN*30 cpr 0,125 mg",
  },
  {
    commercialName: "Metoprololo",
    activeIngredient: "Metoprololo",
    searchAliases: ["Seloken"],
    dosageForm: "compresse rilascio prolungato 200mg",
    price: 7.0,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 023616042 SELOKEN*28 cpr 200 mg rilascio prolungato",
  },
  {
    commercialName: "Rivaroxaban",
    activeIngredient: "Rivaroxaban",
    searchAliases: ["Xarelto"],
    dosageForm: "compresse 20mg",
    price: 33.14,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 038744189 XARELTO*28 cpr rivestite 20 mg",
  },
  {
    commercialName: "Edoxaban",
    activeIngredient: "Edoxaban",
    searchAliases: ["Lixiana"],
    dosageForm: "compresse 60mg",
    price: 96.76,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 044315188 LIXIANA*28 cpr rivestite 60 mg",
  },
  {
    commercialName: "Bisoprololo",
    activeIngredient: "Bisoprololo",
    searchAliases: ["Bisoprololo EG"],
    dosageForm: "compresse 2.5mg",
    price: 2.59,
    category: "Cardiologia",
    source: "AIFA Classe A AIC 039870124 BISOPROLOLO*28 cpr 2,5 mg EG",
  },

  // --- Pneumologia ---
  {
    commercialName: "Salbutamolo",
    activeIngredient: "Salbutamolo",
    searchAliases: ["Ventolin"],
    dosageForm: "sospensione inalatoria 100mcg 200 erogazioni",
    price: 4.09,
    category: "Pneumologia",
    source: "AIFA Classe A AIC 022984052 VENTOLIN*sosp inal 200 erog 100 mcg",
  },
  {
    commercialName: "Beclometasone/Formoterolo",
    activeIngredient: "Beclometasone/Formoterolo",
    searchAliases: ["Foster"],
    dosageForm: "polvere inalatoria 100/6mcg 120 dosi",
    price: 49.31,
    category: "Pneumologia",
    source: "AIFA Classe A AIC 037789031 FOSTER*polv inal 120 dosi 100 mcg + 6 mcg",
  },
  {
    commercialName: "Tiotropio",
    activeIngredient: "Tiotropio",
    searchAliases: ["Spiriva"],
    dosageForm: "capsule per inalazione 18mcg",
    price: 42.39,
    category: "Pneumologia",
    source: "AIFA Classe A AIC 035668058 SPIRIVA*30 cps 18 mcg handihaler",
  },
  {
    commercialName: "Salmeterolo/Fluticasone",
    activeIngredient: "Salmeterolo/Fluticasone",
    searchAliases: ["Seretide Diskus"],
    dosageForm: "polvere inalatoria 50/100mcg 60 dosi",
    price: 24.21,
    category: "Pneumologia",
    source: "AIFA Classe A AIC 034371043 SERETIDE*DISKUS polv inal 60 dosi 50 + 100 mcg",
  },
  {
    commercialName: "Prednisone",
    activeIngredient: "Prednisone",
    searchAliases: ["Deltacortene"],
    dosageForm: "compresse 25mg",
    price: 5.87,
    category: "Pneumologia",
    source: "AIFA Classe A AIC 010089035 DELTACORTENE*10 cpr 25 mg",
  },
  {
    commercialName: "Levofloxacina",
    activeIngredient: "Levofloxacina",
    searchAliases: ["Tavanic"],
    dosageForm: "compresse 500mg",
    price: 8.25,
    category: "Pneumologia",
    source: "AIFA Classe A AIC 033634039 TAVANIC*5 cpr rivestite 500 mg",
  },
  {
    commercialName: "Azitromicina",
    activeIngredient: "Azitromicina",
    searchAliases: ["Zitromax"],
    dosageForm: "compresse 500mg",
    price: 7.82,
    category: "Pneumologia",
    source: "AIFA Classe A AIC 027860042 ZITROMAX*3 cpr rivestite 500 mg",
  },

  // --- Gastroenterologia ---
  {
    commercialName: "Omeprazolo",
    activeIngredient: "Omeprazolo",
    searchAliases: ["Antra"],
    dosageForm: "capsule gastroresistenti 20mg",
    price: 7.58,
    category: "Gastroenterologia",
    source: "AIFA Classe A AIC 028245090 ANTRA*14 cps gastroresistenti 20 mg",
  },
  {
    commercialName: "Esomeprazolo",
    activeIngredient: "Esomeprazolo",
    searchAliases: ["Nexium"],
    dosageForm: "compresse gastroresistenti 20mg",
    price: 7.08,
    category: "Gastroenterologia",
    source: "AIFA Classe A AIC 034972265 NEXIUM*14 cpr gastroresistenti 20 mg",
  },
  {
    commercialName: "Pantoprazolo",
    activeIngredient: "Pantoprazolo",
    searchAliases: ["Pantoprazolo Sandoz"],
    dosageForm: "compresse gastroresistenti 20mg",
    price: 3.94,
    category: "Gastroenterologia",
    source: "AIFA Classe A AIC 038139034 PANTOPRAZOLO*14 cpr gastroresistenti 20 mg (equivalente)",
  },
  {
    commercialName: "Rifaximina",
    activeIngredient: "Rifaximina",
    searchAliases: ["Normix"],
    dosageForm: "compresse 200mg",
    price: 7.56,
    category: "Gastroenterologia",
    source: "AIFA Classe A AIC 025300029 NORMIX*12 cpr rivestite 200 mg",
  },
  {
    commercialName: "Metoclopramide",
    activeIngredient: "Metoclopramide",
    searchAliases: ["Plasil"],
    dosageForm: "fiale 10mg",
    price: 1.89,
    category: "Gastroenterologia",
    source: "AIFA Classe A AIC 020766010 PLASIL*10 mg/2 ml 5 fiale",
  },
  {
    commercialName: "Metronidazolo",
    activeIngredient: "Metronidazolo",
    searchAliases: ["Flagyl"],
    dosageForm: "compresse 250mg",
    price: 2.57,
    category: "Gastroenterologia",
    source: "AIFA Classe A AIC 018505038 FLAGYL*20 cpr 250 mg",
  },
  {
    commercialName: "Lattulosio",
    activeIngredient: "Lattulosio",
    searchAliases: ["Laevolac"],
    dosageForm: "sciroppo 66.7% 180ml",
    price: 4.8,
    category: "Gastroenterologia",
    source: "AIFA Classe A AIC 022711129 LAEVOLAC EPS*sciroppo 180 ml 66,7 g/100 ml",
  },
  {
    commercialName: "Sodio alginato / Sodio bicarbonato",
    activeIngredient: "Sodio alginato / Sodio bicarbonato",
    searchAliases: ["Gaviscon"],
    dosageForm: "sospensione orale bustine",
    price: 8.9,
    category: "Gastroenterologia",
    source: "AIFA Classe C GAVISCON*bustine — non rimborsato SSN (fascia C)",
  },
  {
    commercialName: "Mesalazina",
    activeIngredient: "Mesalazina",
    searchAliases: ["Pentasa"],
    dosageForm: "compresse rilascio modificato 500mg",
    price: 20.85,
    category: "Gastroenterologia",
    source: "AIFA Classe A AIC 027130071 PENTASA*50 cpr 500 mg rilascio modificato",
  },

  // --- Urgenza / area critica ---
  {
    commercialName: "Furosemide",
    activeIngredient: "Furosemide",
    searchAliases: ["Lasix fiale"],
    dosageForm: "fiale 20mg",
    price: 2.27,
    category: "Urgenza",
    source: "AIFA Classe A AIC 020465011 LASIX*5 fiale 20 mg 2 ml",
  },
  {
    commercialName: "Amiodarone",
    activeIngredient: "Amiodarone",
    searchAliases: ["Cordarone EV"],
    dosageForm: "fiale 150mg",
    price: 5.63,
    category: "Urgenza",
    source: "AIFA Classe H AIC 025035039 CORDARONE*6 fiale EV 150 mg 3 ml pubblico 5,63 €",
  },
  {
    commercialName: "Adrenalina",
    activeIngredient: "Adrenalina",
    searchAliases: [],
    dosageForm: "fiale 0.5mg",
    price: 1.22,
    category: "Urgenza",
    source: "AIFA Classe A AIC 030650016 ADRENALINA*5 fiale 0,5 mg 1 ml SALF",
  },
  {
    commercialName: "Atropina",
    activeIngredient: "Atropina",
    searchAliases: ["Atropina solfato"],
    dosageForm: "fiale 0.5mg",
    price: 1.62,
    category: "Urgenza",
    source: "AIFA Classe A AIC 030653012 ATROPINA SOLFATO*5 fiale 0,5 mg 1 ml SALF",
  },
  {
    commercialName: "Ketorolac",
    activeIngredient: "Ketorolac",
    searchAliases: ["Toradol"],
    dosageForm: "fiale 30mg",
    price: 4.06,
    category: "Urgenza",
    source: "AIFA Classe A AIC 027253020 TORADOL*3 fiale IM EV 30 mg 1 ml",
  },
  {
    commercialName: "Morfina",
    activeIngredient: "Morfina",
    searchAliases: ["Morfina cloridrato"],
    dosageForm: "fiale 10mg",
    price: 1.6,
    category: "Urgenza",
    source: "AIFA Classe A AIC 030798033 MORFINA CLORIDRATO*1 fiala SC IM EV 10 mg 1 ml",
  },
  {
    commercialName: "Verapamil",
    activeIngredient: "Verapamil",
    searchAliases: ["Isoptin EV"],
    dosageForm: "fiale 5mg",
    price: 3.2,
    category: "Urgenza",
    source: "AIFA Classe A AIC 020609071 ISOPTIN*5 fiale EV 5 mg 2 ml",
  },
  {
    commercialName: "Glucagone",
    activeIngredient: "Glucagone",
    searchAliases: ["Glucagen"],
    dosageForm: "fiale 1mg",
    price: 23.97,
    category: "Urgenza",
    source: "AIFA Classe H AIC 027489020 GLUCAGEN*1 fiala 1 mg pubblico 23,97 €",
  },
  {
    commercialName: "Metilprednisolone",
    activeIngredient: "Metilprednisolone",
    searchAliases: ["Solumedrol"],
    dosageForm: "flaconcino 500mg",
    price: 17.77,
    category: "Urgenza",
    source: "AIFA Classe A AIC 023202056 SOLUMEDROL*1 flaconcino IM EV 500 mg",
  },
  {
    commercialName: "Piperacillina/Tazobactam",
    activeIngredient: "Piperacillina/Tazobactam",
    searchAliases: ["Tazocin"],
    dosageForm: "flaconcino 4g/0.5g",
    price: 13.82,
    category: "Urgenza",
    source: "AIFA Classe H AIC 037666029 PIPERACILLINA E TAZOBACTAM*1 fl EV 4 g + 0,5 g pubblico 13,82 €",
  },
  {
    commercialName: "Noradrenalina",
    activeIngredient: "Noradrenalina",
    searchAliases: ["Noradrenalina tartrato"],
    dosageForm: "fiale 2mg/ml",
    price: 13.99,
    category: "Urgenza",
    source: "AIFA Classe H AIC 034808028 NORADRENALINA TARTRATO*10 fiale EV 1 ml 2 mg/ml pubblico 13,99 €",
  },
  {
    commercialName: "Scopolamina butilbromuro",
    activeIngredient: "Scopolamina butilbromuro",
    searchAliases: ["Buscopan"],
    dosageForm: "fiale 20mg",
    price: 2.99,
    category: "Urgenza",
    source: "AIFA Classe A AIC 006979037 BUSCOPAN*6 fiale IM EV 20 mg 1 ml",
  },

  // --- PS / reparto: analgesici (Tachipirina, Brufen, Voltaren). Toradol è già in elenco. ---
  {
    commercialName: "Paracetamolo",
    activeIngredient: "Paracetamolo",
    searchAliases: ["Tachipirina"],
    dosageForm: "compresse 1000mg",
    price: 4.2,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe A. Analgesico non oppioide, via orale.",
  },
  {
    commercialName: "Paracetamolo",
    activeIngredient: "Paracetamolo",
    searchAliases: ["Tachipirina"],
    dosageForm: "flacone 1000mg/100ml",
    price: 3.8,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Analgesico non oppioide, via endovenosa.",
  },
  {
    commercialName: "Ibuprofene",
    activeIngredient: "Ibuprofene",
    searchAliases: ["Brufen"],
    dosageForm: "compresse 600mg",
    price: 6.5,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe A. FANS, via orale.",
  },
  {
    commercialName: "Diclofenac",
    activeIngredient: "Diclofenac",
    searchAliases: ["Voltaren"],
    dosageForm: "fiale 75mg",
    price: 4.1,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe A. FANS, via intramuscolare o endovenosa.",
  },

  // --- Oppiacei e antagonista. Morfina cloridrato è già in elenco. ---
  {
    commercialName: "Fentanil",
    activeIngredient: "Fentanil",
    searchAliases: ["Fentanest"],
    dosageForm: "fiale 100mcg",
    price: 2.8,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Oppiaceo, via endovenosa.",
  },
  {
    commercialName: "Tramadolo",
    activeIngredient: "Tramadolo",
    searchAliases: ["Contramal"],
    dosageForm: "fiale 100mg",
    price: 3.4,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe A. Oppiaceo, via endovenosa o intramuscolare.",
  },
  {
    commercialName: "Naloxone",
    activeIngredient: "Naloxone",
    searchAliases: ["Narcan"],
    dosageForm: "fiale 0.4mg",
    price: 8.5,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Antagonista oppioide, via endovenosa.",
  },

  // --- Cardiovascolari di emergenza. Adrenalina, atropina, amiodarone e furosemide sono già in elenco. ---
  {
    commercialName: "Adenosina",
    activeIngredient: "Adenosina",
    searchAliases: [],
    dosageForm: "fiale 6mg",
    price: 12,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Anti-aritmico, via endovenosa.",
  },
  {
    commercialName: "Nitroglicerina",
    activeIngredient: "Nitroglicerina",
    searchAliases: ["Venitrin"],
    dosageForm: "fiale 5mg",
    price: 3.9,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Nitrato, via endovenosa.",
  },
  {
    commercialName: "Eparina sodica",
    activeIngredient: "Eparina sodica",
    searchAliases: [],
    dosageForm: "fiale 5000 UI",
    price: 2.1,
    category: "Cardiologia",
    source: "Tariffa didattica di reparto. Classe H. Anticoagulante, via endovenosa o sottocutanea.",
  },

  // --- Respiratori. Salbutamolo è già presente come Ventolin. ---
  {
    commercialName: "Salbutamolo",
    activeIngredient: "Salbutamolo",
    searchAliases: ["Broncovaleas"],
    dosageForm: "sospensione inalatoria 100mcg",
    price: 4.2,
    category: "Pneumologia",
    source: "Tariffa didattica di reparto. Classe A. Beta-2 agonista, via inalatoria.",
  },
  {
    commercialName: "Ipratropio bromuro",
    activeIngredient: "Ipratropio bromuro",
    searchAliases: ["Atrovent"],
    dosageForm: "soluzione per nebulizzazione 250mcg/ml",
    price: 6.8,
    category: "Pneumologia",
    source: "Tariffa didattica di reparto. Classe A. Anticolinergico inalatorio.",
  },

  // --- Corticosteroidi. Prednisone (Deltacortene) e metilprednisolone 500 mg (Solumedrol) sono già in elenco. ---
  {
    commercialName: "Metilprednisolone",
    activeIngredient: "Metilprednisolone",
    searchAliases: ["Urbason"],
    dosageForm: "fiale 40mg",
    price: 3.6,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe A. Corticosteroide, via endovenosa o intramuscolare.",
  },
  {
    commercialName: "Desametasone",
    activeIngredient: "Desametasone",
    searchAliases: ["Soldesam"],
    dosageForm: "fiale 4mg",
    price: 2.4,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe A. Corticosteroide, via endovenosa o intramuscolare.",
  },

  // --- Gastroenterologici. PPI e Plasil sono già in elenco. ---
  {
    commercialName: "Ondansetron",
    activeIngredient: "Ondansetron",
    searchAliases: ["Zofran"],
    dosageForm: "fiale 8mg",
    price: 7.5,
    category: "Gastroenterologia",
    source: "Tariffa didattica di reparto. Classe H. Antiemetico, via endovenosa.",
  },
  {
    commercialName: "Loperamide",
    activeIngredient: "Loperamide",
    searchAliases: ["Imodium"],
    dosageForm: "compresse 2mg",
    price: 5.9,
    category: "Gastroenterologia",
    source: "Tariffa didattica di reparto. Classe C. Antipropulsivo, via orale.",
  },
  {
    commercialName: "Macrogol",
    activeIngredient: "Macrogol",
    searchAliases: ["Movicol"],
    dosageForm: "bustine",
    price: 8.4,
    category: "Gastroenterologia",
    source: "Tariffa didattica di reparto. Classe C. Lassativo osmotico, via orale.",
  },

  // --- Sedativi e antagonista benzodiazepinico ---
  {
    commercialName: "Diazepam",
    activeIngredient: "Diazepam",
    searchAliases: ["Valium"],
    dosageForm: "fiale 10mg",
    price: 2.8,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe A. Benzodiazepina, via endovenosa o intramuscolare.",
  },
  {
    commercialName: "Lorazepam",
    activeIngredient: "Lorazepam",
    searchAliases: ["Tavor"],
    dosageForm: "compresse 2.5mg",
    price: 4.5,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe C. Benzodiazepina, via orale.",
  },
  {
    commercialName: "Midazolam",
    activeIngredient: "Midazolam",
    searchAliases: ["Ipnovel"],
    dosageForm: "fiale 5mg",
    price: 3.2,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Benzodiazepina, via endovenosa.",
  },
  {
    commercialName: "Flumazenil",
    activeIngredient: "Flumazenil",
    searchAliases: ["Anexate"],
    dosageForm: "fiale 0.5mg",
    price: 14,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Antagonista benzodiazepinico, via endovenosa.",
  },

  // --- Antibiotici. Augmentin, Rocefin, Tavanic, Zitromax e il generico pip/tazo sono già in elenco. ---
  

  // --- Fluidi e metabolici ---
  {
    commercialName: "Sodio cloruro",
    activeIngredient: "Sodio cloruro",
    searchAliases: ["Soluzione Fisiologica 0.9%"],
    dosageForm: "flacone 500ml",
    price: 1.2,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Cristalloide, via endovenosa.",
  },
  {
    commercialName: "Ringer lattato",
    activeIngredient: "Ringer lattato",
    searchAliases: [],
    dosageForm: "flacone 500ml",
    price: 1.4,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Cristalloide, via endovenosa.",
  },
  {
    commercialName: "Glucosio",
    activeIngredient: "Glucosio",
    searchAliases: ["Glucosata 5%"],
    dosageForm: "flacone 500ml",
    price: 1.2,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Soluzione glucosata, via endovenosa.",
  },
  {
    commercialName: "Insulina umana",
    activeIngredient: "Insulina umana",
    searchAliases: ["Actrapid"],
    dosageForm: "flaconcino 100 UI/ml",
    price: 8.9,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe A. Insulina rapida, via endovenosa o sottocutanea.",
  },
  {
    commercialName: "Potassio cloruro",
    activeIngredient: "Potassio cloruro",
    searchAliases: [],
    dosageForm: "fiale 20 mEq",
    price: 1.8,
    category: "Urgenza",
    source: "Tariffa didattica di reparto. Classe H. Elettrolita, via endovenosa.",
  },

  // --- Psichiatria (tariffe didattiche di reparto, casi PSIC) ---
  {
    commercialName: "Sertralina",
    activeIngredient: "Sertralina",
    searchAliases: ["Zoloft"],
    dosageForm: "compresse 50mg",
    price: 6.2,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe A. SSRI, via orale.",
  },
  {
    commercialName: "Escitalopram",
    activeIngredient: "Escitalopram",
    searchAliases: ["Cipralex"],
    dosageForm: "compresse 10mg",
    price: 5.8,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe A. SSRI, via orale.",
  },
  {
    commercialName: "Olanzapina",
    activeIngredient: "Olanzapina",
    searchAliases: ["Zyprexa"],
    dosageForm: "compresse 10mg",
    price: 8.4,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe A. Antipsicotico atipico, via orale.",
  },
  {
    commercialName: "Quetiapina",
    activeIngredient: "Quetiapina",
    searchAliases: ["Seroquel"],
    dosageForm: "compresse 100mg",
    price: 7.2,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe A. Antipsicotico atipico, via orale.",
  },
  {
    commercialName: "Risperidone",
    activeIngredient: "Risperidone",
    searchAliases: ["Risperdal"],
    dosageForm: "compresse 2mg",
    price: 6.8,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe A. Antipsicotico atipico, via orale.",
  },
  {
    commercialName: "Aloperidolo",
    activeIngredient: "Aloperidolo",
    searchAliases: ["Serenase"],
    dosageForm: "fiale 2mg",
    price: 2.4,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe H. Antipsicotico tipico, via intramuscolare.",
  },
  {
    commercialName: "Litio carbonato",
    activeIngredient: "Litio carbonato",
    searchAliases: ["Carbolithium"],
    dosageForm: "compresse 300mg",
    price: 5.5,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe A. Stabilizzatore dell'umore, via orale.",
  },
  {
    commercialName: "Valproato di sodio",
    activeIngredient: "Valproato di sodio",
    searchAliases: ["Depakin"],
    dosageForm: "compresse 500mg",
    price: 6.1,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe A. Stabilizzatore dell'umore, via orale.",
  },
  {
    commercialName: "Tiamina",
    activeIngredient: "Tiamina",
    searchAliases: ["Benerva"],
    dosageForm: "fiale 100mg",
    price: 1.9,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe H. Vitamina B1, via endovenosa.",
  },
  {
    commercialName: "Dantrolene",
    activeIngredient: "Dantrolene",
    searchAliases: ["Dantrium"],
    dosageForm: "fiale 20mg",
    price: 12,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe H. Miorilassante nella sindrome neurolettica maligna.",
  },
  {
    commercialName: "Bromocriptina",
    activeIngredient: "Bromocriptina",
    searchAliases: ["Parlodel"],
    dosageForm: "compresse 2.5mg",
    price: 7.5,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe A. Agonista dopaminergico, via orale.",
  },
  {
    commercialName: "Propranololo",
    activeIngredient: "Propranololo",
    searchAliases: ["Inderal"],
    dosageForm: "compresse 40mg",
    price: 3.2,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe A. Beta-bloccante, via orale. Controindicato nell'intossicazione da cocaina.",
  },
  {
    commercialName: "Alprazolam",
    activeIngredient: "Alprazolam",
    searchAliases: ["Xanax"],
    dosageForm: "compresse 0.5mg",
    price: 4.2,
    category: "Psichiatria",
    source: "Tariffa didattica di reparto. Classe C. Benzodiazepina, via orale.",
  },

  // --- Reumatologia (tariffe didattiche di reparto, casi REUMA) ---
  {
    commercialName: "Metotrexato",
    activeIngredient: "Metotrexato",
    searchAliases: [],
    dosageForm: "compresse 10mg",
    price: 12.5,
    category: "Reumatologia",
    source: "Tariffa didattica di reparto. Classe A. Antimetabolita, via orale settimanale.",
  },
  {
    commercialName: "Idrossiclorochina",
    activeIngredient: "Idrossiclorochina",
    searchAliases: [],
    dosageForm: "compresse 200mg",
    price: 8,
    category: "Reumatologia",
    source: "Tariffa didattica di reparto. Classe A. Antimalarico di fondo, via orale.",
  },
  
  {
    commercialName: "Adalimumab",
    activeIngredient: "Adalimumab",
    searchAliases: [],
    dosageForm: "siringa preriempita 40mg",
    price: 450,
    category: "Reumatologia",
    source: "Tariffa didattica di reparto. Classe H. Anti-TNF, via sottocutanea.",
  },
  {
    commercialName: "Colchicina",
    activeIngredient: "Colchicina",
    searchAliases: [],
    dosageForm: "compresse 1mg",
    price: 3.5,
    category: "Reumatologia",
    source: "Tariffa didattica di reparto. Classe A. Antinfiammatorio per la gotta, via orale.",
  },
  {
    commercialName: "Allopurinolo",
    activeIngredient: "Allopurinolo",
    searchAliases: [],
    dosageForm: "compresse 300mg",
    price: 5,
    category: "Reumatologia",
    source: "Tariffa didattica di reparto. Classe A. Inibitore della xantina ossidasi, via orale.",
  },

  // --- Geriatria (tariffe didattiche di reparto) ---
  {
    commercialName: "Donepezil",
    activeIngredient: "Donepezil",
    searchAliases: [],
    dosageForm: "compresse 5 mg",
    price: 15,
    category: "Geriatria",
    source: "Tariffa didattica di reparto. Classe A. Inibitore dell'acetilcolinesterasi, via orale.",
  },
  {
    commercialName: "Memantina",
    activeIngredient: "Memantina",
    searchAliases: [],
    dosageForm: "compresse 10 mg",
    price: 20,
    category: "Geriatria",
    source: "Tariffa didattica di reparto. Classe A. Antagonista NMDA, via orale.",
  },
  {
    commercialName: "Quetiapina",
    activeIngredient: "Quetiapina",
    searchAliases: [],
    dosageForm: "compresse 25 mg",
    price: 5,
    category: "Geriatria",
    source: "Tariffa didattica di reparto. Classe A. Antipsicotico atipico a basso dosaggio per BPSD, via orale.",
  },
  {
    commercialName: "Aloperidolo",
    activeIngredient: "Aloperidolo",
    searchAliases: [],
    dosageForm: "gocce 2 mg/ml",
    price: 3,
    category: "Geriatria",
    source: "Tariffa didattica di reparto. Classe A. Antipsicotico tipico in gocce, via orale.",
  },
  {
    commercialName: "Colecalciferolo",
    activeIngredient: "Colecalciferolo",
    searchAliases: ["Colecalciferolo (Vitamina D)"],
    dosageForm: "25.000 UI",
    price: 6,
    category: "Geriatria",
    source: "Tariffa didattica di reparto. Classe A. Vitamina D3, via orale.",
  },
];

async function main() {
  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error("DATABASE_URL is not set. Configure .env.local before running.");
  }

  if (MEDICATIONS.length < 30) {
    throw new Error(`Seed catalog too small: ${MEDICATIONS.length} (need ≥ 30).`);
  }

  const byCategory = new Map<string, number>();
  const byBand = new Map<string, number>();
  for (const med of MEDICATIONS) {
    const aifaBand = aifaBandFromSourceNote(med.source);
    byCategory.set(med.category, (byCategory.get(med.category) ?? 0) + 1);
    byBand.set(aifaBand, (byBand.get(aifaBand) ?? 0) + 1);
    const payload = {
      commercialName: med.commercialName,
      activeIngredient: med.activeIngredient,
      searchAliases: med.searchAliases,
      dosageForm: med.dosageForm,
      price: med.price,
      category: med.category,
    };
    const previousNames = [med.commercialName, ...med.searchAliases];
    const existing = await prisma.medication.findFirst({
      where: {
        dosageForm: med.dosageForm,
        commercialName: { in: previousNames },
      },
      select: { id: true },
    });
    if (existing) {
      await prisma.medication.update({
        where: { id: existing.id },
        data: { ...payload, aifaBand },
      });
      await prisma.medication.deleteMany({
        where: {
          dosageForm: med.dosageForm,
          commercialName: { in: med.searchAliases },
          id: { not: existing.id },
        },
      });
    } else {
      await prisma.medication.create({
        data: { ...payload, aifaBand },
      });
    }
  }

  const total = await prisma.medication.count();
  console.log(`Seeded ${MEDICATIONS.length} medications (${total} rows in Medication).`);
  console.log("By category:");
  for (const [category, count] of [...byCategory.entries()].sort()) {
    console.log(`  ${category}: ${count}`);
  }
  console.log("By AIFA band:");
  for (const [band, count] of [...byBand.entries()].sort()) {
    console.log(`  Fascia ${band}: ${count}`);
  }

  const required = [
    "Furosemide",
    "Pantoprazolo",
    "Amoxicillina/Acido clavulanico",
    "Apixaban",
    "Ceftriaxone",
  ];
  const rows = await prisma.medication.findMany({
    where: { commercialName: { in: required } },
    select: { commercialName: true, dosageForm: true, price: true, category: true },
    orderBy: { commercialName: "asc" },
  });
  console.log("\nRequired examples:");
  console.table(rows);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
