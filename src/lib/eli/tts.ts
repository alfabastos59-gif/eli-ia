export type VoiceItem = { kind: "pcm"; data: ArrayBuffer; provider: string } | { kind: "browser"; text: string; provider: "browser" };

/** Interpret the explicit browser fallback as well as legacy HTTP failures. */
export async function readVoiceResponse(response: Response, text: string): Promise<VoiceItem | null> {
  const provider = response.headers.get("x-voice-provider");
  if (provider === "none") return null;
  if (!response.ok || response.status === 204 || provider === "browser") {
    return { kind: "browser", text, provider: "browser" };
  }
  const data = await response.arrayBuffer();
  if (data.byteLength < 4 || data.byteLength % 2 !== 0 || !response.headers.get("content-type")?.startsWith("audio/pcm")) {
    return { kind: "browser", text, provider: "browser" };
  }
  return { kind: "pcm", data, provider: provider ?? "gemini" };
}