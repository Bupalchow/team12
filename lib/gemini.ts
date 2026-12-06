import { GatewayConfig } from "@/lib/types";

export const DEFAULT_GEMINI_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta";
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export interface GeminiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * Resolves the effective Gemini API configuration from optional per-request
 * overrides and environment variables, defaulting to the latest Flash-Lite model.
 */
export function resolveGeminiConfig(
  overrides?: Partial<GatewayConfig>
): GatewayConfig {
  return {
    baseUrl:
      overrides?.baseUrl ||
      process.env.GEMINI_BASE_URL ||
      DEFAULT_GEMINI_BASE_URL,
    apiKey: overrides?.apiKey || process.env.GEMINI_API_KEY || "",
    model: overrides?.model || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    mode: overrides?.mode || "auto",
  };
}

/**
 * Calls the Google Gemini generateContent REST endpoint and returns the
 * concatenated non-thought response text.
 */
export async function callGemini(
  config: GatewayConfig,
  messages: GeminiMessage[],
  options: { temperature?: number; jsonMode?: boolean } = {}
): Promise<string> {
  const { temperature = 0.2, jsonMode = false } = options;
  const baseUrl = (config.baseUrl || DEFAULT_GEMINI_BASE_URL).replace(
    /\/+$/,
    ""
  );
  const rawModel = config.model || DEFAULT_GEMINI_MODEL;
  const model = rawModel.startsWith("models/")
    ? rawModel.slice("models/".length)
    : rawModel;
  const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;

  const systemParts = messages
    .filter((m) => m.role === "system" && m.content.trim())
    .map((m) => ({ text: m.content }));

  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

  const payload: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature,
      ...(jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  if (systemParts.length > 0) {
    payload.systemInstruction = { parts: systemParts };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    const parts: Array<{ text?: string; thought?: boolean }> =
      data?.candidates?.[0]?.content?.parts || [];
    const content = parts
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("")
      .trim();

    if (!content) {
      throw new Error("Empty response from Gemini API");
    }
    return content;
  } finally {
    clearTimeout(timeout);
  }
}
