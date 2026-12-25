import { beforeEach, describe, expect, it } from "vitest";
import { API_LIMITS, guardApi, isSameOrigin, resetApiGuardForTests } from "@/lib/eli/api-guard";

const req = (headers: Record<string, string> = {}) =>
  new Request("https://eli-ia.lovable.app/api/chat", { method: "POST", headers });

beforeEach(() => resetApiGuardForTests());

describe("api guard", () => {
  it("allows requests up to the per-minute limit, then denies with 429", async () => {
    const now = 1_000_000;
    for (let i = 0; i < API_LIMITS.chat; i++) {
      expect(guardApi(req({ "x-real-ip": "203.0.113.7" }), "chat", now)).toBeNull();
    }
    const denied = guardApi(req({ "x-real-ip": "203.0.113.7" }), "chat", now);
    expect(denied?.status).toBe(429);
    expect(denied?.headers.get("retry-after")).toBeTruthy();
    await expect(denied?.json()).resolves.toMatchObject({
      error: expect.stringContaining("Muitas requisições"),
    });
  });

  it("limits each address and route separately", () => {
    const now = 2_000_000;
    for (let i = 0; i < API_LIMITS.chat; i++)
      guardApi(req({ "x-real-ip": "203.0.113.7" }), "chat", now);
    expect(guardApi(req({ "x-real-ip": "203.0.113.8" }), "chat", now)).toBeNull();
    expect(guardApi(req({ "x-real-ip": "203.0.113.7" }), "tts", now)).toBeNull();
  });

  it("opens a fresh window after a minute", () => {
    const now = 3_000_000;
    for (let i = 0; i < API_LIMITS.stt; i++)
      guardApi(req({ "x-real-ip": "203.0.113.7" }), "stt", now);
    expect(guardApi(req({ "x-real-ip": "203.0.113.7" }), "stt", now)?.status).toBe(429);
    expect(guardApi(req({ "x-real-ip": "203.0.113.7" }), "stt", now + 60_001)).toBeNull();
  });

  it("rejects cross-origin browser posts but allows same-origin and no-origin", () => {
    expect(isSameOrigin(req({ origin: "https://evil.example" }))).toBe(false);
    expect(guardApi(req({ origin: "https://evil.example" }), "chat")?.status).toBe(403);
    expect(isSameOrigin(req({ origin: "https://eli-ia.lovable.app" }))).toBe(true);
    expect(isSameOrigin(req())).toBe(true);
    expect(isSameOrigin(req({ origin: "not a url" }))).toBe(false);
  });
});
