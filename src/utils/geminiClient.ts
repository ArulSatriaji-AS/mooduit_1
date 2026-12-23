export interface GeminiHybridRequest {
  contents: unknown;
  systemInstruction?: string;
  tools?: any[];
  model?: string;
}

export interface GeminiHybridResponse {
  text: string;
  output_text: string;
  steps: any[];
  functionCalls: any[];
  source: "server" | "client";
}

export function isValidClientGeminiKey(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length < 10) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("your_api_key") ||
    lower.includes("your_gemini") ||
    lower.includes("replace_me") ||
    lower.includes("placeholder") ||
    lower === "changeme" ||
    lower === "example"
  ) {
    return false;
  }
  return true;
}

export function getClientGeminiKey(): string {
  try {
    const raw =
      typeof process !== "undefined" && process.env
        ? process.env.GEMINI_API_KEY
        : "";
    return isValidClientGeminiKey(raw) ? String(raw).trim() : "";
  } catch {
    return "";
  }
}

export async function callGeminiHybrid(
  payload: GeminiHybridRequest,
): Promise<GeminiHybridResponse> {
  const model = payload.model || "gemini-2.5-flash";

  // 1. Try server endpoint /api/gemini first (Vercel & Express)
  try {
    const res = await fetch("/api/gemini", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: payload.contents,
        systemInstruction: payload.systemInstruction,
        tools: payload.tools,
        model,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const text = String(data?.output_text ?? data?.text ?? "");
      return {
        text,
        output_text: text,
        steps: Array.isArray(data?.steps) ? data.steps : [],
        functionCalls: Array.isArray(data?.functionCalls) ? data.functionCalls : [],
        source: "server",
      };
    }

    if (res.status !== 404) {
      const errData = await res.json().catch(() => ({}));
      console.warn(
        `[Gemini Hybrid] /api/gemini HTTP ${res.status}:`,
        errData?.error || res.statusText,
      );
    }
  } catch (err) {
    console.warn("[Gemini Hybrid] /api/gemini unreachable, checking client fallback:", err);
  }

  // 2. Fallback to direct @google/genai call when running in AI Studio preview
  const clientKey = getClientGeminiKey();
  if (!clientKey) {
    throw new Error(
      "GEMINI_API_KEY belum tersedia di server maupun preview.",
    );
  }

  try {
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI({ apiKey: clientKey });
    const params: any = {
      model,
      input: payload.contents,
      store: false,
    };
    if (payload.systemInstruction) {
      params.system_instruction = payload.systemInstruction;
    }
    if (Array.isArray(payload.tools) && payload.tools.length > 0) {
      params.tools = payload.tools;
    }

    const interaction: any = await ai.interactions.create(params);
    const text = typeof interaction?.output_text === "string" ? interaction.output_text : "";
    const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
    const functionCalls = steps.filter((s: any) => s?.type === "function_call");
    return {
      text,
      output_text: text,
      steps,
      functionCalls,
      source: "client",
    };
  } catch (err: any) {
    console.warn("[Gemini Hybrid] Client fallback failed:", err?.message || err);
    throw err;
  }
}
