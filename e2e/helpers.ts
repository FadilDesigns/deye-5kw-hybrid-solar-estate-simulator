import { expect, type Page } from '@playwright/test';
import type { Target } from '../src/scene3d';

interface Hook {
  locate(t: Target): { x: number; y: number; visible: boolean } | null;
  settled(): boolean;
  inWorker: boolean;
}
declare global {
  interface Window { __site: Hook }
}

/** Open a page. Without the 3D view it loads much faster, for tests that do not look at it. */
export async function open(page: Page, o: { path?: string; webgl?: boolean } = {}): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (o.webgl === false) {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return /webgl/.test(type) ? null : (real as (...a: unknown[]) => unknown).call(this, type, ...rest);
      } as typeof real;
    });
  }
  await page.goto(o.path ?? '');
  await page.waitForFunction(() => window.__site, null, { timeout: 60_000 });
  return errors;
}

/** Page position of something in the 3D view, once the camera stands still. */
export async function at(page: Page, t: Target) {
  await page.waitForFunction(() => window.__site.settled());
  const p = await page.evaluate((target) => window.__site.locate(target), t);
  expect(p?.visible, `${JSON.stringify(t)} is in sight`).toBe(true);
  return p!;
}
/** A real mouse click on it. */
export async function click3d(page: Page, t: Target) {
  const p = await at(page, t);
  await page.mouse.click(p.x, p.y);
}
export const terminal = (id: string): Target => ({ kind: 'terminal', id });

export async function wire(page: Page, a: string, b: string) {
  await page.locator('#wire-from').selectOption(a);
  await page.locator('#wire-to').selectOption(b);
  await page.getByRole('button', { name: 'Connect' }).click();
}
export const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();
export async function probes(page: Page, mode: string, red: string, black: string) {
  await page.getByRole('radio', { name: mode }).check();
  await page.getByLabel('Red probe terminal').selectOption(red);
  await page.getByLabel('Black probe terminal').selectOption(black);
}
export const digits = async (page: Page) => Number(await page.locator('.lcd .digits').textContent());
