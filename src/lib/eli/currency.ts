import type { WebSource } from "./search";

export function currencyCode(text: string): "USD" | "EUR" | "BTC" | null {
  const query = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\b(noticia\w*|histori\w*|ontem|amanha|previsao|por que|porque|quem|o que)\b/.test(query)) return null;
  if (!/\b(cotacao|valor|preco|quanto|cambio)\b/.test(query)) return null;
  if (/\b(dolar|usd)\b/.test(query)) return "USD";
  if (/\b(euro|eur)\b/.test(query)) return "EUR";
  if (/\b(bitcoin|btc)\b/.test(query)) return "BTC";
  return null;
}

const labels = { USD: "Dólar", EUR: "Euro", BTC: "Bitcoin" };
const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 4, maximumFractionDigits: 4 });

export function awesomeSource(data: unknown, code: "USD" | "EUR" | "BTC"): WebSource | null {
  if (!data || typeof data !== "object") return null;
  const quote: unknown = (data as Record<string, unknown>)[`${code}BRL`];
  if (!quote || typeof quote !== "object") return null;
  const row = quote as Record<string, unknown>;
  const bid = Number(row["bid"]), ask = Number(row["ask"]), timestamp = Number(row["timestamp"]);
  if (row["code"] !== code || row["codein"] !== "BRL" || !Number.isFinite(bid) || bid <= 0 || !Number.isFinite(ask) || ask <= 0 || !Number.isFinite(timestamp) || timestamp <= 0) return null;
  const date = new Date(timestamp * 1000);
  if (!Number.isFinite(date.getTime())) return null;
  return { title: `${labels[code]} / Real · última cotação disponível`, url: `https://economia.awesomeapi.com.br/json/last/${code}-BRL`, provider: "AwesomeAPI", snippet: `1 ${code}: compra ${money(bid)}, venda ${money(ask)}. Atualização da fonte: ${date.toISOString()}. Valores de referência, não cotação garantida de banco ou turismo.` };
}

export function frankfurterSource(data: unknown, code: "USD" | "EUR"): WebSource | null {
  if (!data || typeof data !== "object") return null;
  const row = data as { base?: unknown; date?: unknown; rates?: { BRL?: unknown } };
  const value = Number(row.rates?.BRL);
  if (row.base !== code || typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !Number.isFinite(Date.parse(row.date)) || !Number.isFinite(value) || value <= 0) return null;
  return { title: `${labels[code]} / Real · referência diária`, url: `https://api.frankfurter.dev/v1/latest?base=${code}&symbols=BRL`, provider: "Frankfurter", snippet: `1 ${code} = ${money(value)}. Data da taxa diária: ${row.date}. Referência diária baseada no Banco Central Europeu, NÃO é cotação em tempo real, de banco ou turismo.` };
}

export async function currencySources(code: "USD" | "EUR" | "BTC", signal: AbortSignal): Promise<WebSource[]> {
  try {
    const response = await fetch(`https://economia.awesomeapi.com.br/json/last/${code}-BRL`, { signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]) });
    if (response.ok) {
      const source = awesomeSource(await response.json(), code);
      if (source) return [source];
    }
  } catch { /* try the daily source without interrupting conversation */ }
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  if (code === "BTC") return [];
  try {
    const response = await fetch(`https://api.frankfurter.dev/v1/latest?base=${code}&symbols=BRL`, { signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]) });
    if (response.ok) {
      const source = frankfurterSource(await response.json(), code);
      if (source) return [source];
    }
  } catch { /* web search remains available */ }
  return [];
}