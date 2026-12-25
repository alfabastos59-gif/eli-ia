/** Convert SSE to plain text without ending a pull on metadata-only chunks. */
export function chatTextStream(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  let cancelled = false;

  const textFromLine = (line: string): string => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return "";
    const data = trimmed.slice(5).trim();
    if (!data || data === "[DONE]") return "";
    try {
      const event = JSON.parse(data) as { choices?: { delta?: { content?: unknown } }[] };
      const text = event.choices?.[0]?.delta?.content;
      return typeof text === "string" ? text : "";
    } catch { return ""; }
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        // A pull must produce text or reach EOF, even if several SSE chunks
        // contain only role, usage, comments or fragments of a JSON line.
        while (!cancelled) {
          const { value, done } = await reader.read();
          if (cancelled) return;
          buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = done ? "" : lines.pop() ?? "";
          const text = lines.map(textFromLine).join("");
          if (text) controller.enqueue(encoder.encode(text));
          if (done) { controller.close(); reader.releaseLock(); return; }
          if (text) return;
        }
      } catch (error) {
        if (!cancelled) controller.error(error);
      }
    },
    async cancel(reason) {
      cancelled = true;
      await reader.cancel(reason);
      reader.releaseLock();
    },
  });
}