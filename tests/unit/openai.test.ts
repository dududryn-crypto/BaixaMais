import { describe, expect, it } from "vitest";
import { AiError, OpenAIProvider } from "@/services/ai/ai-provider";

function res(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}
const ok = (content: string) =>
  res(200, { model: "modelo-x", choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
const req = { model: "modelo-x", system: "s", messages: [{ role: "user" as const, content: "u" }], maxTokens: 100, jsonSchema: { name: "t", schema: { type: "object" } } };
const noSleep = async () => undefined;

describe("provedor OpenAI", () => {
  it("envia Structured Outputs e devolve texto e uso", async () => {
    let sent: Record<string, unknown> = {};
    const p = new OpenAIProvider("sk-test", async (_u, init) => {
      sent = JSON.parse(String(init?.body));
      return ok('{"a":1}');
    }, noSleep);
    const r = await p.complete(req);
    expect(r.text).toBe('{"a":1}');
    expect(r.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
    expect(sent).toMatchObject({ model: "modelo-x", response_format: { type: "json_schema", json_schema: { name: "t", strict: true } } });
  });

  it("sem chave não chama a API", async () => {
    const p = new OpenAIProvider("", async () => {
      throw new Error("não deveria chamar");
    }, noSleep);
    await expect(p.complete(req)).rejects.toThrow();
  });

  it("tenta de novo em 429/5xx e depois desiste com erro claro", async () => {
    let calls = 0;
    const p = new OpenAIProvider("sk-test", async () => {
      calls++;
      return calls < 3 ? res(429, { error: { message: "rate" } }, { "retry-after": "1" }) : ok('{"b":2}');
    }, noSleep);
    expect((await p.complete(req)).text).toBe('{"b":2}');
    expect(calls).toBe(3);

    const always = new OpenAIProvider("sk-test", async () => res(503, "indisponível"), noSleep);
    let kind = "";
    try {
      await always.complete(req);
    } catch (e) {
      kind = (e as AiError).kind;
    }
    expect(kind).toBe("provider_error");
  });

  it("chave recusada vira not_configured; recusa do modelo vira refused", async () => {
    const bad = new OpenAIProvider("sk-test", async () => res(401, { error: { message: "Incorrect API key" } }), noSleep);
    let kind = "";
    try {
      await bad.complete(req);
    } catch (e) {
      kind = (e as AiError).kind;
    }
    expect(kind).toBe("not_configured");

    const refused = new OpenAIProvider("sk-test", async () => res(200, { choices: [{ message: { content: null, refusal: "não posso" } }] }), noSleep);
    let k2 = "";
    try {
      await refused.complete(req);
    } catch (e) {
      k2 = (e as AiError).kind;
    }
    expect(k2).toBe("refused");
  });

  it("resposta cortada por limite de tokens é inválida", async () => {
    const p = new OpenAIProvider("sk-test", async () => res(200, { choices: [{ message: { content: '{"a":' }, finish_reason: "length" }] }), noSleep);
    await expect(p.complete(req)).rejects.toThrow();
  });
});
