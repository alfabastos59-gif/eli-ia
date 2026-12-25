import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => ({ createServerOnlyFn: (fn: unknown) => fn }));
import { placePlan, placeSources } from "@/lib/eli/places";
import { searchPlan } from "@/lib/eli/search";
import { researchWeb } from "@/lib/eli/web-search";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("geographic research", () => {
  it("extracts spoken city location questions", () => {
    expect(placePlan("THEO, pesquise onde fica Salvador?")).toBe("Salvador");
    expect(searchPlan("THEO, onde fica Salvador?")).toMatchObject({ needed: true, query: "Salvador" });
  });
  it("recognizes coordinate and factual questions without routing greetings to search", () => {
    expect(placePlan("Quais são as coordenadas de Recife?")).toBe("Recife");
    expect(searchPlan("Quem inventou o telefone?").needed).toBe(true);
    expect(searchPlan("THEO, bom dia").needed).toBe(false);
  });
  it("separates the state qualifier and accepts unanchored phrasings", () => {
    // Regression: "Feira de Santana na Bahia" went to geocoding as one dirty
    // name, and "você sabe onde fica..." never matched the anchored regex.
    expect(placePlan("onde fica Feira de Santana na Bahia?")).toBe("Feira de Santana");
    expect(placePlan("você sabe onde fica Feira de Santana?")).toBe("Feira de Santana");
    expect(placePlan("onde fica Feira de Santana, Bahia?")).toBe("Feira de Santana");
    expect(placePlan("onde fica Campinas em São Paulo?")).toBe("Campinas");
    expect(placePlan("onde fica a Bahia?")).toBe("a Bahia");
  });
  it("does not use city geocoding for nearby businesses", () => {
    expect(placePlan("Onde fica a farmácia perto de mim?")).toBeNull();
    expect(placePlan("Qual a distância de Salvador a Recife?")).toBeNull();
  });
  it("rejects invalid coordinates and retains place ambiguity", () => {
    const sources = placeSources({ results: [
      { name: "Salvador", latitude: -12.97, longitude: -38.5, country: "Brasil", admin1: "Bahia" },
      { name: "Salvador", latitude: 13, longitude: -88, country: "El Salvador" },
      { name: "Inválido", latitude: 91, longitude: 0 },
    ] });
    expect(sources).toHaveLength(2);
    expect(sources[0]?.snippet).toContain("Latitude: -12.97; longitude: -38.5");
    expect(sources[1]?.title).toBe("Salvador, El Salvador");
  });
  it("answers location using an attributed geographic source before paid web search", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ results: [{ name: "Salvador", latitude: -12.97, longitude: -38.5, country: "Brasil", admin1: "Bahia" }] }));
    vi.stubGlobal("fetch", fetcher);
    const result = await researchWeb("Onde fica Salvador?", new AbortController().signal);
    expect(result).toMatchObject({ status: "found", sources: [{ provider: "Open-Meteo", title: "Salvador, Bahia, Brasil" }] });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("geocoding-api.open-meteo.com");
  });
  it("falls back to web search when the geographic service fails", async () => {
    vi.stubEnv("EXA_API_KEY", "");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(new Response(JSON.stringify({ result: { content: [{ type: "text", text: "Title: Salvador\nURL: https://example.com/salvador\nText:\nCidade na Bahia." }] } }))));
    const result = await researchWeb("Onde fica Salvador?", new AbortController().signal);
    expect(result.status).toBe("found");
    expect(result.sources[0]?.provider).toBe("Exa");
  });
  it("never starts fallback providers after interruption", async () => {
    const ctrl = new AbortController();
    const fetcher = vi.fn().mockImplementation(() => { ctrl.abort(); return Promise.reject(new DOMException("Aborted", "AbortError")); });
    vi.stubGlobal("fetch", fetcher);
    await expect(researchWeb("Onde fica Salvador?", ctrl.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});