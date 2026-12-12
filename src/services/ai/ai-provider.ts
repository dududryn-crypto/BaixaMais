/**
 * Interface de provedor de IA. As regras de negócio dependem apenas desta interface;
 * trocar de fornecedor/modelo = nova implementação + configuração, sem mexer nas regras.
 */

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiCompletionRequest {
  model: string;
  system: string;
  messages: AiMessage[];
  maxTokens: number;
  temperature?: number;
  /** Saída estruturada (JSON Schema). Provedores sem suporte nativo recebem o pedido no prompt. */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
  /** Imagens anexadas à última mensagem do usuário (ex.: print de oferta), em base64 */
  images?: Array<{ mediaType: "image/jpeg" | "image/png" | "image/webp"; base64: string }>;
}

export interface AiCompletionResponse {
  text: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

export interface AiProvider {
  readonly name: string;
  isConfigured(): boolean;
  complete(req: AiCompletionRequest): Promise<AiCompletionResponse>;
}

export class AiError extends Error {
  constructor(
    public kind: "disabled" | "not_configured" | "budget_exceeded" | "provider_error" | "invalid_output" | "rate_limited" | "timeout" | "refused",
    message: string,
  ) {
    super(message);
    this.name = "AiError";
  }
}

/**
 * Anthropic Messages API (https://docs.claude.com/en/api/messages).
 * A chave fica só no servidor (ANTHROPIC_API_KEY) e nunca é enviada ao navegador.
 */
/** Anexa as imagens à ÚLTIMA mensagem do usuário, no formato de cada provedor. */
function withAnthropicImages(req: AiCompletionRequest): unknown[] {
  if (!req.images?.length) return req.messages;
  return req.messages.map((m, i) =>
    i === req.messages.length - 1 && m.role === "user"
      ? { role: "user", content: [...req.images!.map((im) => ({ type: "image", source: { type: "base64", media_type: im.mediaType, data: im.base64 } })), { type: "text", text: m.content }] }
      : m,
  );
}
function withOpenAiImages(req: AiCompletionRequest): unknown[] {
  if (!req.images?.length) return req.messages;
  return req.messages.map((m, i) =>
    i === req.messages.length - 1 && m.role === "user"
      ? { role: "user", content: [{ type: "text", text: m.content }, ...req.images!.map((im) => ({ type: "image_url", image_url: { url: `data:${im.mediaType};base64,${im.base64}` } }))] }
      : m,
  );
}

export class AnthropicProvider implements AiProvider {
  readonly name = "anthropic";
  constructor(private apiKey = process.env.ANTHROPIC_API_KEY) {}

  isConfigured() {
    return Boolean(this.apiKey);
  }

  async complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
    if (!this.apiKey) throw new AiError("not_configured", "ANTHROPIC_API_KEY não configurada.");
    let res: Response;
    try {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: req.model,
          max_tokens: req.maxTokens,
          temperature: req.temperature ?? 0.2,
          system: req.system,
          messages: withAnthropicImages(req),
        }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      throw new AiError("provider_error", `Falha de rede no provedor de IA: ${(e as Error).message}`);
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AiError("provider_error", `Provedor de IA respondeu ${res.status}: ${body.slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      model?: string;
      content?: Array<{ type: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const text = (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    return {
      text,
      model: data.model ?? req.model,
      usage: { inputTokens: data.usage?.input_tokens ?? 0, outputTokens: data.usage?.output_tokens ?? 0 },
    };
  }
}

/**
 * OpenAI — API oficial (Chat Completions) com Structured Outputs:
 * https://platform.openai.com/docs/guides/structured-outputs
 * Usa fetch nativo (sem SDK) para não adicionar dependências. A chave fica só no servidor.
 * Retentativas automáticas para 429/5xx/timeout com espera crescente (respeita Retry-After).
 */
export class OpenAIProvider implements AiProvider {
  readonly name = "openai";
  constructor(
    private apiKey = process.env.OPENAI_API_KEY,
    private fetchImpl: typeof fetch = (...a) => fetch(...a),
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
    private baseUrl = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
  ) {}

  isConfigured() {
    return Boolean(this.apiKey);
  }

  async complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
    if (!this.apiKey) throw new AiError("not_configured", "OPENAI_API_KEY não configurada.");
    const body: Record<string, unknown> = {
      model: req.model,
      messages: [{ role: "system", content: req.system }, ...withOpenAiImages(req)],
      max_completion_tokens: req.maxTokens,
    };
    // Modelos GPT-5: sem "raciocínio" (é ele que gasta token e deixa lento). 5.x aceita "none"; o gpt-5 original, "minimal".
    if (/^gpt-5\./i.test(req.model)) body.reasoning_effort = "none";
    else if (/^gpt-5(-|$)/i.test(req.model)) body.reasoning_effort = "minimal";
    if (req.jsonSchema) {
      body.response_format = { type: "json_schema", json_schema: { name: req.jsonSchema.name, strict: true, schema: req.jsonSchema.schema } };
    } else {
      body.response_format = { type: "json_object" };
    }

    const maxAttempts = 3;
    for (let attempt = 1; ; attempt++) {
      let res: Response;
      try {
        res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(90_000),
        });
      } catch (e) {
        const timeout = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError";
        if (attempt < maxAttempts) {
          await this.sleep(1000 * 2 ** attempt);
          continue;
        }
        throw new AiError(timeout ? "timeout" : "provider_error", `Falha de rede na OpenAI: ${(e as Error).message}`);
      }

      if (res.status === 429 || res.status >= 500) {
        if (attempt < maxAttempts) {
          const retryAfter = Number(res.headers.get("retry-after"));
          await this.sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 30) * 1000 : 1000 * 2 ** attempt);
          continue;
        }
        throw new AiError(res.status === 429 ? "rate_limited" : "provider_error", `OpenAI respondeu ${res.status} após ${attempt} tentativas.`);
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        let msg = text.slice(0, 300);
        try {
          msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message?.slice(0, 300) ?? msg;
        } catch {
          /* mantém texto */
        }
        if (res.status === 401 || res.status === 403) throw new AiError("not_configured", `OpenAI recusou a chave (${res.status}): ${msg}`);
        throw new AiError("provider_error", `OpenAI respondeu ${res.status}: ${msg}`);
      }

      const data = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const choice = data.choices?.[0];
      const usage = { inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 };
      if (choice?.message?.refusal) throw new AiError("refused", `O modelo recusou a tarefa: ${choice.message.refusal.slice(0, 200)}`);
      if (choice?.finish_reason === "length") throw new AiError("invalid_output", "Resposta da IA cortada por limite de tokens.");
      const text = choice?.message?.content ?? "";
      if (!text) throw new AiError("invalid_output", "A OpenAI retornou resposta vazia.");
      return { text, model: data.model ?? req.model, usage };
    }
  }
}

export function createAiProvider(name: string): AiProvider {
  switch (name) {
    case "openai":
      return new OpenAIProvider();
    case "anthropic":
      return new AnthropicProvider();
    default:
      throw new AiError("not_configured", `Provedor de IA desconhecido: ${name}`);
  }
}

/** Extrai o primeiro objeto JSON de uma resposta de texto. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidate = fenced ? fenced[1]! : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) throw new AiError("invalid_output", "A IA não retornou JSON.");
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    throw new AiError("invalid_output", "JSON inválido na resposta da IA.");
  }
}
