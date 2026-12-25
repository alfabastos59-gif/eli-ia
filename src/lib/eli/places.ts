import { createServerOnlyFn } from "@tanstack/react-start";
import type { WebSource } from "./search";

// Brazilian state names (accent-folded, longest first) used only to separate
// a trailing qualifier from the place name: geocoding "Feira de Santana na
// Bahia" as one name tends to find nothing, "Feira de Santana" finds the city
// and the alternatives stay visible in the sources.
const STATE_QUALIFIERS = [
  "mato grosso do sul", "rio grande do norte", "rio grande do sul", "distrito federal",
  "espirito santo", "minas gerais", "santa catarina", "rio de janeiro", "mato grosso",
  "sao paulo", "alagoas", "amazonas", "ceara", "goias", "maranhao", "paraiba", "parana",
  "pernambuco", "piaui", "rondonia", "roraima", "sergipe", "tocantins", "amapa", "bahia",
  "acre", "para", "brasil",
];

function stripStateQualifier(name: string): string {
  const folded = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  for (const state of STATE_QUALIFIERS) {
    const suffix = new RegExp(`(?:^|\\s)(?:na|no|em)\\s+${state}$|\\s*,\\s*${state}$`).exec(folded);
    if (!suffix || suffix.index === 0) continue;
    // Drop the same number of trailing words from the original (accented) name.
    const drop = suffix[0].replace(/,/g, " ").split(/\s+/).filter(Boolean).length;
    const kept = name.replace(/,/g, " ").split(/\s+/).filter(Boolean).slice(0, -drop).join(" ").trim();
    if (kept) return kept;
  }
  return name;
}

export function placePlan(text: string): string | null {
  const clean = text.trim().replace(/^(?:theo|e\.?l\.?i\.?)[,\s]+/i, "")
    .replace(/^(?:pesquise|busque|procure)\s+(?:na (?:web|internet)\s+)?(?:sobre\s+)?/i, "");
  // Not anchored: "você sabe onde fica Feira de Santana?" is the same question.
  const match = /(?:onde (?:fica|ficam|está|esta|se localiza)|(?:quais (?:são|sao) |qual (?:é|e) )?(?:as )?coordenadas (?:de|da|do))\s+(.+?)\s*[?!.]*$/i.exec(clean);
  const rawName = match?.[1]?.replace(/[?!.]+$/, "").trim();
  // Nearby businesses and route distances require a different provider, not city geocoding.
  if (!rawName || /\b(perto|próxim|proxim|restaurante|hospital|farmácia|farmacia|distância|distancia)\b/i.test(rawName)) return null;
  return stripStateQualifier(rawName).slice(0, 120);
}

export function placeSources(data: unknown): WebSource[] {
  if (!data || typeof data !== "object" || !("results" in data) || !Array.isArray(data.results)) return [];
  return data.results.slice(0, 3).flatMap((row: unknown) => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    const lat = r["latitude"], lon = r["longitude"], name = r["name"];
    if (typeof name !== "string" || typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return [];
    const label = [name, r["admin1"], r["country"]].filter((v): v is string => typeof v === "string" && !!v).join(", ").slice(0, 180);
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.search = new URLSearchParams({ name, count: "3", language: "pt", format: "json" }).toString();
    return [{ title: label, url: url.href, provider: "Open-Meteo" as const,
      snippet: `${label}. Latitude: ${lat}; longitude: ${lon}.${typeof r["timezone"] === "string" ? ` Fuso horário: ${r["timezone"]}.` : ""} Localização geográfica, não trajetos ou condições em tempo real.` }];
  });
}

export const researchPlaces = createServerOnlyFn(async (name: string, signal: AbortSignal): Promise<WebSource[]> => {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({ name, count: "3", language: "pt", format: "json" }).toString();
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]), redirect: "manual" });
  if (!response.ok) throw new Error("places-unavailable");
  return placeSources(await response.json());
});