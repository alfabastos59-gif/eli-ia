// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { chatTextStream } from "@/lib/eli/chat-stream";

const encoder = new TextEncoder();
const delta = (text: string) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}`;
function source(chunks: Uint8Array[]) {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index++];
      if (chunk) controller.enqueue(chunk); else controller.close();
    },
  });
}

describe("chat text streaming", () => {
  it("continues past metadata and partial lines until text is available", async () => {
    const line = delta("Olá, sou o THEO.");
    const body = source([": keepalive\n", 'data: {"choices":[]}\n', 'data: {"choices":[{"delta":{"role":"assistant","content":""}}]}\n', line.slice(0, 20), line.slice(20) + "\n", "data: [DONE]\n"].map((chunk) => encoder.encode(chunk)));
    const reader = chatTextStream(body).getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe("Olá, sou o THEO.");
    expect((await reader.read()).done).toBe(true);
  });
  it("flushes the final event without a trailing newline and split UTF-8 bytes", async () => {
    const bytes = encoder.encode(delta("Informação e orientação."));
    const accented = bytes.indexOf(0xc3);
    const body = source([bytes.slice(0, accented + 1), bytes.slice(accented + 1)]);
    expect(await new Response(chatTextStream(body)).text()).toBe("Informação e orientação.");
  });
  it("keeps independent streams for two consecutive answers", async () => {
    for (const answer of ["Meu criador é Eliel Bastos.", "Meu nome homenageia seu sobrinho."]) {
      expect(await new Response(chatTextStream(source([encoder.encode('data: {"choices":[]}\n'), encoder.encode(delta(answer) + "\n")]))).text()).toBe(answer);
    }
  });
  it("propagates upstream errors instead of silently closing", async () => {
    const body = new ReadableStream<Uint8Array>({ pull() { throw new Error("connection lost"); } });
    await expect(new Response(chatTextStream(body)).text()).rejects.toThrow("connection lost");
  });
  it("cancels the upstream reader when playback is interrupted", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    await chatTextStream(body).cancel("interrompido");
    expect(cancel).toHaveBeenCalledWith("interrompido");
  });
});