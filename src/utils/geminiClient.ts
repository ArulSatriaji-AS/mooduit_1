import { authFetch } from "./authFetch";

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
  source: "server";
}

export async function callGeminiHybrid(
  payload: GeminiHybridRequest,
): Promise<GeminiHybridResponse> {
  const model = payload.model || "gemini-2.5-flash";

  const res = await authFetch("/api/gemini", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: payload.contents,
      systemInstruction: payload.systemInstruction,
      tools: payload.tools,
      model,
    }),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(
      data?.error ||
        (res.status === 429
          ? "Terlalu banyak permintaan ke AI. Silakan coba lagi sebentar lagi."
          : res.status === 401
            ? "Sesi autentikasi tidak valid. Silakan login kembali."
            : `Gagal memanggil server AI (HTTP ${res.status}).`),
    );
  }

  const text = String(data?.output_text ?? data?.text ?? "");
  return {
    text,
    output_text: text,
    steps: Array.isArray(data?.steps) ? data.steps : [],
    functionCalls: Array.isArray(data?.functionCalls) ? data.functionCalls : [],
    source: "server",
  };
}
