import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const FAKE = join(import.meta.dirname, 'fake-moonshine');

test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${join(FAKE, 'voice.wav')}`,
    ],
  },
});

test('speaking into the microphone with Moonshine, without contacting other sites', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.context().on('request', (request) => {
    if (!request.url().startsWith(baseURL!) && /^https?:/.test(request.url())) outside.push(request.url());
  });
  await page.context().route('**/models/moonshine-tiny/**', (route) =>
    route.fulfill({ path: join(FAKE, new URL(route.request().url()).pathname.split('/moonshine-tiny/')[1]!) }),
  );

  await page.goto('/?silent&lowgraphics');
  await page.locator('.mission .play').first().click();
  await expect(page.locator('dialog')).toContainText('לא נשלח לשום מקום');
  const [a, b] = (await page.getByTestId('gate-question').textContent())!.split('×').map(Number);
  await page.locator('#gate-answer').fill(String(a! * b!));
  await page.getByRole('button', { name: 'אישור המיקרופון' }).click();

  await expect(page.locator('.game')).toHaveAttribute('data-status', 'awaiting_input');
  await page.locator('.mic').click();
  await expect(page.locator('.game')).toHaveAttribute('data-status', 'listening');
  await expect(page.locator('.mic')).toHaveClass(/metered/);
  // The model hears "hello", which is what the first turn asks for.
  await expect(page.locator('.goal')).toContainText('לבקש תפוח', { timeout: 20_000 });
  await expect(page.locator('.choice')).toHaveCount(0);
  expect(outside).toEqual([]);
});
