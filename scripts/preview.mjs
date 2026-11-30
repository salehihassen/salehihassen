import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
import MarkdownIt from 'markdown-it';

const root = fileURLToPath(new URL('../', import.meta.url));
const markdown = new MarkdownIt({ html: true, linkify: true });
const port = Number(process.env.PORT || 4173);
const page = (body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Saleh's GitHub profile · Local preview</title>
<link rel="stylesheet" href="/__markdown.css">
<style>
body{margin:0;background:#0d1117;color:#e6edf3;font:14px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
header{max-width:900px;margin:24px auto 16px;padding:0 24px;display:flex;justify-content:space-between;gap:16px;color:#9198a1}
header strong{color:#e6edf3}header span{font-size:12px}
.markdown-body{box-sizing:border-box;max-width:948px;margin:0 auto 48px;padding:32px 40px;border:1px solid #3d444d;border-radius:6px}
@media(prefers-color-scheme:light){body{background:#fff;color:#1f2328}header strong{color:#1f2328}.markdown-body{border-color:#d1d9e0}}
@media(max-width:700px){header{display:block}.markdown-body{padding:24px 18px;border-left:0;border-right:0;border-radius:0}}
</style></head><body><header><strong>salehihassen / README.md</strong><span>Local preview · edit README.md to refresh</span></header>
<main class="markdown-body">${body}</main>
<script>
let previous;
setInterval(async()=>{try{const v=await fetch('/__version').then(r=>r.text());if(previous&&v!==previous)location.reload();previous=v}catch{}},1000);
</script></body></html>`;

http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/__version') {
      const files = ['README.md', 'assets/weekly-activity.svg'];
      const versions = await Promise.all(files.map(async f => (await stat(resolve(root, f)).catch(() => null))?.mtimeMs || 0));
      res.end(versions.join(':'));
    } else if (path === '/' || path === '/README.md') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(page(markdown.render(await readFile(resolve(root, 'README.md'), 'utf8'))));
    } else if (path === '/activity.config.json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(await readFile(resolve(root, 'activity.config.json')));
    } else if (path === '/__markdown.css') {
      res.setHeader('Content-Type', 'text/css');
      res.end(await readFile(resolve(root, 'node_modules/github-markdown-css/github-markdown.css')));
    } else if (path.startsWith('/assets/')) {
      const file = resolve(root, '.' + decodeURIComponent(path));
      if (!file.startsWith(resolve(root, 'assets') + sep) || !file.endsWith('.svg')) {
        res.writeHead(404).end();
        return;
      }
      res.setHeader('Content-Type', 'image/svg+xml');
      res.end(await readFile(file));
    } else {
      res.writeHead(404).end();
    }
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain' }).end(error.message);
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Profile preview: http://localhost:${port}`);
  console.log('Edit README.md; the browser reloads automatically. Ctrl+C to stop.');
});
