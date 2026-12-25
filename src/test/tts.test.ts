import { afterEach, describe, expect, it, vi } from "vitest";
import { readVoiceResponse } from "@/lib/eli/tts";
import { Route } from "@/routes/api/tts";

vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (config: unknown) => config }));
const post = (Route as unknown as { server: { handlers: { POST: (arg: { request: Request }) => Promise<Response> } } }).server.handlers.POST;
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("recoverable voice failures", () => {
  it("returns an explicit browser fallback when no remote provider is available", async () => {
    for (const key of ["FISH_API_KEY", "FISH_REFERENCE_ID", "GEMINI_API_KEY", "LOVABLE_API_KEY"]) vi.stubEnv(key, "");
    const response = await post({ request: new Request("http://localhost/api/tts", { method: "POST", body: JSON.stringify({ text: "Olá, sou o THEO.", provider: "auto" }) }) });
    expect(response.status).toBe(204);
    expect(response.headers.get("x-voice-provider")).toBe("browser");
    expect(await readVoiceResponse(response, "Olá, sou o THEO.")).toEqual({ kind: "browser", text: "Olá, sou o THEO.", provider: "browser" });
  });
  it("recovers when the remote voice service refuses the request", async () => {
    for (const key of ["FISH_API_KEY", "GEMINI_API_KEY"]) vi.stubEnv(key, "");
    vi.stubEnv("LOVABLE_API_KEY", "test-only");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("unavailable", { status: 503 })));
    const response = await post({ request: new Request("http://localhost/api/tts", { method: "POST", body: JSON.stringify({ text: "Resposta de teste." }) }) });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(response.headers.get("x-voice-provider")).toBe("browser");
  });
  it("rejects malformed text without throwing", async () => {
    const response = await post({ request: new Request("http://localhost/api/tts", { method: "POST", body: JSON.stringify({ text: 12 }) }) });
    expect(response.status).toBe(400);
  });
  it("keeps valid PCM audio", async () => {
    const response = new Response(new Uint8Array([0, 1, 0, 2]), { headers: { "content-type": "audio/pcm", "x-voice-provider": "fish" } });
    expect(await readVoiceResponse(response, "Olá.")).toMatchObject({ kind: "pcm", provider: "fish" });
  });
  it("uses browser speech for empty audio or a legacy 503", async () => {
    for (const response of [new Response(null, { headers: { "content-type": "audio/pcm" } }), new Response(null, { status: 503 })]) {
      expect(await readVoiceResponse(response, "Olá.")).toMatchObject({ kind: "browser", text: "Olá." });
    }
  });
  it("does not speak punctuation-only segments", async () => {
    const response = await post({ request: new Request("http://localhost/api/tts", { method: "POST", body: JSON.stringify({ text: "..." }) }) });
    expect(await readVoiceResponse(response, "...")).toBeNull();
  });
});