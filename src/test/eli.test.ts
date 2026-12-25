import { describe, expect, it } from "vitest";
import { SentenceSplitter } from "@/lib/eli/sentences";
import { evaluate } from "@/lib/eli/calc";
import { parseIntent } from "@/lib/eli/commands";
import { SYSTEM } from "@/lib/eli/persona";
import { shouldBargeIn } from "@/lib/eli/speech";
import { weatherAnswer } from "@/lib/eli/weather";

describe("sentence streaming", () => {
  it("emits a sentence as soon as its terminal punctuation and following space arrive", () => {
    const s = new SentenceSplitter();
    expect(s.push("Olá, eu sou o Eli")).toEqual([]);
    expect(s.push(". Como posso")).toEqual(["Olá, eu sou o Eli."]);
    expect(s.push(" ajudar?")).toEqual([]);
    expect(s.flush()).toEqual(["Como posso ajudar?"]);
  });
  it("splits on ! and ?", () => {
    const s = new SentenceSplitter();
    expect(s.push("Claro que sim! Você quer mais? Ok ")).toEqual(["Claro que sim!", "Você quer mais?"]);
  });
});

describe("commands", () => {
  it("calculates spoken math", () => {
    expect(evaluate("18*7")).toBe(126);
    const i = parseIntent("quanto é 18 vezes 7");
    expect(i).toMatchObject({ kind: "calc", result: "126" });
  });
  it("routes weather with city", () => {
    expect(parseIntent("Qual o clima em Feira de Santana?")).toEqual({ kind: "weather", city: "Feira de Santana", tomorrow: false });
  });
  it("recognizes tomorrow with or without the accent", () => {
    expect(parseIntent("qual o clima em Salvador amanhã")).toEqual({ kind: "weather", city: "Salvador", tomorrow: true });
    expect(parseIntent("qual o clima em Salvador amanha")).toEqual({ kind: "weather", city: "Salvador", tomorrow: true });
    expect(parseIntent("previsão do tempo amanhã")).toEqual({ kind: "weather", city: null, tomorrow: true });
    expect(parseIntent("clima amanhã em Salvador?")).toEqual({ kind: "weather", city: "Salvador", tomorrow: true });
    expect(parseIntent("qual o clima em Salvador hoje")).toEqual({ kind: "weather", city: "Salvador", tomorrow: false });
  });
  it("does not treat a region as a weather city", () => {
    // Regression: "clima no sul do Brasil" dead-ended in "Não encontrei a
    // cidade sul do Brasil." Regions must fall through to research/AI.
    for (const q of [
      "qual o clima no sul do Brasil?",
      "como está o clima no sul do Brasil hoje?",
      "previsão do tempo para o sul do Brasil",
      "clima na região nordeste",
      "temperatura no centro-oeste do Brasil",
    ]) expect(parseIntent(q), q).toBeNull();
    // A real city still answers locally, article cleaned.
    expect(parseIntent("clima em Salvador amanhã")).toEqual({ kind: "weather", city: "Salvador", tomorrow: true });
    expect(parseIntent("previsão do tempo para o Rio de Janeiro")).toEqual({ kind: "weather", city: "Rio de Janeiro", tomorrow: false });
  });
  it("falls through to research when weather geocoding fails", async () => {
    const notFound = { geocode: async () => null };
    await expect(weatherAnswer("Cidade Inexistente", false, notFound)).resolves.toBeNull();
    const offline = { geocode: async () => { throw new Error("offline"); } };
    await expect(weatherAnswer("Salvador", false, offline)).resolves.toBeNull();
    const ok = {
      geocode: async () => ({ name: "Salvador", lat: -12.97, lon: -38.5 }),
      weatherReport: async () => "Agora em Salvador faz 28 graus.",
    };
    await expect(weatherAnswer("Salvador", false, ok)).resolves.toContain("28 graus");
    // No city and no device location still asks, instead of searching blind.
    await expect(weatherAnswer(null, false, { currentPlace: async () => null })).resolves.toContain("Diga a cidade");
  });
  it("adds notes", () => {
    expect(parseIntent("anote comprar pão")).toEqual({ kind: "note.add", text: "comprar pão" });
  });
});

describe("identity", () => {
  it("identifies THEO and its creator without reusing the ELIO meaning", () => {
    expect(SYSTEM).toContain("Eliel Bastos");
    expect(SYSTEM).toContain("Você é THEO,");
    expect(SYSTEM).toContain("criado por Eliel Bastos em 2026");
    expect(SYSTEM).toContain("não invente uma sigla ou significado");
    expect(SYSTEM).not.toContain("Elo de Linguagem");
  });
  it("explains that THEO honors the creator's nephew", () => {
    expect(SYSTEM).toContain("em homenagem a Theo, sobrinho do seu criador, Eliel Bastos");
  });
});

describe("speech interruption", () => {
  it("interrupts only audible playback, never processing or execution", () => {
    expect(shouldBargeIn("speaking")).toBe(true);
    expect(shouldBargeIn("processing")).toBe(false);
    expect(shouldBargeIn("executing")).toBe(false);
    expect(shouldBargeIn(null)).toBe(false);
  });
});
