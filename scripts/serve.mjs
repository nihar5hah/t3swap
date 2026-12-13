// Local preview: serves dist/ with the production headers and runs the real /api/submit, in dry-run mode, so the
// form checks real GitHub links but saves nothing and never rebuilds the live site.
//   node build.mjs && T3SWAP_GITHUB_TOKEN=$(gh auth token) node scripts/serve.mjs   → http://localhost:4319
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";

process.env.T3SWAP_DRY_RUN = "1";
const { default: submit } = await import("../api/submit.mjs");
const root = join(import.meta.dirname, "..");
const headers = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8")).headers.find((h) => h.source === "/(.*)").headers;
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".mp4": "video/mp4" };
const port = Number(process.env.PORT ?? 4319);

createServer(async (req, res) => {
  for (const h of headers) res.setHeader(h.key, h.value);
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname === "/api/submit") {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const answer = await submit.fetch(new Request(url, { method: req.method, headers: req.headers, body: req.method === "POST" ? Buffer.concat(chunks) : undefined }));
    res.writeHead(answer.status, { "content-type": "application/json" });
    return res.end(await answer.text());
  }
  let file = join(root, "dist", decodeURIComponent(url.pathname));
  if (!file.startsWith(join(root, "dist"))) return res.writeHead(400).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`;
  if (!existsSync(file)) return res.writeHead(404).end("Not found");
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
}).listen(port, () => console.log(`Preview with a dry-run checker: http://localhost:${port}/submit/`));
