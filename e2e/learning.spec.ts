import { expect, test, type Page } from '@playwright/test';
import { open, probes, tab, wire } from './helpers';

const next = (page: Page) => page.getByRole('button', { name: /^(Next step|See the debrief)$/ }).click();
const step = (page: Page, title: string) => expect(page.locator('#step-title')).toHaveText(title);

test('S1 can be finished with the keyboard alone, using lists instead of the 3D view', async ({ page }) => {
  await open(page, { webgl: false });
  const press = async (role: 'button' | 'tab' | 'switch', name: string | RegExp) => {
    await page.getByRole(role, { name }).focus();
    await page.keyboard.press('Enter');
  };
  const connect = async (a: string, b: string) => {
    await page.locator('#wire-from').focus();
    await page.keyboard.type(a);
    await page.keyboard.press('Tab');
    await page.keyboard.type(b);
    await press('button', 'Connect');
  };
  const forward = async () => {
    await press('tab', 'Task');
    await page.getByRole('button', { name: /^(Next step|See the debrief)$/ }).focus();
    await page.keyboard.press('Enter');
  };
  await press('button', /S1/);
  await step(page, 'Wire the negative side');
  await press('tab', 'Wiring');
  await connect('Battery (-)', 'Negative busbar stud 1');
  await connect('Negative busbar stud 2', 'Inverter BAT (-)');
  await forward();
  await press('tab', 'Wiring');
  await connect('Battery (+)', '125A DC breaker, battery');
  await connect('125A DC breaker, inverter', 'Inverter BAT (+)');
  await forward();
  await press('tab', 'Wiring');
  await connect('Battery BMS', 'Inverter BMS');
  await forward();

  await step(page, 'Predict: breaker off');
  await page.getByLabel(/Voltage across/).focus();
  await page.keyboard.type('0');
  await page.keyboard.press('Enter');
  await step(page, 'Now measure it');
  await probes(page, 'Volts DC', 'inv_bat_p', 'inv_bat_n');
  await expect(page.locator('.verdict')).toContainText('Close');
  await forward();
  await probes(page, 'Volts DC', 'dcbrk_line', 'inv_bat_n');
  await forward();
  await step(page, 'Switch on');
  await press('tab', 'Site');
  await press('switch', 'Battery breaker 125 A');
  await press('switch', 'Inverter power');
  await forward();
  await press('button', /A short anywhere after it/);
  await forward();
  await expect(page.getByText('S1 complete')).toBeVisible();
  await expect(page.locator('.results')).toContainText('100/100');
});

test('S7: the fault is not named until the learner has measured and named it', async ({ page }) => {
  await open(page, { webgl: false });
  await page.getByRole('button', { name: /S7/ }).click();
  await step(page, 'Gather evidence');
  await page.waitForTimeout(1500);
  await expect(page.locator('.alarms')).toBeHidden();
  await expect(page.locator('#page-task')).not.toContainText(/line and neutral (are )?swapped/i);

  await probes(page, 'Volts AC', 'db_l', 'db_pe');
  await probes(page, 'Volts AC', 'db_n', 'db_pe');
  await next(page);
  await page.getByRole('button', { name: /neutral is broken/ }).click();
  await expect(page.locator('.feedback')).toContainText('about 0 V');
  await page.getByRole('button', { name: 'Line and neutral are swapped' }).click();
  await expect(page.locator('.alarms')).toContainText('Line and neutral swapped');
  await next(page);

  await tab(page, 'Wiring');
  for (const n of [/Changeover output L to Distribution board N/, /Changeover output N to Distribution board L/]) await page.getByRole('button', { name: n }).click();
  await wire(page, 'ats_out_l', 'db_l');
  await wire(page, 'ats_out_n', 'db_n');
  await tab(page, 'Task');
  await next(page);
  await probes(page, 'Volts AC', 'db_n', 'db_pe');
  await next(page);
  await expect(page.getByText('S7 complete')).toBeVisible();
  await expect(page.locator('.results')).toContainText('92/100');
});

test('hints open one tier at a time and cost points', async ({ page }) => {
  await open(page, { webgl: false });
  await page.getByRole('button', { name: /S3/ }).click();
  await page.getByLabel(/String voltage/).fill('166');
  await page.keyboard.press('Enter');
  for (let k = 1; k <= 4; k++) {
    await page.getByRole('button', { name: /hint/i }).click();
    await expect(page.locator('.hints ol li')).toHaveCount(k);
  }
  await expect(page.getByRole('button', { name: /hint/i })).toHaveCount(0);
  await expect(page.locator('.hints .pair')).toHaveCount(1);
});

test('a battery short without a breaker stops the simulation, explains why, and can be cleared', async ({ page }) => {
  await open(page, { webgl: false });
  await tab(page, 'Wiring');
  await wire(page, 'bat_p', 'bat_n');
  await expect(page.locator('.alarms')).toContainText('Danger');
  await expect(page.locator('.alarms')).toContainText('no overcurrent protection');
  await expect(page.locator('.display')).toContainText('Stopped');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Restart simulation' }).click();
  await expect(page.locator('.alarms')).toBeHidden();
});

test('a severe surge spends the cartridge, which can be replaced', async ({ page }) => {
  await open(page, { webgl: false });
  await tab(page, 'Wiring');
  await page.getByRole('button', { name: 'Complete build' }).click();
  await tab(page, 'Site');
  // With the breaker open the surge cannot reach the protector behind it.
  await page.getByRole('switch', { name: 'Grid breaker 20 A' }).click();
  await page.getByLabel('Strength').selectOption('severe');
  await page.getByRole('button', { name: 'Send surge' }).click();
  await expect(page.getByText('Cartridge used up.')).toBeVisible();
  await page.getByRole('button', { name: 'Fit new cartridge' }).click();
  await expect(page.getByText('Cartridge healthy.')).toBeVisible();
});
