<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Architecture
- E.L.I. voice assistant: `/api/chat` streams plain text, `/api/tts` returns raw PCM16 24 kHz (Fish → Gemini fallback), `/api/stt` transcribes recorder audio; browser speech is the last voice fallback. Why: one simple audio format for gapless sentence-by-sentence playback.
- Client logic lives in `src/hooks/useAudioPlayer|useSpeechRecognition|useVoiceAssistant` and pure helpers in `src/lib/eli/` (commands, sentences, calc, notes, weather). Why: keep UI components thin and logic testable.
- Web research uses the official Exa REST API (`EXA_API_KEY`, type lite + highlights) first, then the free Exa MCP, DuckDuckGo fallback and Wikipedia providers in a server-only helper, returning source metadata in the existing response header. Why: handle provider limits without paid keys, arbitrary URL fetching or voice-stream changes.
- Currency research tries AwesomeAPI then Frankfurter daily reference for supported fiat currencies, validating values and retaining source dates. Why: never misrepresent a daily or stale quote as real-time data.
- Geographic research uses bounded Open-Meteo city geocoding for explicit location/coordinate questions, validates coordinates, preserves ambiguous alternatives and falls back to web search; never infer route distances or nearby businesses. Why: adapt the archive's location-tool concept without proprietary platform dependencies or UI changes.
- GitHub analysis uses a server-only connector reader limited to public repository metadata and bounded text files; never expose private workspace repositories, execute fetched code, or publish wiki changes. Why: reuse repository documentation ideas safely without a Python CLI or privileged writes.
- Wiki requests reuse the plain-text chat stream with three Markdown section markers and a separate client wiki view; speak only a completion summary. Why: keep voice playback fast and avoid reading source code aloud.
- Public API recommendations use a licensed bundled catalog snapshot through a server-only reader, with Portuguese topic matching, HTTPS-only results, explicit no-key filters and at most five recommendations; never execute repository code or call catalog URLs automatically. Why: fast, safe discovery without implying every service is connected or currently free.
