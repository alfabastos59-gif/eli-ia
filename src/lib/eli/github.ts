export type GitHubRepo = { owner: string; repo: string; url: string; wiki: boolean };
export type WikiPage = { title: string; filename: string; text: string };

export function githubPlan(text: string): GitHubRepo | null {
  const match = /https:\/\/github\.com\/([a-z\d](?:[a-z\d-]{0,38}))\/([a-z\d_.-]{1,100})(?=[\s/#?.,!)]|$)/i.exec(text);
  if (!match?.[1] || !match[2]) return null;
  const owner = match[1];
  const repo = match[2].replace(/\.git$/i, "").replace(/[.,]+$/, "");
  if (!repo || repo === "." || repo === "..") return null;
  const command = text.replace(/https:\/\/\S+/gi, "");
  return { owner, repo, url: `https://github.com/${owner}/${repo}`, wiki: /\b(wiki|documenta[cç][aã]o|documente)\b/i.test(command) };
}

export function wikiPages(text: string): WikiPage[] {
  const names = ["Home", "Getting-Started", "Architecture-and-Tools"];
  return names.flatMap((name, i) => {
    const marker = `# ${name}`;
    const start = text.indexOf(marker);
    if (start < 0) return [];
    const next = names.slice(i + 1).map((n) => text.indexOf(`# ${n}`, start + marker.length)).filter((n) => n >= 0);
    const end = next.length ? Math.min(...next) : text.length;
    return [{ title: name, filename: `${name}.md`, text: text.slice(start, end).trim() }];
  });
}