export type PublicApi = { name: string; url: string; description: string; category: string; auth: string; https: boolean; cors: string };

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const topics: [RegExp, string[]][] = [
  [/\b(clima|tempo|temperatura|weather)\b/, ["Weather"]],
  [/\b(cambio|cotacao|moedas?|dolar|euro)\b/, ["Currency Exchange"]],
  [/\b(financas?|financeir\w*|acoes|bolsa)\b/, ["Finance"]],
  [/\b(cripto\w*|bitcoin)\b/, ["Cryptocurrency"]],
  [/\b(noticias?|news)\b/, ["News"]],
  [/\b(livros?|books?)\b/, ["Books"]],
  [/\b(animais|gatos?|cachorros?|animals?)\b/, ["Animals"]],
  [/\b(esportes?|futebol|sports?)\b/, ["Sports & Fitness"]],
  [/\b(saude|medicin\w*|health)\b/, ["Health"]],
  [/\b(mapas?|localizacao|enderecos?|cep|geocod\w*)\b/, ["Geocoding"]],
  [/\b(musicas?|music)\b/, ["Music"]],
  [/\b(jogos?|games?)\b/, ["Games & Comics"]],
  [/\b(anime\w*)\b/, ["Anime"]],
  [/\b(transporte\w*|voos?|aviacao)\b/, ["Transportation"]],
  [/\b(comidas?|receitas?|alimentos?)\b/, ["Food & Drink"]],
  [/\b(empre\w*|vagas?|jobs?)\b/, ["Jobs"]],
  [/\b(ciencia|matematica)\b/, ["Science & Math"]],
  [/\b(ia|inteligencia artificial|machine learning)\b/, ["Machine Learning"]],
  [/\b(governo|governament\w*)\b/, ["Government"]],
];

export function publicApiPlan(text: string) {
  const query = normalize(text).slice(0, 500);
  const needed = /\bapis?\b|public-apis/.test(query) && !/\b(wiki|documentacao|arquitetura|analise (?:este |o )?repositorio)\b/.test(query);
  const categories = topics.flatMap(([pattern, values]) => pattern.test(query) ? values : []);
  const tokens = query.replace(/https?:\/\/\S+/g, "").split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !/^(apis?|public|publicas?|catalogo|pesquise|busque|procure|encontre|recomende|quais|qual|para|sobre|sem|com|chave|chaves|token|cadastro|autenticacao|gratis|gratuitas?|gratuitos?|uma|usar|tem|que|por|eli|github)$/.test(word));
  return { needed, categories, tokens, noAuth: /\bsem (?:uma )?(?:chave|chaves|token|cadastro|autenticacao)\b/.test(query) };
}

export function selectPublicApis(entries: readonly PublicApi[], text: string): PublicApi[] {
  const plan = publicApiPlan(text);
  if (!plan.needed) return [];
  return entries.flatMap((entry) => {
    // Recommendations never permit insecure links or silently ignore a no-key request.
    if (!entry.https || !entry.url.startsWith("https://") || (plan.noAuth && entry.auth.toLowerCase() !== "no")) return [];
    if (plan.categories.length && !plan.categories.includes(entry.category)) return [];
    const name = normalize(entry.name);
    const haystack = normalize(`${entry.name} ${entry.description} ${entry.category}`);
    const hits = plan.tokens.reduce((score, word) => score + (name.includes(word) ? 5 : haystack.includes(word) ? 1 : 0), 0);
    if (!plan.categories.length && plan.tokens.length && !hits) return [];
    return [{ entry, score: hits + (entry.auth.toLowerCase() === "no" ? 2 : 0) }];
  }).sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
    .filter((item, index, all) => all.findIndex((other) => other.entry.url === item.entry.url) === index)
    .slice(0, 5).map(({ entry }) => entry);
}