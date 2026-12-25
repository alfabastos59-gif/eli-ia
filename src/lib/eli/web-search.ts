import { createServerOnlyFn } from "@tanstack/react-start";
import { parseHTML } from "linkedom";
import { searchPlan, type WebResearch, type WebSource, type WebStatus } from "./search";
import { currencyCode, currencySources } from "./currency";
import { placePlan, researchPlaces } from "./places";

function plain(html: string) {
  return (parseHTML(`<html><body>${html}</body></html>`).document.body.textContent ?? "").replace(/\s+/g, " ").trim();
}

// Same free hosted endpoint and response format used by the Agent-Reach "web" channel.
const EXA_MCP = "https://mcp.exa.ai/mcp";
const LIMIT_RE = /\b429\b|rate[ _-]?limit|too many requests|\bquota\b|credits?/i;

// Keep the source publication date (ISO day) so the model can judge recency
// instead of refusing dated questions for lack of dated evidence.
function publishedDate(value: string | null | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw || raw === "N/A") return undefined;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString().slice(0, 10);
}

export function parseExa(text: string): WebSource[] {
  const sources: WebSource[] = [];
  for (const raw of ("\n" + text.trim()).split(/\n(?=Title: )/)) {
    const block = raw.trim();
    if (!block.startsWith("Title:")) continue;
    const fields: Record<string, string> = {};
    const lines = block.split("\n");
    let i = 0;
    for (; i < lines.length; i++) {
      const m = /^(Title|URL|Published|Author):\s*(.*)$/.exec(lines[i] ?? "");
      if (!m) break;
      fields[(m[1] ?? "").toLowerCase()] = (m[2] ?? "").trim();
    }
    try {
      const url = new URL(fields["url"] ?? "");
      if (url.protocol !== "https:" && url.protocol !== "http:") continue;
      if (sources.some((s) => s.url === url.href)) continue;
      const title = fields["title"] && fields["title"] !== "N/A" ? fields["title"] : url.hostname;
      const snippet = lines.slice(i).filter((l) => !/^(Highlights|Text):$/.test(l.trim())).join(" ").replace(/\s+/g, " ").trim();
      const date = publishedDate(fields["published"]);
      sources.push({ title: title.slice(0, 180), url: url.href, snippet: snippet.slice(0, 700), ...(date ? { publishedDate: date } : {}), provider: "Exa" });
      if (sources.length === 5) break;
    } catch { /* discard unsafe or malformed links */ }
  }
  return sources;
}

const EXA_API = "https://api.exa.ai/search";
const EXA_OBJECTIVE = "Responder por voz, em português, à pergunta do usuário com fatos atuais e verificáveis; priorize páginas que tragam o dado pedido (valores, datas, nomes) e descarte páginas genéricas ou desatualizadas.";

// Official Exa REST search with the user's key (recommended request per build-with-exa; `lite` suits voice latency).
async function exaApiSearch(query: string, key: string, signal: AbortSignal): Promise<WebSource[]> {
  const response = await fetch(EXA_API, {
    method: "POST",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    headers: { "Content-Type": "application/json", "x-api-key": key },
    body: JSON.stringify({ query, objective: EXA_OBJECTIVE, type: "lite", numResults: 5, contents: { highlights: true } }),
  });
  if (response.status === 402 || response.status === 429) throw new Error("blocked");
  if (!response.ok) { console.error("exa api", response.status, (await response.text().catch(() => "")).slice(0, 300)); throw new Error("unavailable"); }
  const data = await response.json() as { results?: { title?: string | null; url?: string; publishedDate?: string | null; highlights?: string[]; text?: string }[] };
  const sources: WebSource[] = [];
  for (const r of data.results ?? []) {
    try {
      const url = new URL(r.url ?? "");
      if (!["http:", "https:"].includes(url.protocol) || sources.some((s) => s.url === url.href)) continue;
      const snippet = (r.highlights?.join(" ") ?? r.text ?? "").replace(/\s+/g, " ").trim();
      const date = publishedDate(r.publishedDate);
      sources.push({ title: (r.title || url.hostname).slice(0, 180), url: url.href, snippet: snippet.slice(0, 700), ...(date ? { publishedDate: date } : {}), provider: "Exa" });
      if (sources.length === 5) break;
    } catch { /* discard malformed links */ }
  }
  return sources;
}

async function exaSearch(query: string, signal: AbortSignal): Promise<WebSource[]> {
  const key = process.env["EXA_API_KEY"]?.trim();
  if (key) {
    try { return await exaApiSearch(query, key, signal); }
    catch (e) { if (signal.aborted) throw e; /* fall back to the shared MCP endpoint */ }
  }
  return exaMcpSearch(query, signal);
}

async function exaMcpSearch(query: string, signal: AbortSignal): Promise<WebSource[]> {
  const response = await fetch(EXA_MCP, {
    method: "POST",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "User-Agent": "agent-reach/eli" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "web_search_exa", arguments: { query, numResults: 5 } } }),
  });
  if (response.status === 403 || response.status === 429) throw new Error("blocked");
  if (!response.ok) throw new Error("unavailable");
  const raw = (await response.text()).slice(0, 2_000_000);
  const payloads = raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
  const msg = JSON.parse(payloads.at(-1) ?? raw) as { error?: { message?: string }; result?: { isError?: boolean; content?: { type?: string; text?: string }[] } };
  const text = (msg.result?.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
  if (msg.error || msg.result?.isError) throw new Error(LIMIT_RE.test(msg.error?.message ?? text) ? "blocked" : "unavailable");
  return parseExa(text);
}

async function wikipedia(query: string, signal: AbortSignal): Promise<WebSource[]> {
  const url = new URL("https://pt.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({ action: "query", list: "search", srsearch: query, srlimit: "2", format: "json", utf8: "1" }).toString();
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) });
  if (!response.ok) throw new Error("wikipedia-unavailable");
  const data = await response.json() as { query?: { search?: { title?: string; snippet?: string }[] } };
  return (data.query?.search ?? []).flatMap((item) => typeof item.title === "string" && typeof item.snippet === "string" ? [{ title: item.title.slice(0, 180), snippet: plain(item.snippet).slice(0, 700), url: `https://pt.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`, provider: "Wikipedia" as const }] : []);
}

export function parseDuckDuckGo(html: string): WebSource[] {
  const document = parseHTML(html).document;
  const sources: WebSource[] = [];
  for (const result of document.querySelectorAll(".result")) {
    const anchor = result.querySelector(".result__a");
    const href = anchor?.getAttribute("href");
    if (!href) continue;
    try {
      let url = new URL(href, "https://duckduckgo.com");
      const target = url.searchParams.get("uddg");
      if (target && (url.hostname === "duckduckgo.com" || url.hostname.endsWith(".duckduckgo.com"))) url = new URL(target);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || sources.some((s) => s.url === url.href)) continue;
      const title = anchor?.textContent?.trim();
      if (!title) continue;
      sources.push({ title: title.slice(0, 180), url: url.href, snippet: (result.querySelector(".result__snippet")?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 700), provider: "DuckDuckGo" });
      if (sources.length === 5) break;
    } catch { /* discard unsafe or malformed links */ }
  }
  return sources;
}

async function duckDuckGo(query: string, signal: AbortSignal) {
  const url = new URL("https://html.duckduckgo.com/html/");
  url.searchParams.set("q", query);
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) });
  const html = (await response.text()).slice(0, 1_000_000);
  if ([403, 429].includes(response.status) || /anomaly\.js|challenge-form|confirm this search was made by a human/i.test(html)) throw new Error("blocked");
  if (!response.ok) throw new Error("unavailable");
  return parseDuckDuckGo(html);
}

// Fetch only fixed providers; never follow arbitrary source URLs or relay bot checks.
export const researchWeb = createServerOnlyFn(async (text: string, signal: AbortSignal): Promise<WebResearch> => {
  const plan = searchPlan(text);
  const place = placePlan(text);
  if (place) {
    try {
      const sources = await researchPlaces(place, signal);
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      if (sources.length) return { sources, status: "found", checkedAt: new Date().toISOString(), notice: "Localização consultada no Open-Meteo (GeoNames). Lugares com nomes iguais aparecem como alternativas; não confunda coordenadas com trajetos, distâncias rodoviárias ou dados em tempo real." };
    } catch (error) { if (signal.aborted) throw error; /* Keep the existing web providers as fallback. */ }
  }
  const code = currencyCode(text);
  if (code) {
    const sources = await currencySources(code, signal);
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    if (sources.length) return { sources, status: "found", checkedAt: new Date().toISOString(), notice: sources[0]?.provider === "Frankfurter" ? "A fonte principal de câmbio está indisponível. Usando referência diária do Banco Central Europeu; confira a data, pois não é uma cotação em tempo real." : "Última cotação disponível na AwesomeAPI. A atualização da fonte, não a hora da consulta, indica a idade do valor. Não representa necessariamente a taxa do seu banco." };
  }
  const [exa, wiki] = await Promise.allSettled([exaSearch(plan.query, signal), plan.wikipedia ? wikipedia(plan.query, signal) : Promise.resolve([])]);
  let fallback: PromiseSettledResult<WebSource[]> | null = null;
  if (exa.status === "rejected" || !exa.value.length) {
    try { fallback = { status: "fulfilled", value: await duckDuckGo(plan.query, signal) }; }
    catch (reason) { fallback = { status: "rejected", reason }; }
  }
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  const sources = [...(exa.status === "fulfilled" ? exa.value : []), ...(fallback?.status === "fulfilled" ? fallback.value : []), ...(wiki.status === "fulfilled" ? wiki.value : [])].filter((source, i, all) => all.findIndex((s) => s.url === source.url) === i).slice(0, 7);
  let status: WebStatus = sources.length ? "found" : "empty";
  const dated = sources.filter((s) => s.publishedDate);
  let notice = dated.length
    ? `Busca Exa: ${dated.length} fonte(s) trazem data de publicação (campo publishedDate); use essas datas para julgar a atualidade e responda com base nos trechos datados, sem recusar por falta de acesso a notícias.`
    : "Busca Exa: os trechos podem estar incompletos ou defasados; não garantem dados em tempo real.";
  if (fallback) {
    const blocked = [exa, fallback].some((result) => result.status === "rejected" && result.reason instanceof Error && result.reason.message === "blocked");
    const foundWeb = fallback.status === "fulfilled" && fallback.value.length > 0;
    if (foundWeb) notice = "Exa indisponível ou sem resultados; usando DuckDuckGo como alternativa. Os trechos podem estar defasados e não garantem dados em tempo real.";
    else {
      status = sources.length ? "found" : blocked ? "blocked" : exa.status === "rejected" || fallback.status === "rejected" ? "error" : "empty";
      notice = blocked ? "Exa ou DuckDuckGo bloquearam ou limitaram a consulta." : "Exa e DuckDuckGo não trouxeram resultados utilizáveis.";
      notice += sources.length ? " Usando somente contexto enciclopédico da Wikipedia, não informações em tempo real." : " A conversa continua, mas não foi possível verificar informações na web.";
    }
  }
  if (code) notice += " As fontes diretas de câmbio também não responderam; não foi possível obter uma cotação estruturada.";
  if (plan.wikipedia && wiki.status === "rejected") notice += " A Wikipedia também está indisponível.";
  // Eliel's reference cinema: surface its official schedule page as a source
  // (visible on screen) and tell the model to prefer it / point to it instead
  // of only refusing. Its snippet confirms no film or time by itself, so the
  // search status above still reflects only what providers actually returned.
  const preferredCinema = plan.preferredCinema;
  if (preferredCinema && !sources.some((s) => s.url === preferredCinema.url)) {
    sources.unshift({
      title: "Orient Cinemas Boulevard Shopping — programação",
      url: preferredCinema.url,
      snippet: "Página oficial de programação do Orient Cinemas Boulevard Shopping, em Feira de Santana, no ingresso.com. Consulte nela os filmes em cartaz e os horários das sessões.",
      provider: "ingresso.com",
    });
    notice += ` ${preferredCinema.note}`;
  }
  return { sources: sources.slice(0, 7), notice, checkedAt: new Date().toISOString(), status };
});