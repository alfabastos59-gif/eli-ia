import { afterEach, describe, expect, it, vi } from "vitest";
import { githubPlan, wikiPages } from "@/lib/eli/github";
vi.mock("@tanstack/react-start", () => ({ createServerOnlyFn: (fn: unknown) => fn }));
import { researchGitHub } from "@/lib/eli/github-research";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function setup() {
  vi.stubEnv("GITHUB_API_KEY", "connection-test");
  vi.stubEnv("LOVABLE_API_KEY", "gateway-test");
}
const info = { private: false, description: "Wiki agent", default_branch: "main", language: "Python", license: { name: "Apache 2.0" }, pushed_at: "2026-12-01" };
const repo = { owner: "kingabzpro", repo: "GitHub-Wiki-Agent", url: "https://github.com/kingabzpro/GitHub-Wiki-Agent", wiki: true };

describe("GitHub wiki adaptation", () => {
  it("recognizes the requested repository and wiki commands", () => {
    expect(githubPlan("Gere uma wiki para https://github.com/kingabzpro/GitHub-Wiki-Agent.git")).toEqual(repo);
    expect(githubPlan("Analise https://github.com/kingabzpro/GitHub-Wiki-Agent")?.wiki).toBe(false);
  });
  it("rejects lookalike hosts and missing repository URLs", () => {
    expect(githubPlan("https://github.com.evil.test/owner/repo")).toBeNull();
    expect(githubPlan("https://github.com/kingabzpro")).toBeNull();
  });
  it("splits the three wiki files", () => {
    expect(wikiPages("# Home\nOverview\n# Getting-Started\nSetup\n# Architecture-and-Tools\nModules").map((p) => p.filename)).toEqual(["Home.md", "Getting-Started.md", "Architecture-and-Tools.md"]);
    expect(wikiPages("# Home\nPartial")).toHaveLength(1);
  });
  it("never reads private repository contents", async () => {
    setup();
    const fetcher = vi.fn().mockResolvedValue(Response.json({ ...info, private: true }));
    vi.stubGlobal("fetch", fetcher);
    expect((await researchGitHub(repo, new AbortController().signal)).status).toBe("empty");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("reads public text through the connector and excludes environment files", async () => {
    setup();
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(info)).mockResolvedValueOnce(Response.json({ tree: [{ path: "README.md", type: "blob", size: 10 }, { path: ".env", type: "blob", size: 10 }] })).mockResolvedValueOnce(Response.json({ encoding: "base64", content: btoa("Wiki docs"), size: 9 }));
    vi.stubGlobal("fetch", fetcher);
    const result = await researchGitHub(repo, new AbortController().signal);
    expect(result.files).toEqual(["README.md"]);
    expect(result.context).toContain("Wiki docs");
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("https://connector-gateway.lovable.dev/github/repos/kingabzpro/GitHub-Wiki-Agent");
  });
  it("reports GitHub quota limits without generating invented documentation", async () => {
    setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("rate limit", { status: 429 })));
    const result = await researchGitHub(repo, new AbortController().signal);
    expect(result.status).toBe("blocked");
    expect(result.context).toBe("");
  });
});