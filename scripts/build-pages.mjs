import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(root, 'site');
const mobileDist = path.join(root, 'apps', 'mobile', 'dist');
const anatomyDist = path.join(root, 'apps', 'anatomy-viewer', 'dist');
const LIGHT_BG = '#F4F6EE';
const DARK_BG = '#080B08';

// O export "single" do Expo não usa app/+html.tsx; injetamos aqui o tema do navegador
// (cor acima/abaixo do app, theme-color, safe-area) no HTML gerado do app e no 404.
function enhanceMobileHtml(html) {
  const head = [
    `<meta name="theme-color" content="${LIGHT_BG}" media="(prefers-color-scheme: light)" />`,
    `<meta name="theme-color" content="${DARK_BG}" media="(prefers-color-scheme: dark)" />`,
    '<meta name="color-scheme" content="light dark" />',
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    '<meta name="mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-title" content="VETOR" />',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default" />',
    `<style id="vetor-browser-bg">html,body{background-color:${LIGHT_BG};overscroll-behavior-y:none;}html{-webkit-text-size-adjust:100%;}#root{background-color:${LIGHT_BG};}@media (prefers-color-scheme: dark){html,body,#root{background-color:${DARK_BG};}}</style>`,
  ].join('\n    ');
  return html
    .replace('<html lang="en">', '<html lang="pt-BR">')
    .replace('initial-scale=1, shrink-to-fit=no', 'initial-scale=1, viewport-fit=cover, shrink-to-fit=no')
    .replace('<title>VETOR</title>', '<title>VETOR — Seu treino, no seu ritmo</title>')
    .replace('</head>', `  ${head}\n  </head>`);
}

async function main() {
  const mobileIndex = await readFile(path.join(mobileDist, 'index.html'), 'utf8').catch(() => null);
  if (!mobileIndex) {
    console.error('apps/mobile/dist/index.html não encontrado. Rode primeiro: EXPO_BASE_URL=/Gynm/app npm run build:web -w @vetor/mobile');
    process.exit(1);
  }
  if (!mobileIndex.includes('/Gynm/app/_expo/') && !mobileIndex.includes('./_expo/')) {
    console.warn('Aviso: apps/mobile/dist/index.html não parece ter sido exportado com EXPO_BASE_URL=/Gynm/app (os assets podem não carregar no GitHub Pages).');
  }
  await readFile(path.join(anatomyDist, 'index.html'), 'utf8').catch(() => {
    console.error('apps/anatomy-viewer/dist/index.html não encontrado. Rode primeiro: npm run build -w @vetor/anatomy-viewer');
    process.exit(1);
  });

  await rm(site, { recursive: true, force: true });
  await mkdir(site, { recursive: true });
  await cp(mobileDist, path.join(site, 'app'), { recursive: true });
  await cp(anatomyDist, path.join(site, 'anatomia'), { recursive: true });
  const enhanced = enhanceMobileHtml(mobileIndex);
  await writeFile(path.join(site, 'app', 'index.html'), enhanced, 'utf8');
  // Fallback de SPA: rotas profundas do Expo Router (/Gynm/app/inicio etc.) caem no 404 do Pages,
  // que precisa servir o mesmo index.html do app (os assets usam caminho absoluto /Gynm/app/...).
  await writeFile(path.join(site, '404.html'), enhanced, 'utf8');
  await cp(path.join(root, 'scripts', 'pages-index.html'), path.join(site, 'index.html'));
  await writeFile(path.join(site, '.nojekyll'), '', 'utf8');
  console.log(`Site do GitHub Pages montado em ${site}`);
  console.log('- /            → página inicial');
  console.log('- /app/        → app do aluno (Expo web, base /Gynm/app)');
  console.log('- /anatomia/   → visualizador 3D');
}

main().catch((error) => { console.error(error); process.exit(1); });
