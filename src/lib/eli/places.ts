import { createServerOnlyFn } from "@tanstack/react-start";
import type { WebSource } from "./search";

export function placePlan(text: string): string | null {
  const clean = text.trim().replace(/^(?:theo|e\.?l\.?i\.?)[,\s]+/i, "")
    .replace(/^(?:pesquise|busque|procure)\s+(?:na (?:web|internet)\s+)?(?:sobre\s+)?/i, "");
  const match = /^(?:onde (?:fica|ficam|está|esta|se localiza)|(?:quais (?:são|sao) |qual (?:é|e) )?(?:as )?coordenadas (?:de|da|do))\s+(.+?)\s*[?!.]*$/i.exec(clean);
  const name = match?.[1]?.replace(/[?!.]+$/, "").trim();
  // Nearby businesses and route distances require a different provider, not city geocoding.
  if (!name || /\b(perto|próxim|proxim|restaurante|hospital|farmácia|farmacia|distância|distancia)\b/i.test(name)) return null;
  return name.slice(0, 120);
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