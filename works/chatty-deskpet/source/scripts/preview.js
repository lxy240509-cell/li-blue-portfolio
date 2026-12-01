import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const routes = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']], ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ...['app.js', 'voice.js', 'motion.js'].map(name => [`/renderer/${name}`, [`renderer/${name}`, 'text/javascript; charset=utf-8']]),
  ['/renderer/styles.css', ['renderer/styles.css', 'text/css; charset=utf-8']],
  ['/assets/character.png', ['assets/character.png', 'image/png']]
]);
createServer(async (req, res) => {
  const route = routes.get(new URL(req.url, 'http://localhost').pathname);
  if (!route || req.method !== 'GET') { res.writeHead(404); res.end(); return; }
  try { const bytes = await readFile(join(root, route[0])); res.writeHead(200, { 'Content-Type': route[1], 'Cache-Control': 'no-store' }); res.end(bytes); }
  catch { res.writeHead(404); res.end(); }
}).listen(4173, '127.0.0.1', () => console.log('外观预览：http://127.0.0.1:4173（无原生窗口、无麦克风、无 API）'));
