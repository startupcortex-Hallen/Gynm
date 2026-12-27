import { test, expect } from '@playwright/test';

const VIEWER = 'http://localhost:5174';

test.use({
  launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  viewport: { width: 900, height: 760 },
});
test.describe.configure({ mode: 'serial' });

test('visualizador 3D: carrega o GLB, destaca o grupo, gira, aplica zoom e seleciona estrutura', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(`${VIEWER}/?embedded=1&slug=biceps&side=left&name=B%C3%ADceps`, { waitUntil: 'domcontentloaded' });
  const app = page.locator('.anatomy-app');
  await expect(app).toHaveAttribute('data-ready', '1', { timeout: 90_000 });
  await expect(app).toHaveAttribute('data-webgl', '1');
  await expect(app).toHaveAttribute('data-highlight', 'upper_arm_muscles_l');

  const canvas = page.locator('.oa3d-canvas canvas').first();
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box && box.width > 200 && box.height > 200).toBeTruthy();

  const handle = page.locator('.oa3d-rotate-handle').first();
  const before = await handle.boundingBox();
  await page.mouse.move(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width * 0.5 + 160, box!.y + box!.height * 0.5, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await handle.boundingBox())!.x - before!.x), { timeout: 10_000 }).toBeGreaterThan(4);

  const beforeZoom = await canvas.screenshot();
  await page.locator('.oa3d-zoom-in').click();
  await page.waitForTimeout(250);
  await page.locator('.oa3d-zoom-in').click();
  await expect.poll(async () => Buffer.compare(beforeZoom, await canvas.screenshot()) !== 0, { timeout: 10_000 }).toBe(true);

  for (const [fx, fy] of [[0.5, 0.55], [0.5, 0.42], [0.46, 0.5], [0.55, 0.62], [0.5, 0.3]]) {
    await page.mouse.click(box!.x + box!.width * fx, box!.y + box!.height * fy);
    await page.waitForTimeout(400);
    if ((await app.getAttribute('data-selected-key')) !== '') break;
  }
  const selectedKey = await app.getAttribute('data-selected-key');
  expect(selectedKey).not.toBe('');
  const activeHighlight = (await app.getAttribute('data-highlight-active')) ?? '';
  expect(activeHighlight.split(',')).toContain(selectedKey);
  expect(errors).toEqual([]);
});

test('visualizador 3D em tela de celular: corpo centralizado, sem overflow e palco ampliado', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 780 });
  await page.goto(`${VIEWER}/?embedded=1&slug=peitoral&name=Peitoral`, { waitUntil: 'domcontentloaded' });
  const app = page.locator('.anatomy-app');
  await expect(app).toHaveAttribute('data-ready', '1', { timeout: 90_000 });
  const metrics = await page.evaluate(() => {
    const stage = document.querySelector('.anatomy-stage')?.getBoundingClientRect();
    const canvas = document.querySelector('.oa3d-canvas')?.getBoundingClientRect();
    const canvasEl = document.querySelector('.oa3d-canvas canvas')?.getBoundingClientRect();
    return { vw: window.innerWidth, vh: window.innerHeight, scrollW: document.documentElement.scrollWidth, stage, canvas, canvasEl };
  });
  expect(metrics.scrollW).toBeLessThanOrEqual(metrics.vw + 1);
  expect(metrics.stage && metrics.canvas && metrics.canvasEl).toBeTruthy();
  const stageCenter = metrics.stage!.x + metrics.stage!.width / 2;
  const canvasCenter = metrics.canvas!.x + metrics.canvas!.width / 2;
  expect(Math.abs(stageCenter - canvasCenter)).toBeLessThanOrEqual(2);
  expect(metrics.canvas!.width).toBeLessThanOrEqual(metrics.vw);
  // O palco deve ocupar a maior parte da altura disponível da tela do celular.
  expect(metrics.stage!.height).toBeGreaterThan(metrics.vh * 0.62);
});

test('visualizador 3D: cada grupo muscular destaca apenas as regiões anatômicas correspondentes', async ({ page }) => {
  const cases: Array<[string, string, string]> = [
    ['peitoral', 'both', 'chest_muscles_l,chest_muscles_r'],
    ['peitoral', 'right', 'chest_muscles_r'],
    ['costas', 'both', 'back_muscles_l,back_muscles_r,trapezius_l,trapezius_r'],
    ['ombros', 'both', 'deltoid_l,deltoid_r,shoulder_muscles_l,shoulder_muscles_r'],
    ['triceps', 'left', 'upper_arm_muscles_l'],
    ['antebracos', 'both', 'forearm_muscles_l,forearm_muscles_r'],
    ['abdomen', 'both', 'abdominal_muscles'],
    ['quadriceps', 'both', 'quadriceps_l,quadriceps_r'],
    ['posterior-coxa', 'both', 'hamstrings_l,hamstrings_r'],
    ['gluteos', 'right', 'gluteal_r'],
    ['panturrilhas', 'both', 'calf_l,calf_r'],
    ['trapezio', 'both', 'trapezius_l,trapezius_r'],
    ['adutores', 'both', 'adductors_l,adductors_r'],
    ['abdutores', 'both', 'gluteal_l,gluteal_r'],
  ];
  for (const [slug, side, expected] of cases) {
    await page.goto(`${VIEWER}/?embedded=1&slug=${slug}&side=${side}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.anatomy-app')).toHaveAttribute('data-ready', '1', { timeout: 90_000 });
    await expect(page.locator('.anatomy-app')).toHaveAttribute('data-highlight', expected);
  }
  await page.goto(`${VIEWER}/?embedded=1&slug=desconhecido`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.anatomy-app')).toHaveAttribute('data-ready', '1', { timeout: 90_000 });
  await expect(page.locator('.anatomy-app')).toHaveAttribute('data-highlight', '');
});
