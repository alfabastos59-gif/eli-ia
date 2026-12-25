import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchPlan } from "@/lib/eli/search";

vi.mock("@tanstack/react-start", () => ({ createServerOnlyFn: (fn: unknown) => fn }));
import { parseExa, researchWeb } from "@/lib/eli/web-search";
import { awesomeSource, currencyCode, frankfurterSource } from "@/lib/eli/currency";

beforeEach(() => vi.stubEnv("EXA_API_KEY", ""));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const sse = (text: string) => new Response(`event: message\ndata: ${JSON.stringify({ result: { content: [{ type: "text", text }] } })}\n`);

describe("web research via Agent-Reach (Exa)", () => {
  it("searches the dollar question instead of relying on model memory", () => {
    expect(searchPlan("Qual a cotação do dólar?")).toMatchObject({ needed: true, current: true, wikipedia: false });
  });
  it("supports explicit searches without sending the command as the query", () => {
    expect(searchPlan("Pesquise na web sobre energia solar")).toMatchObject({ needed: true, query: "energia solar" });
  });
  it("adds Wikipedia only for suitable encyclopedic questions", () => {
    expect(searchPlan("Quem foi Albert Einstein?")).toMatchObject({ needed: true, wikipedia: true, query: "Albert Einstein" });
    expect(searchPlan("Últimas notícias sobre IA").wikipedia).toBe(false);
  });
  it("does not search for conversational greetings", () => {
    expect(searchPlan("Olá, obrigado pela ajuda").needed).toBe(false);
  });
  it("searches dated event questions instead of refusing real-time news", () => {
    // Regression: Eliel's screenshot — this used to return needed:false and the
    // model answered from memory in ~1.1s, refusing to confirm the news.
    const plan = searchPlan("Como foi o voo da Starship em 23 de dezembro de 2026?");
    expect(plan).toMatchObject({ needed: true, current: true, wikipedia: false });
    expect(plan.query).toContain("2026-12-23");
  });
  it("searches dates spoken in full and relative/event phrasings", () => {
    for (const q of [
      "O que aconteceu com a Starship no dia vinte e três de dezembro?",
      "O que aconteceu anteontem na cidade?",
      "Como foi o jogo da semana passada?",
      "Quando foi o lançamento do foguete?",
      "Quem venceu a eleição de outubro?",
      "Qual foi o resultado da votação de 23/12/2026?",
      "O que houve nessa semana no congresso?",
    ]) {
      expect(searchPlan(q), q).toMatchObject({ needed: true, current: true, wikipedia: false });
    }
    expect(searchPlan("O que aconteceu com a Starship no dia vinte e três de dezembro?").query).toContain("23/12");
  });
  it("searches everyday voice phrasings that used to slip through", () => {
    for (const q of [
      "O que tá acontecendo no mundo?",
      "Qual o preço da gasolina em Salvador?",
      "Teve algum acidente na BR-324?",
      "Qual filme estreia essa semana?",
      "Qual o próximo feriado?",
      "Quando começa o ano letivo?",
      "Quantos habitantes tem Salvador?",
    ]) {
      expect(searchPlan(q), q).toMatchObject({ needed: true, current: true, wikipedia: false });
    }
    // Local commands and conversation still answer directly, no search cost.
    expect(searchPlan("Que horas são?").needed).toBe(false);
    expect(searchPlan("Quanto é 15% de 200?").needed).toBe(false);
  });
  it("searches regional weather instead of refusing real-time data", () => {
    // Regression: regional weather escaped both the local command (region is
    // not a city) and the search trigger, landing on the bare model.
    for (const q of [
      "qual o clima no sul do Brasil?",
      "vai chover no sul do Brasil?",
      "como está o clima no nordeste hoje?",
      "vai fazer frio em Curitiba?",
      "qual a temperatura em Salvador?",
    ]) {
      expect(searchPlan(q), q).toMatchObject({ needed: true, current: true, wikipedia: false });
    }
  });
  it("searches spoken place questions about Feira de Santana", () => {
    // Regression: these phrasings never triggered research and the model
    // claimed not to know where the city is.
    for (const q of [
      "me fala sobre Feira de Santana na Bahia",
      "o que você sabe sobre Feira de Santana?",
      "Feira de Santana fica onde?",
      "onde fica Feira de Santana na Bahia?",
      "você sabe onde fica Feira de Santana?",
    ]) {
      expect(searchPlan(q), q).toMatchObject({ needed: true, wikipedia: true });
    }
    expect(searchPlan("onde fica Feira de Santana na Bahia?").query).toBe("Feira de Santana na Bahia");
    expect(searchPlan("me fala sobre Feira de Santana na Bahia").query).toBe("Feira de Santana na Bahia");
    expect(searchPlan("Feira de Santana fica onde?").query).toBe("Feira de Santana");
    // Conversation and local commands still skip the search cost.
    expect(searchPlan("Que horas são?").needed).toBe(false);
    expect(searchPlan("Olá, obrigado pela ajuda").needed).toBe(false);
  });
  it("searches cinema schedules and other mutable-state questions", () => {
    // Regression: Eliel's screenshot — "sabe me informar qual o filme da
    // Marvel tá no cinema" was refused in ~1.9s without any research.
    const plan = searchPlan("sabe me informar qual o filme da Marvel tá no cinema");
    expect(plan).toMatchObject({ needed: true, current: true, wikipedia: false });
    expect(plan.query).toContain("Marvel");
    expect(plan.query).toContain("cinema");
    expect(plan.query.toLowerCase()).not.toContain("sabe me informar");
    for (const q of [
      "qual filme tá em cartaz?",
      "programação do cinema hoje",
      "que horas é a sessão do filme?",
      "vai ter show esse fim de semana?",
      "o shopping tá aberto agora?",
      "quem tá ganhando o jogo?",
      "o que tá passando na TV?",
      "tá rolando algum evento na cidade?",
      "quanto tá a gasolina?",
      "qual o horário de funcionamento da biblioteca?",
      "tem ingresso pro teatro?",
    ]) {
      expect(searchPlan(q), q).toMatchObject({ needed: true, current: true, wikipedia: false });
    }
    // Personal conversation and local commands still skip the search cost,
    // and common speech with schedule words is not a schedule question.
    for (const q of [
      "como você tá?",
      "THEO, tudo bem?",
      "que horas são?",
      "Olá, obrigado pela ajuda",
      "quanto é 15% de 200?",
      "isso foi show de bola",
      "preciso fazer um cartaz pra escola",
      "quero aprender programação",
    ]) {
      expect(searchPlan(q).needed, q).toBe(false);
    }
  });
  it("prefers Eliel's Feira de Santana cinema page on cinema questions", async () => {
    // Eliel passed the official schedule page for the THEO to know/use:
    // Orient Cinemas Boulevard Shopping on ingresso.com.
    const plan = searchPlan("sabe me informar qual o filme da Marvel tá no cinema");
    expect(plan).toMatchObject({ needed: true, current: true, wikipedia: false, cinema: true });
    expect(plan.query).toContain("Marvel");
    expect(plan.query).toContain("Orient Cinemas Boulevard Shopping Feira de Santana ingresso.com");
    expect(plan.preferredCinema?.url).toBe("https://www.ingresso.com/cinema/orient-cinemas-boulevard-shopping?city=feira-de-santana");
    expect(plan.preferredCinema?.note).toContain("não invente");
    // Naming Feira keeps the preference; naming another city opts out.
    expect(searchPlan("qual filme tá em cartaz em Feira de Santana?").preferredCinema).not.toBeNull();
    const salvador = searchPlan("qual filme tá em cartaz em Salvador?");
    expect(salvador).toMatchObject({ needed: true, cinema: true, preferredCinema: null });
    expect(salvador.query).not.toContain("ingresso.com");
    expect(salvador.query).not.toContain("Boulevard");
    // Non-cinema questions never carry the note (prompt stays lean).
    for (const q of ["qual o preço da gasolina?", "tem ingresso pro teatro?", "qual o horário de funcionamento da biblioteca?", "como você tá?"]) {
      expect(searchPlan(q).preferredCinema, q).toBeNull();
    }
    // The research result surfaces the official page as a source and the
    // notice instructs preferring/pointing to it instead of only refusing.
    const fetcher = vi.fn().mockResolvedValue(sse("Title: Programação\nURL: https://example.com/cinema\nHighlights:\nFilme da Marvel em cartaz."));
    vi.stubGlobal("fetch", fetcher);
    const result = await researchWeb("sabe me informar qual o filme da Marvel tá no cinema", new AbortController().signal);
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as { params: { arguments: { query: string } } };
    expect(body.params.arguments.query).toContain("ingresso.com");
    expect(result.sources[0]).toMatchObject({
      provider: "ingresso.com",
      url: "https://www.ingresso.com/cinema/orient-cinemas-boulevard-shopping?city=feira-de-santana",
    });
    expect(result.notice).toContain("orient-cinemas-boulevard-shopping");
  });
  it("parses Exa blocks and drops unsafe links", () => {
    const out = parseExa("Title: Cotação\nURL: https://example.com/dolar\nPublished: N/A\nHighlights:\nDólar 5,88\n\nTitle: Bad\nURL: javascript:alert(1)\n");
    expect(out).toEqual([{ title: "Cotação", url: "https://example.com/dolar", snippet: "Dólar 5,88", provider: "Exa" }]);
  });
  it("keeps the Exa publication date on parsed sources", () => {
    const out = parseExa("Title: Voo da Starship\nURL: https://example.com/starship\nPublished: 2026-12-23T18:30:00.000Z\nHighlights:\nLançamento realizado.");
    expect(out).toEqual([{ title: "Voo da Starship", url: "https://example.com/starship", snippet: "Lançamento realizado.", publishedDate: "2026-12-23", provider: "Exa" }]);
  });
  it("sends the enriched dated query and returns dated sources with an encouraging notice", async () => {
    const fetcher = vi.fn().mockResolvedValue(sse("Title: Voo da Starship\nURL: https://example.com/starship\nPublished: 2026-12-23\nHighlights:\nA Starship voou em 23 de dezembro de 2026."));
    vi.stubGlobal("fetch", fetcher);
    const result = await researchWeb("Como foi o voo da Starship em 23 de dezembro de 2026?", new AbortController().signal);
    expect(result.status).toBe("found");
    expect(result.sources[0]?.publishedDate).toBe("2026-12-23");
    expect(result.notice).toContain("publishedDate");
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as { params: { arguments: { query: string } } };
    expect(body.params.arguments.query).toContain("2026-12-23");
  });
  it("reports blocked on rate limit without breaking the chat", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("x", { status: 429 }));
    vi.stubGlobal("fetch", fetcher);
    const result = await researchWeb("Últimas notícias sobre IA", new AbortController().signal);
    expect(result.status).toBe("blocked");
    expect(result.sources).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("https://mcp.exa.ai/mcp");
  });
  it("uses DuckDuckGo when Exa is rate limited", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("x", { status: 429 })).mockResolvedValueOnce(new Response('<div class="result"><a class="result__a" href="/l/?uddg=https%3A%2F%2Fexample.com%2Fia">IA hoje</a><div class="result__snippet">Novidade</div></div>')));
    const result = await researchWeb("Últimas notícias sobre IA", new AbortController().signal);
    expect(result).toMatchObject({ status: "found", sources: [{ provider: "DuckDuckGo", url: "https://example.com/ia" }] });
  });
  it("detects supported currency quotes only", () => {
    expect(currencyCode("Qual a cotação do dólar?")).toBe("USD");
    expect(currencyCode("Notícias sobre o dólar")).toBeNull();
  });
  it("keeps the source date and rejects invalid quotes", () => {
    expect(awesomeSource({ USDBRL: { code: "USD", codein: "BRL", bid: "5.4", ask: "5.5", timestamp: "1700000000" } }, "USD")?.snippet).toContain("2023-11-14");
    expect(awesomeSource({ USDBRL: { code: "USD", codein: "BRL", bid: "-1", ask: "5", timestamp: "1700000000" } }, "USD")).toBeNull();
  });
  it("labels the daily fallback as not real-time", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("{}", { status: 429 })).mockResolvedValueOnce(Response.json({ base: "USD", date: "2026-11-27", rates: { BRL: 5.4984 } })));
    const result = await researchWeb("Qual a cotação do dólar?", new AbortController().signal);
    expect(result.sources[0]?.provider).toBe("Frankfurter");
    expect(result.notice).toContain("não é uma cotação em tempo real");
    expect(frankfurterSource({ base: "USD", date: "bad", rates: { BRL: 5 } }, "USD")).toBeNull();
  });
  it("reports connection errors and keeps going", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const result = await researchWeb("O que é fotossíntese?", new AbortController().signal);
    expect(result.status).toBe("error");
    expect(result.notice).toContain("A conversa continua");
  });
  it("reports found results", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(sse("Title: Energia solar\nURL: https://example.com/solar\nText:\nRenovável.")));
    const result = await researchWeb("Pesquise energia solar", new AbortController().signal);
    expect(result.status).toBe("found");
    expect(result.sources[0]?.url).toBe("https://example.com/solar");
  });
  it("uses the official Exa API with EXA_API_KEY", async () => {
    vi.stubEnv("EXA_API_KEY", "test-key");
    const fetcher = vi.fn().mockResolvedValue(Response.json({ results: [{ title: "IA hoje", url: "https://example.com/ia", highlights: ["Novidade em IA"] }] }));
    vi.stubGlobal("fetch", fetcher);
    const result = await researchWeb("pesquise notícias de IA hoje", new AbortController().signal);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("https://api.exa.ai/search");
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ type: "lite", contents: { highlights: true } });
    expect(result.sources[0]).toMatchObject({ provider: "Exa", url: "https://example.com/ia", snippet: "Novidade em IA" });
    vi.unstubAllEnvs();
  });
});
