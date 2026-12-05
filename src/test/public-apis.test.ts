import { describe, expect, it, vi } from "vitest";
import { publicApiPlan, selectPublicApis, type PublicApi } from "@/lib/eli/public-apis";
import { parseIntent } from "@/lib/eli/commands";
vi.mock("@tanstack/react-start", () => ({ createServerOnlyFn: (fn: unknown) => fn }));
import { researchPublicApis } from "@/lib/eli/public-apis-research";

const entries: PublicApi[] = [
  { name: "Weather free", description: "Weather forecasts", url: "https://example.com/free", category: "Weather", auth: "No", https: true, cors: "Yes" },
  { name: "Weather keyed", description: "Weather forecasts", url: "https://example.com/key", category: "Weather", auth: "apiKey", https: true, cors: "Unknown" },
  { name: "Insecure", description: "Weather forecasts", url: "http://example.com/unsafe", category: "Weather", auth: "No", https: false, cors: "Yes" },
  { name: "Books", description: "Book search", url: "https://example.com/books", category: "Books", auth: "No", https: true, cors: "Yes" },
];

describe("Public APIs catalog integration", () => {
  it("does not mistake API discovery for a weather report", () => {
    expect(parseIntent("Recomende APIs de clima sem chave")).toBeNull();
    expect(parseIntent("Clima em Salvador")).toMatchObject({ kind: "weather", city: "Salvador" });
  });
  it("routes Portuguese API requests to the catalog, not ordinary weather or wiki requests", () => {
    expect(publicApiPlan("Busque APIs de clima sem chave")).toMatchObject({ needed: true, categories: ["Weather"], noAuth: true });
    expect(publicApiPlan("Qual o clima em Salvador?").needed).toBe(false);
    expect(publicApiPlan("Gere a wiki de https://github.com/public-apis/public-apis").needed).toBe(false);
  });
  it("honors the no-key requirement", () => {
    expect(selectPublicApis(entries, "APIs de clima sem chave").map((entry) => entry.name)).toEqual(["Weather free"]);
  });
  it("never recommends an insecure URL", () => {
    expect(selectPublicApis(entries, "APIs de clima").map((entry) => entry.name)).toEqual(["Weather free", "Weather keyed"]);
  });
  it("returns no matches rather than unrelated recommendations", () => {
    expect(selectPublicApis(entries, "Busque uma API xylophoneunknown")).toEqual([]);
  });
  it("bounds recommendations to five", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...entries[0], name: `Weather ${i}`, url: `https://example.com/${i}`, description: "Forecast", category: "Weather", auth: "No", https: true, cors: "Yes" }));
    expect(selectPublicApis(many, "APIs de clima")).toHaveLength(5);
  });
  it("uses the real bundled catalog and retains documentation sources", () => {
    const result = researchPublicApis("Recomende APIs de clima sem chave");
    expect(result.research.status).toBe("found");
    expect(result.research.sources).toHaveLength(6);
    expect(result.research.sources.slice(0, 5).every((source) => source.snippet.includes("sem chave segundo o catálogo"))).toBe(true);
    expect(result.research.sources.at(-1)?.url).toBe("https://github.com/public-apis/public-apis");
  });
});