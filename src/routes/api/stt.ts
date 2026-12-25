import { createFileRoute } from "@tanstack/react-router";
import { guardApi, providerSignal } from "@/lib/eli/api-guard";

// Recorder clips are short voice turns; anything bigger is not a question.
const MAX_AUDIO_BYTES = 10_000_000;
const AUDIO_TYPES = [
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/aac",
  "audio/flac",
];

export const Route = createFileRoute("/api/stt")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = guardApi(request, "stt");
        if (denied) return denied;
        const lovableKey = process.env["LOVABLE_API_KEY"]?.trim();
        if (!lovableKey) {
          return Response.json(
            { error: "Transcrição indisponível: chave do Lovable não configurada no projeto." },
            { status: 503, headers: { "cache-control": "no-store" } },
          );
        }
        const form = await request.formData().catch(() => null);
        const file = form?.get("file");
        if (!(file instanceof File) || file.size < 800) return Response.json({ text: "" });
        if (file.size > MAX_AUDIO_BYTES)
          return Response.json({ error: "Áudio muito longo" }, { status: 413 });
        if (file.type && !AUDIO_TYPES.some((t) => file.type.startsWith(t))) {
          return Response.json({ error: "Formato de áudio não suportado" }, { status: 415 });
        }
        const fd = new FormData();
        fd.append("file", file, file.name || "audio.webm");
        fd.append("model", "openai/gpt-transcribe");
        fd.append("languages", "pt");
        let r: Response;
        try {
          r = await fetch("https://ai.gateway.lovable.dev/v1/audio/transcriptions", {
            method: "POST",
            headers: { Authorization: `Bearer ${lovableKey}` },
            body: fd,
            signal: providerSignal(request, 30_000),
          });
        } catch (e) {
          if (request.signal.aborted) return new Response(null, { status: 204 });
          const timedOut = e instanceof Error && e.name === "TimeoutError";
          return Response.json(
            {
              error: timedOut
                ? "A transcrição demorou demais. Tente de novo."
                : "Falha na transcrição",
            },
            { status: timedOut ? 504 : 502, headers: { "cache-control": "no-store" } },
          );
        }
        if (!r.ok) {
          console.error("stt", r.status, (await r.text().catch(() => "")).slice(0, 300));
          return Response.json(
            { error: "Falha na transcrição" },
            { status: r.status, headers: { "cache-control": "no-store" } },
          );
        }
        const j = (await r.json()) as { text?: string };
        return Response.json({ text: j.text ?? "" }, { headers: { "cache-control": "no-store" } });
      },
    },
  },
});
