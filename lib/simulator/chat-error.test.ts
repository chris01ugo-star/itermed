/**
 * Chat error mapping and FORBIDDEN_CASE session reset.
 *
 *   npx tsx --test lib/simulator/chat-error.test.ts
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  CHAT_CLIENT_TIMEOUT_MS,
  CHAT_SERVER_TIMEOUT_MS,
  formatChatErrorCode,
  mapChatError,
  parseChatErrorBody,
} from "@/lib/simulator/chat-error";
import {
  clearPinnedLiveSessionId,
  pinLiveSessionId,
  readLiveSessionIdFromLocation,
  resetLiveSessionForCase,
  resolveAnchoredLiveSessionId,
} from "@/lib/simulator/live-session-pin";

type MemoryStorage = {
  store: Map<string, string>;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  key: (index: number) => string | null;
  readonly length: number;
};

function installBrowserMock(href: string): { location: { href: string } } {
  const store = new Map<string, string>();
  const sessionStorage: MemoryStorage = {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
  const location = { href };
  const history = {
    state: null as unknown,
    replaceState(_state: unknown, _title: string, url: string) {
      location.href = new URL(url, location.href).href;
    },
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location, history, sessionStorage },
  });
  return { location };
}

afterEach(() => {
  clearPinnedLiveSessionId("CASE-A");
  clearPinnedLiveSessionId("CASE-B");
  Reflect.deleteProperty(globalThis, "window");
});

describe("chat error mapping", () => {
  it("keeps the server timeout below the client timeout", () => {
    assert.equal(CHAT_SERVER_TIMEOUT_MS, 45_000);
    assert.equal(CHAT_CLIENT_TIMEOUT_MS, 55_000);
    assert.ok(CHAT_CLIENT_TIMEOUT_MS > CHAT_SERVER_TIMEOUT_MS);
  });

  it("maps 401 UNAUTHORIZED to a login prompt", () => {
    const mapped = mapChatError({
      status: 401,
      body: JSON.stringify({ error: "Unauthorized", code: "UNAUTHORIZED" }),
    });
    assert.equal(mapped.kind, "unauthorized");
    assert.equal(mapped.action, "login");
    assert.match(mapped.message, /Sessione scaduta/);
    assert.doesNotMatch(mapped.message, /timeout o rete/);
  });

  it("maps 403 FORBIDDEN_CASE away from the timeout banner", () => {
    const mapped = mapChatError({
      status: 403,
      body: JSON.stringify({ error: "Forbidden", code: "FORBIDDEN_CASE" }),
    });
    assert.equal(mapped.kind, "forbidden_case");
    assert.equal(mapped.action, "new_session");
    assert.match(mapped.message, /non appartiene a questo caso/);
    assert.doesNotMatch(mapped.message, /timeout o rete/);
  });

  it("maps 429 to a wait-and-retry message", () => {
    const mapped = mapChatError({
      status: 429,
      body: JSON.stringify({ error: "Too many requests" }),
    });
    assert.equal(mapped.kind, "rate_limited");
    assert.match(mapped.message, /Troppi invii/);
  });

  it("maps 502 CHAT_LLM_ERROR without provider details", () => {
    const mapped = mapChatError({
      status: 502,
      body: JSON.stringify({
        error: "Il paziente non riesce a rispondere in questo momento. Riprova.",
        code: "CHAT_LLM_ERROR",
      }),
    });
    assert.equal(mapped.kind, "llm");
    assert.match(mapped.message, /servizio AI/);
    assert.doesNotMatch(mapped.message, /openai|gpt-|provider/i);
  });

  it("maps a real timeout or network failure to the timeout banner", () => {
    assert.equal(mapChatError({ timeout: true, message: "Patient chat timed out" }).kind, "timeout");
    assert.equal(mapChatError({ status: 504, body: JSON.stringify({ code: "CHAT_TIMEOUT" }) }).kind, "timeout");
    assert.equal(mapChatError({ network: true, message: "Failed to fetch" }).kind, "network");
    assert.match(mapChatError({ message: "Failed to fetch" }).message, /timeout o rete/);
  });

  it("keeps a captured 500 HTML body off the timeout banner", () => {
    const mapped = mapChatError({
      status: 500,
      body: "<!DOCTYPE html><html><body>Internal Server Error</body></html>",
      message: "<!DOCTYPE html><html><body>Internal Server Error</body></html>",
    });
    assert.equal(mapped.kind, "internal");
    assert.equal(mapped.status, 500);
    assert.equal(mapped.code, "CHAT_INTERNAL_ERROR");
    assert.doesNotMatch(mapped.message, /timeout o rete/);
    assert.equal(formatChatErrorCode(mapped), "[codice: 500/CHAT_INTERNAL_ERROR]");
  });

  it("maps 400 CHAT_BAD_REQUEST and 403 FORBIDDEN_CASE with technical codes", () => {
    const bad = mapChatError({
      status: 400,
      body: JSON.stringify({ error: "Invalid JSON body", code: "CHAT_BAD_REQUEST" }),
    });
    assert.equal(bad.kind, "bad_request");
    assert.equal(formatChatErrorCode(bad), "[codice: 400/CHAT_BAD_REQUEST]");

    const forbidden = mapChatError({
      status: 403,
      body: JSON.stringify({ error: "Forbidden", code: "FORBIDDEN_CASE" }),
    });
    assert.equal(forbidden.kind, "forbidden_case");
    assert.equal(formatChatErrorCode(forbidden), "[codice: 403/FORBIDDEN_CASE]");
  });

  it("reads the error code from a JSON body", () => {
    assert.equal(parseChatErrorBody('{"code":"FORBIDDEN_CASE"}').code, "FORBIDDEN_CASE");
  });
});

describe("FORBIDDEN_CASE session reset", () => {
  it("clears the incoherent session id from pin and URL", () => {
    const browser = installBrowserMock("http://localhost/case/CASE-B?sessionId=sess-from-a");
    pinLiveSessionId("CASE-B", "sess-from-a");
    assert.equal(resolveAnchoredLiveSessionId("CASE-B", "sess-from-a"), "sess-from-a");

    resetLiveSessionForCase("CASE-B");

    assert.equal(resolveAnchoredLiveSessionId("CASE-B", null), undefined);
    assert.equal(readLiveSessionIdFromLocation(), undefined);
    assert.equal(new URL(browser.location.href).searchParams.get("sessionId"), null);
  });

  it("does not keep the previous case session id after a case change", () => {
    installBrowserMock("http://localhost/case/CASE-B?sessionId=sess-from-a");
    pinLiveSessionId("CASE-A", "sess-from-a");

    assert.equal(resolveAnchoredLiveSessionId("CASE-A", null), "sess-from-a");
    assert.equal(resolveAnchoredLiveSessionId("CASE-B", null), undefined);
  });
});
