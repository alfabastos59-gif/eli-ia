import { createServerOnlyFn } from "@tanstack/react-start";
import catalog from "./data/public-apis.json";
import { selectPublicApis } from "./public-apis";
import type { WebResearch } from "./search";

// Bundled, read-only snapshot: no runtime filesystem, third-party code or arbitrary URL requests.
export const researchPublicApis = createServerOnlyFn((text: string): { research: WebResearch; answer: string } => {
  const entries = selectPublicApis(catalog.entries, text);
  const notice = `Catálogo public-apis importado em ${catalog.importedAt}. Requisitos, preços e disponibilidade podem ter mudado; os serviços listados não foram conectados nem testados individualmente.`;
  const requirements = (auth: string) => auth.toLowerCase() === "no" ? "sem chave segundo o catálogo" : `exige autenticação (${auth})`;
  const sources: WebResearch["sources"] = entries.map((entry) => ({ title: entry.name, url: entry.url, provider: "Public APIs", snippet: `${entry.description}. Categoria: ${entry.category}. ${requirements(entry.auth)}. HTTPS: sim. CORS: ${entry.cors}.` }));
  const answer = entries.length
    ? `Encontrei estas opções no catálogo Public APIs:\n\n${entries.map((entry, i) => `${i + 1}. ${entry.name} — ${requirements(entry.auth)}.\nDescrição original do catálogo: ${entry.description}`).join("\n\n")}\n\nOs links das fontes aparecem abaixo. Isso é uma recomendação do catálogo, não uma conexão com esses serviços. Confirme os limites gratuitos e as condições na documentação antes de usar.`
    : "Não encontrei APIs compatíveis com esse tema e os filtros no catálogo instalado. Tente outro tema ou nome de serviço; não vou indicar uma opção que exija chave quando você pediu sem chave.";
  return { answer, research: { sources: [...sources, { title: "Public APIs — catálogo original", url: catalog.source, provider: "Public APIs", snippet: notice }], status: entries.length ? "found" : "empty", notice, checkedAt: new Date().toISOString() } };
});