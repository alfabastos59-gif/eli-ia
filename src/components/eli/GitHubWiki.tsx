import { useState } from "react";
import { Copy, Download, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { notesStore } from "@/lib/eli/notes";
import { wikiPages } from "@/lib/eli/github";

export function GitHubWiki({ text, pending }: { text: string; pending: boolean }) {
  const pages = wikiPages(text);
  const [feedback, setFeedback] = useState("");
  if (!pages.length) return <p className="whitespace-pre-wrap break-words">{text || "Preparando documentação…"}</p>;
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setFeedback("Markdown copiado."); }
    catch { setFeedback("Não foi possível copiar. Baixe o arquivo."); }
  };
  const download = (filename: string, value: string) => {
    const url = URL.createObjectURL(new Blob([value], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="min-w-0">
    <Tabs defaultValue="Home">
      <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
        {pages.map((p) => <TabsTrigger key={p.title} value={p.title} className="px-2 text-xs">{p.title === "Home" ? "Visão geral" : p.title === "Getting-Started" ? "Primeiros passos" : "Arquitetura"}</TabsTrigger>)}
      </TabsList>
      {pages.map((p) => <TabsContent key={p.title} value={p.title}>
        <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words font-sans text-sm">{p.text}</pre>
        <div className="mt-3 flex flex-wrap gap-1">
          <Button variant="ghost" size="icon" disabled={pending} title="Copiar Markdown" aria-label="Copiar Markdown" onClick={() => void copy(p.text)}><Copy /></Button>
          <Button variant="ghost" size="icon" disabled={pending} title="Baixar Markdown" aria-label="Baixar Markdown" onClick={() => download(p.filename, p.text)}><Download /></Button>
          <Button variant="ghost" size="icon" disabled={pending} title="Salvar nas anotações" aria-label="Salvar nas anotações" onClick={() => { notesStore.add(p.text); setFeedback("Página salva nas anotações."); }}><NotebookPen /></Button>
        </div>
      </TabsContent>)}
    </Tabs>
    {feedback && <p role="status" className="mt-1 text-xs text-neon">{feedback}</p>}
  </div>;
}