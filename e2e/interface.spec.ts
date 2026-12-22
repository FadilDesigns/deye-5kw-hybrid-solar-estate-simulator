import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { open, tab, wire } from './helpers';

const audit = async (page: Page, state: string) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${state}: ${v.id} on ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`)).toEqual([]);
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`accessibility audit, 3D page, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page, { webgl: false });
    await audit(page, 'home');
    await tab(page, 'Wiring');
    await page.getByRole('button', { name: 'Complete build' }).click();
    await wire(page, 'bat_p', 'bat_n');
    await expect(page.locator('.alarms')).toContainText('Danger');
    await audit(page, 'wiring with a danger');
    await tab(page, 'Site');
    await audit(page, 'site');
    await tab(page, 'Task');
    await page.getByRole('button', { name: /S2/ }).click();
    await page.getByLabel(/Voltage across/).fill('90');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /hint/i }).click();
    await audit(page, 'scenario');
  });
  test(`accessibility audit, lab, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await open(page, { path: 'lab.html' });
    await page.getByRole('button', { name: 'Complete build' }).click();
    await page.getByRole('button', { name: 'Trace string' }).click();
    await audit(page, 'lab');
  });
}

const SIZES = [
  ['desktop', 1440, 900], ['laptop', 1280, 720], ['small laptop', 1024, 700], ['tablet upright', 820, 1180], ['tablet on its side', 1180, 820],
  ['phone', 390, 844], ['small phone', 320, 640], ['phone on its side', 844, 390],
] as const;
for (const [name, width, height] of SIZES) {
  test(`layout: ${name} (${width} x ${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const path of ['', 'lab.html']) {
      await open(page, { path, webgl: false });
      const problems = await page.evaluate(async (is3d) => {
        const out: string[] = [];
        const label = (e: Element) => `${e.tagName} ${e.getAttribute('aria-label') ?? e.textContent?.trim().slice(0, 30)}`;
        if (document.documentElement.scrollWidth > innerWidth) out.push(`page scrolls sideways: ${document.documentElement.scrollWidth}`);
        const pages = is3d ? [...document.querySelectorAll<HTMLElement>('[role=tab]')].filter((t) => t.offsetParent) : [document.body];
        for (const p of pages) {
          if (is3d) p.click();
          await new Promise((r) => setTimeout(r, 100));
          for (const e of document.querySelectorAll<HTMLElement>('button, select, input, a.btn, summary, .segments label')) {
            if (!e.checkVisibility() || e.closest('dialog') || e.matches('.segments input') || e.closest('.sr')) continue;
            const r = e.getBoundingClientRect();
            const min = e.matches('.alarm summary') ? 24 : 44;
            if (r.height < min - 0.5 || r.width < min - 0.5) out.push(`small target ${Math.round(r.width)}x${Math.round(r.height)}: ${label(e)}`);
            if (r.right > innerWidth + 1 || r.left < -1) out.push(`cut off: ${label(e)}`);
          }
          for (const e of document.querySelectorAll<HTMLElement>('body *')) {
            if (e.childElementCount || !e.textContent?.trim() || !e.checkVisibility()) continue;
            const size = parseFloat(getComputedStyle(e).fontSize);
            if (size < 13) out.push(`type ${size}px: ${label(e)}`);
          }
        }
        if (is3d) {
          // Every reading is on screen and nothing lies on top of it.
          const wanted = ['.display', '.mimic', '.lcd'].map((s) => document.querySelector(s)!).filter((e) => !e.closest('.page'));
          const strip = document.querySelector('.strip')!;
          if (strip.checkVisibility()) wanted.push(strip);
          if (!wanted.length) out.push('no readings on screen');
          for (const e of wanted) {
            const r = e.getBoundingClientRect();
            for (const [x, y] of [[r.left + 4, r.top + 4], [r.right - 4, r.bottom - 4], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]]) {
              const top = document.elementFromPoint(x, y);
              if (!top || !(e.contains(top) || top.contains(e))) out.push(`${e.className} covered or off screen at ${Math.round(x)},${Math.round(y)}`);
            }
            if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.push(`${e.className} overflows`);
          }
        }
        return [...new Set(out)];
      }, path === '');
      expect(problems).toEqual([]);
    }
  });
}

test('without WebGL the page says so and stays usable', async ({ page }) => {
  await open(page, { webgl: false });
  await expect(page.getByText('The 3D view cannot start here')).toBeVisible();
  await tab(page, 'Wiring');
  await wire(page, 'bat_n', 'nbus_1');
  await expect(page.locator('.wires li')).toHaveCount(1);
});

test('the theme button overrides the system setting and is remembered', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, { webgl: false });
  await page.getByRole('button', { name: 'Light or dark' }).first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
