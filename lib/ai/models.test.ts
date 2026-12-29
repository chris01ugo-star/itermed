import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  MODEL_GPT_61_SOL,
  MODEL_GPT_61_TERRA,
  MODEL_GPT_6_LUNA,
  OBJECT_CALL_TEMPERATURE,
  openAIObjectCall,
  rewriteGpt6ChatBody,
} from "@/lib/ai/models";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("deterministic configuration of structured LLM calls", () => {
  it("asks for temperature 0 on every model", () => {
    assert.equal(OBJECT_CALL_TEMPERATURE, 0);
    for (const model of [MODEL_GPT_61_SOL, MODEL_GPT_61_TERRA, MODEL_GPT_6_LUNA]) {
      assert.equal(openAIObjectCall(model).temperature, 0);
    }
  });

  it("keeps temperature 0 on the wire, except on the model that rejects it", () => {
    assert.equal(rewriteGpt6ChatBody({ model: MODEL_GPT_61_TERRA, temperature: 0 }).temperature, 0);
    assert.equal(rewriteGpt6ChatBody({ model: MODEL_GPT_6_LUNA, temperature: 0 }).temperature, 0);
    assert.equal("temperature" in rewriteGpt6ChatBody({ model: MODEL_GPT_61_SOL, temperature: 0 }), false);
    assert.equal(openAIObjectCall(MODEL_GPT_61_SOL).providerOptions.openai.reasoningEffort, "low");
  });

  it("routes every generateObject call through the shared configuration, without overrides", () => {
    let calls = 0;
    for (const path of [...sources("lib"), ...sources("app")]) {
      const code = readFileSync(path, "utf8");
      // Un alias locale (`generateObjectFn ?? generateObject`) conta come la funzione dell'SDK.
      const call = code.includes("?? generateObject;") ? /\bgenerate(?:Object)?\(\{/g : /\bgenerateObject\(\{/g;
      for (const match of code.matchAll(call)) {
        calls += 1;
        const options = code.slice(match.index, match.index + 400);
        assert.match(options, /^generate(?:Object)?\(\{\s*\.\.\.openAIObjectCall\(/, path);
        assert.doesNotMatch(options, /\btemperature:/, path);
      }
    }
    assert.ok(calls >= 16, `found ${calls} calls`);
  });
});
