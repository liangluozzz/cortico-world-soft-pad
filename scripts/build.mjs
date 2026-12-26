import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const strip = (src) => stripTypeScriptTypes(src, { mode: 'strip' });

const patchesSrc = readFileSync(join(root, 'src', 'patches.ts'), 'utf8');
const worldSrc = readFileSync(join(root, 'src', 'world.ts'), 'utf8');
const indexSrc = readFileSync(join(root, 'src', 'index.ts'), 'utf8');

const stripLocalImportsAndExports = (code) =>
  code
    .replace(/^import\s+\{[^}]*\}\s+from\s+['"]\.\/(?:patches|world)\.ts['"];?\s*$/gm, '')
    .replace(/^import\s+type\s+\{[^}]*\}\s+from\s+['"]\.\/(?:patches|world)\.ts['"];?\s*$/gm, '')
    .replace(/^export\s+(?=(const|let|var|function|class)\b)/gm, '')
    .replace(/^export\s+type\s+[\s\S]*?$/gm, '');

const hoistNodeImports = (code) => {
  const imports = [];
  const body = code.replace(/^import\s+\{[^}]*\}\s+from\s+['"]node:[^'"]+['"];?\s*$/gm, (line) => {
    imports.push(line.trim());
    return '';
  });
  return { imports, body };
};

const p = hoistNodeImports(stripLocalImportsAndExports(strip(patchesSrc)));
const w = hoistNodeImports(stripLocalImportsAndExports(strip(worldSrc)));
const i = hoistNodeImports(stripLocalImportsAndExports(strip(indexSrc)));

const out = join(root, 'dist', 'index.js');
mkdirSync(dirname(out), { recursive: true });
const bundle = [
  '// Built from src/{patches,world,index}.ts (cortico-world-soft-pad)',
  ...new Set([...p.imports, ...w.imports, ...i.imports]),
  p.body.trim(),
  w.body.trim(),
  i.body.trim(),
].join('\n\n') + '\n';

writeFileSync(out, bundle, 'utf8');
console.log('Built', out, 'bytes:', bundle.length);
