import { GoogleGenAI } from "@google/genai";

function isValidGeminiApiKey(value: unknown): boolean {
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

function getServerGeminiKey(): string {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
  ];
  for (const key of candidates) {
    if (isValidGeminiApiKey(key)) return String(key).trim();
  }
  return "";
}

function normalizeInput(contents: unknown): any {
  if (typeof contents === "string") return contents;
  if (Array.isArray(contents)) return contents;
  if (contents && typeof contents === "object") return [contents];
  return "";
}

export default async function handler(req: any, res: any) {
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const apiKey = getServerGeminiKey();
    if (!apiKey) {
      return res.status(503).json({
        error: "GEMINI_API_KEY belum dikonfigurasi di server.",
      });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { contents, input, systemInstruction, system_instruction, tools, model } = body;
    const finalInput = normalizeInput(contents ?? input);
    const finalSystemInstruction = systemInstruction ?? system_instruction;
    const finalModel =
      typeof model === "string" && model.trim() ? model.trim() : "gemini-2.5-flash";

    if (!finalInput || (Array.isArray(finalInput) && finalInput.length === 0)) {
      return res.status(400).json({ error: "Parameter contents wajib diisi." });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });

    const params: any = {
      model: finalModel,
      input: finalInput,
      store: false,
    };
    if (finalSystemInstruction) {
      params.system_instruction = String(finalSystemInstruction);
    }
    if (Array.isArray(tools) && tools.length > 0) {
      params.tools = tools;
    }

    const interaction: any = await ai.interactions.create(params);
    const outputText = typeof interaction?.output_text === "string" ? interaction.output_text : "";
    const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
    const functionCalls = steps.filter((s: any) => s?.type === "function_call");

    return res.status(200).json({
      text: outputText,
      output_text: outputText,
      steps,
      functionCalls,
      model: finalModel,
    });
  } catch (err: any) {
    console.warn("[/api/gemini Warning]:", err?.message || err);
    const status = Number(err?.status || err?.statusCode || 500);
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: err?.message || "Gagal memanggil Gemini API.",
    });
  }
}
