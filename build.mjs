// Baut eine einzelne HTML-Datei: node build.mjs -> dist/raummass.html
import { readFileSync as r, writeFileSync, mkdirSync } from 'node:fs';
let h = r('index.html', 'utf8');
h = h.replace(/<link rel="stylesheet" href="style\.css[^"]*">/, () => `<style>\n${r('style.css', 'utf8')}</style>`)
  .replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>\n/g, '')
  .replace('href="icon.svg"', () => `href="data:image/svg+xml,${encodeURIComponent(r('icon.svg', 'utf8').trim())}"`)
  .replace(/<script src="(js\/[^"?]+)[^"]*"><\/script>/g, (_, f) => `<script>\n${r(f, 'utf8')}</script>`).replace('<script>', '<script>window.RM_SINGLE=1</script>\n<script>');
mkdirSync('dist', { recursive: true }); writeFileSync('dist/raummass.html', h);
