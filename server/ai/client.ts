import { ApiError, GoogleGenAI } from "@google/genai";
import { fail, HttpError } from "@/server/errors";

function providerError(error: unknown, apiKey: string): never {
  if (error instanceof ApiError) {
    let message = error.message;
    try {
      const parsed = JSON.parse(message) as { error?: { message?: unknown; status?: unknown } };
      if (typeof parsed.error?.message === "string") {
        message = parsed.error.message;
        if (typeof parsed.error.status === "string") message = `${parsed.error.status}: ${message}`;
      }
    } catch {
      // Some provider errors are plain text.
    }
    message = message.replaceAll(apiKey, "[redacted]").replace(/([?&]key=)[^&\s]+/gi, "$1[redacted]").slice(0, 1200);
    return fail(502, `Gemini API error (${error.status}): ${message}`);
  }
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return fail(504, "Gemini request timed out after 90 seconds. Please try again.");
  }
  return fail(502, "Could not connect to Gemini. Check the server's network connection and try again.");
}

/** Model used for report planning and report narrative generation. */
export const REPORT_MODEL = "gemini-3.1-flash-lite";

export async function generate(prompt: string, image?: string, schema?: object, systemInstruction?: string, model?: string): Promise<unknown> {
  if (!process.env.GEMINI_API_KEY) return fail(503, "Configure GEMINI_API_KEY to use AI generation.");
  const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] = [{ text: prompt }];
  if (image) {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image);
    if (!match || image.length > 7000000) return fail(400, "Upload a PNG, JPEG or WebP image under 5 MB.");
    parts.push({ inlineData: { mimeType: match[1], data: match[2] } });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  const client = new GoogleGenAI({ apiKey });
  let text: string | undefined;
  try {
    const result = await client.models.generateContent({
      model: model || process.env.GEMINI_MODEL || "gemini-3.8-flash",
      contents: [{ role: "user", parts }],
      config: { responseMimeType: "application/json", abortSignal: AbortSignal.timeout(90000), ...(systemInstruction ? { systemInstruction } : {}),
        ...(schema ? { responseJsonSchema: schema } : {}) },
    });
    text = result.text;
    if (!text) {
      const reason = result.promptFeedback?.blockReason || result.candidates?.[0]?.finishReason;
      return fail(502, `Gemini returned no text${reason ? ` (${reason})` : ""}.`);
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    return providerError(error, apiKey);
  }
  try { return JSON.parse(text); }
  catch { return fail(502, "Gemini returned invalid JSON. Please try again."); }
}
