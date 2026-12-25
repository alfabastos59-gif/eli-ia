export type WebSource = { title: string; url: string; snippet: string; publishedDate?: string; provider: "Exa" | "Wikipedia" | "DuckDuckGo" | "AwesomeAPI" | "Frankfurter" | "GitHub" | "Public APIs" | "Open-Meteo" | "ingresso.com" };

// Eliel's reference cinema: when a cinema/schedule question names Feira de
// Santana (or no city at all), prefer its official schedule page instead of
// refusing. The note only rides along on cinema questions, so the prompt of
// every other question stays lean.
export const FEIRA_CINEMA = {
  name: "Orient Cinemas Boulevard Shopping (Feira de Santana)",
  url: "https://www.ingresso.com/cinema/orient-cinemas-boulevard-shopping?city=feira-de-santana",
  note: "Fonte preferencial de cinema: a página oficial de programação do Orient Cinemas Boulevard Shopping, em Feira de Santana, é https://www.ingresso.com/cinema/orient-cinemas-boulevard-shopping?city=feira-de-santana . Para filme em cartaz, sessão ou horário desse cinema, prefira essa página e as fontes dela. Se os trechos buscados não confirmarem o filme ou o horário, não invente: diga que não conseguiu confirmar e indique esse link exato para a pessoa conferir a programação (exceção à regra de não falar URLs).",
} as const;

// Cities that mean the question is NOT about Feira de Santana, so the
// preferred cinema must not be forced into the query or the prompt.
const OTHER_CITIES = /\b(salvador|sao paulo|rio de janeiro|brasilia|belo horizonte|curitiba|fortaleza|recife|porto alegre|manaus|belem|goiania|campinas|aracaju|maceio|natal|joao pessoa|vitoria|florianopolis|cuiaba|campo grande|teresina|sao luis|vitoria da conquista|itamaraju|itabuna|ilheus|juazeiro|petrolina|barreiras|teixeira de freitas|camacari|lauro de freitas|simoes filho|alagoinhas|santo antonio de jesus|jequie)\b/;
export type WebStatus = "found" | "blocked" | "error" | "empty";
export type WebResearch = { sources: WebSource[]; notice: string; checkedAt: string; status: WebStatus };

const MONTHS: Record<string, number> = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4,
  maio: 5, mai: 5, junho: 6, jun: 6, julho: 7, jul: 7, agosto: 8, ago: 8,
  setembro: 9, set: 9, outubro: 10, out: 10, novembro: 11, nov: 11, dezembro: 12, dez: 12,
};
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");

// Day numbers spoken in full, as voice questions usually arrive ("vinte e três de dezembro").
const DAY_WORDS: Record<string, number> = {
  primeiro: 1, um: 1, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16,
  dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, "vinte e um": 21, "vinte e dois": 22,
  "vinte e tres": 23, "vinte e quatro": 24, "vinte e cinco": 25, "vinte e seis": 26,
  "vinte e sete": 27, "vinte e oito": 28, "vinte e nove": 29, trinta: 30, "trinta e um": 31,
};
const DAY_WORD_RE = Object.keys(DAY_WORDS).sort((a, b) => b.length - a.length).join("|");

function pad(n: number) { return String(n).padStart(2, "0"); }

// Extract an explicit date from the normalized text, returning a search-friendly
// normalized form (ISO when the year is known) or null when there is none.
function explicitDate(normalized: string): string | null {
  let m = new RegExp(`\\b(\\d{1,2})\\s+de\\s+(${MONTH_RE})(?:\\s+de\\s+(\\d{4}))?\\b`).exec(normalized);
  if (m) {
    const day = Number(m[1]), month = MONTHS[m[2] ?? ""] ?? 0, year = m[3];
    if (day >= 1 && day <= 31 && month) return year ? `${year}-${pad(month)}-${pad(day)}` : `${pad(day)}/${pad(month)}`;
  }
  m = new RegExp(`\\b(${DAY_WORD_RE})\\s+de\\s+(${MONTH_RE})(?:\\s+de\\s+(\\d{4}))?\\b`).exec(normalized);
  if (m) {
    const day = DAY_WORDS[m[1] ?? ""] ?? 0, month = MONTHS[m[2] ?? ""] ?? 0, year = m[3];
    if (day && month) return year ? `${year}-${pad(month)}-${pad(day)}` : `${pad(day)}/${pad(month)}`;
  }
  m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(normalized);
  if (m) return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
  m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(normalized);
  if (m) {
    const day = Number(m[1]), month = Number(m[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      const year = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : null;
      return year ? `${year}-${pad(month)}-${pad(day)}` : `${pad(day)}/${pad(month)}`;
    }
  }
  m = new RegExp(`\\bdia\\s+(\\d{1,2})(?:\\s+de\\s+(${MONTH_RE}))?\\b`).exec(normalized);
  if (m) {
    const day = Number(m[1]), month = m[2] ? MONTHS[m[2]] ?? 0 : 0;
    if (day >= 1 && day <= 31) return month ? `${pad(day)}/${pad(month)}` : `dia ${day}`;
  }
  // A bare month name ("eleição de outubro") still points at a dated event.
  m = new RegExp(`\\b(${Object.keys(MONTHS).filter((k) => k.length > 3).join("|")})\\b`).exec(normalized);
  if (m) return `${m[1]} de ${new Date().getFullYear()}`;
  return null;
}

export function searchPlan(text: string) {
  const normalized = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const explicit = /\b(pesquis\w*|busqu\w*|busca|procure|procurar|na web|na internet|wikipedia)\b/.test(normalized);
  const date = explicitDate(normalized);
  const relative = /\b(anteontem|semana passada|mes passado|ano passado|nessa semana|essa semana|esta semana|nesta semana|nesse mes|esse mes|este mes|neste mes|nesse ano|esse ano|este ano|neste ano|ultimos dias|fim de semana|domingo passado|segunda passada|sabado passado)\b/.test(normalized);
  const event = /\b(o que (aconteceu|houve|ta acontecendo|esta acontecendo)|aconteceu|acontecendo|como foi|lancou|lancamento|foi lancad\w*|estreou|estreia\w*|venceu|perdeu|morreu|foi eleit\w*|eleicao|resultado|acidente|incendio)\b/.test(normalized);
  // Schedules change daily: what is showing, session times, opening hours.
  // Context guards keep common speech out ("show de bola", "fazer um cartaz",
  // "aprender programação", "sessão de fotos").
  const schedule = (/\b(cinema|em cartaz|cartaz (do|de) (cinema|filme)|programacao (do|da|de) (cinema|teatro|tv|show|evento|filme)|sessao (do|da|de) (filme|cinema)|sessoes|ingressos?|(no|ao|do|da) teatro|peca de teatro|teatro (hoje|amanha)|horario de funcionamento|(aberto|fechado) agora|(abre|fecha) que horas|funciona ate que horas|shows?)\b/.test(normalized)
    && !/\bshow de bola\b/.test(normalized));
  // Mutable-state safety net: "tá passando/rolando/ganhando", "quanto tá",
  // "qual filme tá no cinema" — external facts that change over time.
  // Personal conversation ("como você tá?", greetings) never matches.
  const mutable = /\b(ta|esta) (passando|rolando|ganhando|jogando|acontecendo|em cartaz|no cinema|aberto|fechado|funcionando)\b/.test(normalized)
    || /\bquanto (ta|esta)\b(?!\s*\d)/.test(normalized)
    || /\bquem (ta|esta) (ganhando|jogando|liderando|na frente)\b/.test(normalized)
    || /\bqual (o |a |os |as )?\w+[^?]{0,50}\b(ta|esta) (no|na|em|passando|rolando|ganhando|aberto|fechado)\b/.test(normalized)
    || /\bcomo (ta|esta) (o|a) (transito|clima|tempo|jogo|placar|dolar|preco|mercado|bolsa)\b/.test(normalized);
  // Cinema topic (narrower than schedule: theatre/show/library hours do not
  // get the Feira cinema note). Another named city opts out of the default.
  const cinemaTopic = /\b(cinema|em cartaz|cartaz (do|de) (cinema|filme)|programacao (do|da|de) (cinema|filme)|sessao (do|da|de) (filme|cinema)|sessoes de cinema|filme\w*[^?]{0,40}\b(estreia|estreou|em cartaz|no cinema)|ingresso\w*[^?]{0,30}\b(cinema|filme))\b/.test(normalized);
  const feiraCinema = cinemaTopic && !OTHER_CITIES.test(normalized);
  const current = date !== null || relative || event || schedule || mutable ||
    /\b(hoje|agora|atual\w*|recent\w*|ultim\w*|noticia\w*|cotacao|dolar|euro|bitcoin|placar|ontem|amanha|tempo real|quanto esta|quem ganhou|preco|custa|proxim\w*|quando (comeca|termina|vai ser|e o|e a)|previsao|clima|vai chover|chover|frio|calor|temperatura|transito|habitantes|populacao)\b/.test(normalized);
  const encyclopedia = /\b(quem (e|foi|inventou|descobriu)|o que (e|sao)|onde (fica|ficam|esta|se localiza)|fica onde|coordenadas|historia|significado|definicao|wikipedia|(?:me )?(?:fala|fale|conta|conte) (?:um pouco )?sobre|o que voce sabe sobre)\b/.test(normalized);
  let query = text.trim().replace(/^(?:theo|e\.?l\.?i\.?)[,\s]+/i, "")
    .replace(/^(?:você sabe|voce sabe|sabe)(?: me)? (?:informar|dizer|falar)\s+/i, "")
    .replace(/^(?:pesquise|pesquisar|busque|buscar|procure|procurar)\s*(?:na (?:web|internet)\s*)?(?:sobre\s+|por\s+)?/i, "")
    .replace(/^(?:quem (?:é|foi)|o que (?:é|são)|qual (?:é )?a definição de)\s+/i, "")
    .replace(/^(?:você sabe\s+|voce sabe\s+)?onde (?:fica|ficam|está|esta|se localiza)\s+/i, "")
    .replace(/^(?:me )?(?:fala|fale|conta|conte)(?: um pouco)? sobre\s+/i, "")
    .replace(/^o que você sabe sobre\s+/i, "").replace(/^o que voce sabe sobre\s+/i, "")
    .replace(/\s+fica onde[?!.]*$/i, "")
    .replace(/[?!.]+$/, "").trim().slice(0, 300);
  // Enrich dated questions with the normalized date so providers match the right day.
  if (date && !query.toLowerCase().includes(date.toLowerCase())) query = `${query} ${date}`.slice(0, 300);
  // Bias cinema searches toward the official schedule page Eliel pointed to.
  // Plain terms (not site:) suit both Exa's semantic search and DuckDuckGo.
  if (feiraCinema && !/orient|ingresso\.com/i.test(query)) {
    query = `${query} Orient Cinemas Boulevard Shopping Feira de Santana ingresso.com`.slice(0, 300);
  }
  return {
    needed: explicit || current || encyclopedia,
    wikipedia: encyclopedia && !current,
    current,
    query,
    cinema: cinemaTopic,
    preferredCinema: feiraCinema ? FEIRA_CINEMA : null,
  };
}
