/**
 * Abuse guard for the paid API routes (/api/chat, /api/tts, /api/stt).
 *
 * These routes spend server-side balances (Gemini, Fish, Lovable, Exa), so
 * they must not be callable without limits by anyone who has the app link.
 * This guard combines a same-origin check (browsers always send Origin on
 * POST) with a per-address rate limit. It is a cost/abuse brake, not a login:
 * a determined caller can still rotate addresses, so keep provider-side
 * quotas enabled as the hard ceiling.
 */

export const API_LIMITS = {
  /** Questions per minute per address. Voice turns take seconds each. */
  chat: 12,
  /** Spoken sentences per minute per address (one request per sentence). */
  tts: 60,
  /** Recordings per minute per address. */
  stt: 12,
} as const;

const WINDOW_MS = 60_000;

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    forwarded ||
    "unknown"
  );
}

/** True when the request has no Origin (non-browser) or a matching one. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

function deny(status: number, error: string, retryAfterSeconds?: number): Response {
  const headers: Record<string, string> = { "cache-control": "no-store" };
  if (retryAfterSeconds) headers["retry-after"] = String(retryAfterSeconds);
  return Response.json({ error }, { status, headers });
}

/**
 * Returns a ready-to-send denial Response, or null when the request may
 * proceed. Call at the top of every paid route handler.
 */
export function guardApi(
  request: Request,
  route: keyof typeof API_LIMITS,
  now: number = Date.now(),
): Response | null {
  if (!isSameOrigin(request)) {
    return deny(403, "Origem não autorizada.");
  }
  if (buckets.size > 5000) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }
  const key = `${route}:${clientKey(request)}`;
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return null;
  }
  if (bucket.count >= API_LIMITS[route]) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return deny(
      429,
      "Muitas requisições em pouco tempo. Aguarde alguns segundos e tente de novo.",
      retryAfter,
    );
  }
  bucket.count += 1;
  return null;
}

/** Abort when the client disconnects or the provider takes too long. */
export function providerSignal(request: Request, timeoutMs: number): AbortSignal {
  return AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]);
}

/** Test helper: forget all rate-limit buckets. */
export function resetApiGuardForTests(): void {
  buckets.clear();
}
