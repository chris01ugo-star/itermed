import { idsCoveredBy } from "@/lib/exam-aliases";
import type { EmergencyCommand } from "@/lib/simulator/emergency-commands";

type Baseline = Record<string, unknown> | null | undefined;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** Reperto scritto nel caso, poi i parametri vitali, poi la sola registrazione del gesto. */
export function emergencyFinding(command: EmergencyCommand, baseline: Baseline): string {
  const values = record(record(record(baseline).advancedExams).values);
  const finding = [command.id, ...idsCoveredBy(command.id, Object.keys(values))]
    .map((id) => record(values[id]).finding)
    .filter((text): text is string => typeof text === "string" && text.trim().length > 0)
    .map((text) => text.trim())
    .join(" ");
  const vitals = record(record(baseline).vitals);
  const number = (key: string) => (Number.isFinite(Number(vitals[key])) && vitals[key] != null ? Number(vitals[key]) : null);

  if (command.id === "monitor") {
    const rate = number("heartRate");
    const breaths = number("respiratoryRate");
    const spo2 = number("spo2");
    const temperature = number("temperature");
    const pressure = typeof vitals.bloodPressure === "string" ? vitals.bloodPressure : "";
    const noOutput = /^0\s*\/\s*0$/.test(pressure);
    const readings = [
      rate !== null ? `FC ${rate} bpm` : "",
      pressure ? (noOutput ? "PA non rilevabile" : `PA ${pressure} mmHg`) : "",
      spo2 !== null ? (spo2 > 0 ? `SpO₂ ${spo2}%` : "SpO₂ non rilevabile") : "",
      breaths !== null ? `FR ${breaths}/min` : "",
      temperature !== null ? `T ${temperature} °C` : "",
    ].filter(Boolean);
    return [finding, readings.length > 0 ? `${readings.join(", ")}.` : ""].filter(Boolean).join(" ") || command.performed;
  }
  if (finding) return finding;
  if (command.id === "polso" && typeof vitals.bloodPressure === "string") {
    return /^0\s*\/\s*0$/.test(vitals.bloodPressure) ? "Polso centrale assente." : "Polso centrale presente.";
  }
  return command.performed;
}
