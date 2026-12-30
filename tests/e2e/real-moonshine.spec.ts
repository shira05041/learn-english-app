import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test.skip(!existsSync(join(import.meta.dirname, '../../public/models/moonshine-tiny/config.json')), 'needs "npm run setup-speech"');

test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      // A second of silence, "Hello!" in the voice of the bear, and silence.
      `--use-file-for-fake-audio-capture=${join(import.meta.dirname, 'hello.wav')}`,
    ],
  },
});

test('the real Moonshine model hears a short word', async ({ page }) => {
  await page.goto('/?silent&lowgraphics');
  await page.locator('.mission .play').first().click();
  const [a, b] = (await page.getByTestId('gate-question').textContent())!.split('×').map(Number);
  await page.locator('#gate-answer').fill(String(a! * b!));
  await page.getByRole('button', { name: 'אישור המיקרופון' }).click();

  await expect(page.locator('.game')).toHaveAttribute('data-status', 'awaiting_input');
  await page.locator('.mic').click();
  await expect(page.locator('.goal')).toContainText('לבקש תפוח', { timeout: 20_000 });
});
