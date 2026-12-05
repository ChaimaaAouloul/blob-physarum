// Builds dist/blob.html: the whole app as a single self-contained HTML file
// (CSS + every ES module inlined). Handy for hosts that want one file.
// Usage: node scripts/bundle.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

// Dependency order: leaves first.
const modules = ['js/shaders.js', 'js/presets.js', 'js/ui.js', 'js/recorder.js', 'js/sim.js', 'js/main.js'];

const js = modules.map((file) => {
  const src = read(file)
    .replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '') // drop imports (multi-line too)
    .replace(/^export\s+\{[^}]*\};?\s*$/gm, '')                     // drop re-export lists
    .replace(/^export\s+(?=const|function|class|let)/gm, '');        // keep declarations
  return `// ---- ${file} ----\n${src}`;
}).join('\n');

let html = read('index.html')
  .replace(/<link rel="stylesheet" href="css\/style.css">/, () => `<style>\n${read('css/style.css')}\n</style>`)
  .replace(/<script type="module" src="js\/main.js"><\/script>/, () => `<script type="module">\n${js}\n</script>`);

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/blob.html'), html);
console.log(`dist/blob.html  ${(html.length / 1024).toFixed(1)} KB`);
