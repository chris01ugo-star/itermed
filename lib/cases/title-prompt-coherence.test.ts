import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { titlePromptCoherenceIssues } from "@/lib/cases/title-prompt-coherence";
import { selectRoleplayScript } from "@/lib/cases/roleplay-script";

describe("title and patient prompt coherence", () => {
  it("treats chest pressure as the same symptom as chest pain", () => {
    const issues = titlePromptCoherenceIssues({
      title: "Uomo 58 anni con dolore toracico oppressivo e sudorazione",
      description: "Dolore toracico retrosternale oppressivo da 40 minuti.",
      patientPrompt: "Da circa 40 minuti hai un dolore oppressivo, come un peso dietro lo sterno.",
    });
    assert.deepEqual(issues, []);
  });

  it("does not treat a denied chest-pain history as the presenting symptom", () => {
    const issues = titlePromptCoherenceIssues({
      title: "Uomo 31 anni in screening per familiarità cardiologica",
      description: "Lieve dispnea da sforzo. Non ha mai avuto episodi di dolore toracico.",
      patientPrompt: "A volte ho palpitazioni, ma non ho mai avuto dolori al petto.",
    });
    assert.deepEqual(issues, []);
  });

  it("flags a chest-pain title when the patient script forbids describing it", () => {
    const issues = titlePromptCoherenceIssues({
      title: "Paziente diabetico con dolore toracico atipico",
      description: "Dispnea, nausea ed epigastralgia.",
      patientPrompt: "Hai mancanza d'aria e un fastidio allo stomaco. Non descrivere un dolore toracico tipico.",
    });
    assert.ok(issues.some((issue) => issue.code === "title_symptom_denied_by_patient" || issue.code === "title_symptom_missing_in_prompt"));
  });

  it("keeps the catalog script when a normal session carries a stale prompt", () => {
    const script = selectRoleplayScript({
      isVariant: false,
      variantPrompt: "Copione vecchio con il nome completo.",
      catalogPrompt: "Da 40 minuti ho un dolore oppressivo dietro lo sterno.",
      clientPrompt: "Copione del browser non aggiornato.",
    });
    assert.equal(script, "Da 40 minuti ho un dolore oppressivo dietro lo sterno.");
  });

  it("keeps an intentional variant prompt", () => {
    const script = selectRoleplayScript({
      isVariant: true,
      variantPrompt: "Variante: oggi il dolore è iniziato dopo uno sforzo.",
      catalogPrompt: "Copione del catalogo.",
    });
    assert.equal(script, "Variante: oggi il dolore è iniziato dopo uno sforzo.");
  });
});
