import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEMES, TOKEN_CSS_VARS, themeToCssVars, typography, spacing, radii } from '../packages/design-tokens/src/index.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lines = ['/* Gerado automaticamente a partir de @vetor/design-tokens. Não edite manualmente. */'];
for (const [id, def] of Object.entries(THEMES)) {
  for (const mode of ['light', 'dark']) {
    const vars = themeToCssVars(def[mode]);
    lines.push(`[data-theme="${id}"][data-mode="${mode}"] {`);
    for (const [key, value] of Object.entries(vars)) lines.push(`  ${key}: ${value};`);
    lines.push('}');
  }
}
lines.push(`:root {`);
lines.push(`  --font-display: ${typography.display};`);
lines.push(`  --font-body: ${typography.body};`);
lines.push(`  --font-mono: ${typography.mono};`);
for (const [k, v] of Object.entries(spacing)) lines.push(`  --space-${k}: ${v}px;`);
for (const [k, v] of Object.entries(radii)) lines.push(`  --radius-${k}: ${v}px;`);
lines.push('}');
const defaults = themeToCssVars(THEMES.vetor.light);
lines.push(':root {');
for (const [key, value] of Object.entries(defaults)) lines.push(`  ${key}: ${value};`);
lines.push('}');
await writeFile(path.join(root, 'apps/admin/app/tokens.generated.css'), lines.join('\n'), 'utf8');
console.log(`tokens.generated.css: ${lines.length} linhas`);
