/**
 * 打包为「单文件 HTML」：把 three.js + 场景代码全部内联进一个 .html
 * 产物可直接双击（file://）打开，无需服务器、无需联网。
 *
 * 用法：node build.mjs
 */
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(root, 'dist');

const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: ['chrome100', 'firefox100', 'safari15'],
  write: false,
  legalComments: 'inline',
});

const js = result.outputFiles[0].text;
let html = await readFile(path.join(root, 'index.html'), 'utf8');

// 去掉 dev 用的 importmap 与外链脚本，改为内联 bundle
const hasEntry = /<script type="module" src="\.\/src\/main\.js"><\/script>/.test(html);
if (!hasEntry) throw new Error('模板缺少入口 <script> 标签');

html = html
  .replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '')
  .replace(/<script type="module" src="\.\/src\/main\.js"><\/script>/, () => `<script>${js}</script>`);

await mkdir(outDir, { recursive: true });
const out = path.join(outDir, 'model.html');
await writeFile(out, html, 'utf8');

console.log(`✅ 单文件已生成：${out}`);
console.log(`   体积：${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
