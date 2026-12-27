import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:5174';
const results = [];
function check(name, ok, detail = '') { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); }

const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 900, height: 760 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

try {
  await page.goto(`${base}/?embedded=1&slug=biceps&side=left&name=B%C3%ADceps`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForSelector('.anatomy-app[data-ready="1"]', { timeout: 90_000 });
  check('Modelo GLB carregado (data-ready=1)', true);
  check('WebGL disponível', (await page.getAttribute('.anatomy-app', 'data-webgl')) === '1');
  check('Destaque por slug/side: bíceps esquerdo', (await page.getAttribute('.anatomy-app', 'data-highlight')) === 'upper_arm_muscles_l', `highlight=${await page.getAttribute('.anatomy-app', 'data-highlight')}`);

  const canvas = page.locator('.oa3d-canvas canvas').first();
  const box = await canvas.boundingBox();
  check('Canvas do modelo presente', Boolean(box && box.width > 200 && box.height > 200), box ? `${Math.round(box.width)}x${Math.round(box.height)}` : 'sem canvas');

  // Rotação por arraste: o handle do arco de rotação deve mudar de posição.
  const handle = page.locator('.oa3d-rotate-handle').first();
  const before = await handle.boundingBox();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5 + 160, box.y + box.height * 0.5, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  const after = await handle.boundingBox();
  check('Rotação 360° por arraste altera a câmera', Boolean(before && after && Math.abs(after.x - before.x) > 4), before && after ? `handle x ${Math.round(before.x)} → ${Math.round(after.x)}` : '');

  // Zoom pelos controles do visualizador.
  const shotBeforeZoom = await canvas.screenshot();
  await page.locator('.oa3d-zoom-in').click();
  await page.waitForTimeout(500);
  await page.locator('.oa3d-zoom-in').click();
  await page.waitForTimeout(700);
  const shotAfterZoom = await canvas.screenshot();
  check('Zoom pelos controles altera a visualização', Buffer.compare(shotBeforeZoom, shotAfterZoom) !== 0);

  // Seleção de estrutura por toque/clique no modelo.
  let selectedKey = '';
  const points = [[0.5, 0.55], [0.5, 0.42], [0.46, 0.5], [0.55, 0.62], [0.5, 0.3], [0.42, 0.65]];
  for (const [fx, fy] of points) {
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await page.waitForTimeout(450);
    selectedKey = (await page.getAttribute('.anatomy-app', 'data-selected-key')) ?? '';
    if (selectedKey) break;
  }
  check('Clique no modelo seleciona uma estrutura', Boolean(selectedKey), selectedKey);
  const activeHighlight = (await page.getAttribute('.anatomy-app', 'data-highlight-active')) ?? '';
  check('Estrutura clicada permanece em destaque no modelo', activeHighlight.split(',').includes(selectedKey), activeHighlight);
  if (process.env.ANATOMY_EVIDENCE) await page.screenshot({ path: process.env.ANATOMY_EVIDENCE, fullPage: false });

  // Outro grupo: peitoral destaca os dois lados corretamente.
  await page.goto(`${base}/?embedded=1&slug=peitoral&name=Peitoral`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.anatomy-app[data-ready="1"]', { timeout: 90_000 });
  const chest = await page.getAttribute('.anatomy-app', 'data-highlight');
  check('Destaque por slug: peitoral (lado esquerdo + direito)', chest === 'chest_muscles_l,chest_muscles_r', `highlight=${chest}`);

  await page.goto(`${base}/?embedded=1&slug=costado`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.anatomy-app[data-ready="1"]', { timeout: 90_000 });
  check('Slug desconhecido não destaca estrutura errada', (await page.getAttribute('.anatomy-app', 'data-highlight')) === '');

  check('Sem erros de console/página', errors.length === 0, errors.slice(0, 2).join(' | '));
} catch (error) {
  check('Execução do verificador', false, error instanceof Error ? error.message : String(error));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} verificações aprovadas.`);
process.exit(failed.length ? 1 : 0);
