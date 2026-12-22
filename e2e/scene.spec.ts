import { expect, test } from '@playwright/test';
import { WIREABLE_TERMINALS } from '../src/engine/system/catalogue';
import { at, click3d, digits, open, tab, terminal } from './helpers';

test('the engine runs in a worker and the page loads without errors', async ({ page }) => {
  const errors = await open(page);
  expect(await page.evaluate(() => window.__site.inWorker)).toBe(true);
  await expect(page.locator('canvas')).toBeVisible();
  expect(errors).toEqual([]);
});

test('mouse: wire the battery, close the breaker and measure it, all in the 3D view', async ({ page }) => {
  await open(page);
  for (const [a, b] of [['bat_n', 'nbus_1'], ['nbus_2', 'inv_bat_n'], ['bat_p', 'dcbrk_line'], ['dcbrk_load', 'inv_bat_p']]) {
    await click3d(page, terminal(a));
    await expect(page.locator('.caption')).toContainText('Now the other end');
    await click3d(page, terminal(b));
  }
  await tab(page, 'Wiring');
  await expect(page.locator('.wires li')).toHaveCount(4);

  await page.getByRole('radio', { name: 'Place the red meter probe' }).check();
  await click3d(page, terminal('inv_bat_p'));
  await click3d(page, terminal('inv_bat_n'));
  await expect.poll(() => digits(page)).toBeLessThan(1);
  await click3d(page, { kind: 'switch', key: 'dcBreaker' });
  await expect.poll(() => digits(page)).toBeGreaterThan(50);
});

test('mouse: line can be landed on neutral, because L, N and PE are separate studs', async ({ page }) => {
  await open(page);
  await click3d(page, terminal('gmcb_out_l'));
  await click3d(page, terminal('inv_grid_n'));
  await tab(page, 'Wiring');
  await expect(page.locator('.wires li')).toContainText('Grid breaker out L');
  await expect(page.locator('.wires li')).toContainText('Inverter GRID N');
});

test('mouse: a cable can be picked in the 3D view and removed', async ({ page }) => {
  await open(page);
  await click3d(page, terminal('bat_n'));
  await click3d(page, terminal('nbus_1'));
  await page.locator('.caption').getByRole('button', { name: 'Close' }).click();
  const p = await at(page, { kind: 'wire', id: 's1' });
  await page.mouse.click(p.x, p.y);
  await page.locator('.caption').getByRole('button', { name: 'Remove' }).click();
  await tab(page, 'Wiring');
  await expect(page.locator('.wires li')).toHaveCount(0);
});

const HOME: Record<string, string> = { distribution_board: 'living', m1: 'canopy', m2: 'canopy', m3: 'canopy', m4: 'canopy', combiner: 'canopy' };
const inView = (view: string) => WIREABLE_TERMINALS.filter((x) => (HOME[x.component] ?? 'control') === view);
const wall = inView('control');
for (const [name, view, list] of [
  ['control room, first half', 'control', wall.slice(0, wall.length / 2)], ['control room, second half', 'control', wall.slice(wall.length / 2)],
  ['living room', 'living', inView('living')], ['array and combiner', 'canopy', inView('canopy')], ['combiner from the drive', 'carport', WIREABLE_TERMINALS.filter((x) => x.component === 'combiner')],
] as const) {
  test(`mouse: every terminal can be hit, ${name}`, async ({ page }) => {
    await open(page);
    await page.getByLabel('View', { exact: true }).selectOption(view);
    const missed: string[] = [];
    for (const t of list) {
      await click3d(page, terminal(t.id));
      const text = (await page.locator('.caption').textContent()) ?? '';
      if (!text.includes(`${t.label}. Now`)) missed.push(`${t.id}: ${text}`);
      await page.keyboard.press('Escape');
    }
    expect(missed).toEqual([]);
  });
}

test('keyboard: wire two terminals and flip a switch inside the 3D view', async ({ page }) => {
  await open(page);
  await page.locator('.canvas').focus();
  const name = page.locator('.caption .cursor-name');
  const goTo = async (text: string, key = 'ArrowRight') => {
    for (let k = 0; k < 30; k++) {
      await page.keyboard.press(key);
      if ((await name.textContent())?.startsWith(text)) return;
    }
    throw new Error(`${text} not reached`);
  };
  await goTo('Battery (+)');
  await page.keyboard.press('Enter');
  await goTo('125A DC breaker, battery side');
  await page.keyboard.press('Enter');
  await expect(page.locator('#live')).toHaveText('Joined Battery (+) to 125A DC breaker, battery side');
  await goTo('Battery breaker 125 A', 'ArrowLeft');
  await page.keyboard.press('Enter');
  await tab(page, 'Site');
  await expect(page.getByRole('switch', { name: 'Battery breaker 125 A' })).toBeChecked();
});
