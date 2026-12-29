import { expect, test, type Page } from '@playwright/test';

// Low graphics: machines without a graphics card, such as the CI servers, draw the full scene very slowly.
const HOME = '/?stt=mock&silent&lowgraphics';

async function passGate(page: Page, button: string) {
  const question = await page.getByTestId('gate-question').textContent();
  const [a, b] = question!.split('×').map(Number);
  await page.locator('#gate-answer').fill(String(a! * b!));
  await page.getByRole('button', { name: button }).click();
}

/** By keyboard, since a pin may sit anywhere over the city. */
async function choosePlace(page: Page, name: string) {
  await expect(page.locator('.map')).not.toHaveClass(/loading/, { timeout: 15_000 });
  await page.getByRole('button', { name: new RegExp(`^${name},`) }).press('Enter');
  await expect(page.locator('.panel h2')).toHaveText(name);
}

async function startMission(page: Page, title: string) {
  await choosePlace(page, 'חנות הפירות');
  await page.locator('.mission', { hasText: title }).locator('.play').click();
}

async function say(page: Page, text: string) {
  await expect(page.locator('.game')).toHaveAttribute('data-status', 'awaiting_input', { timeout: 10_000 });
  await page.locator('.mic').click();
  const input = page.getByLabel('mock speech');
  await input.fill(text);
  await input.press('Enter');
}

async function goalIs(page: Page, text: string) {
  await expect(page.locator('.goal')).toContainText(text, { timeout: 10_000 });
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

test('a whole mission by speaking, saved after a reload', async ({ page }) => {
  await page.goto(HOME);
  await expect(page.locator('.mission .play').nth(1)).toBeDisabled();
  await startMission(page, 'קונים תפוח');

  await page.locator('#gate-answer').fill('1');
  await page.getByRole('button', { name: 'אישור המיקרופון' }).click();
  await expect(page.getByRole('alert')).toContainText('לא נכונה');
  await passGate(page, 'אישור המיקרופון');

  await say(page, 'Hello!');
  await goalIs(page, 'לבקש תפוח');
  await say(page, 'Can I have an apple, please?');
  await goalIs(page, 'אדום');
  await say(page, 'a red one');
  await goalIs(page, 'תודה');
  await say(page, 'Thank you!');

  await expect(page.locator('.reward')).toContainText('תפוח זהב', { timeout: 10_000 });
  await expect(page.locator('.reward .star.on')).toHaveCount(3);
  await page.getByRole('button', { name: 'להמשיך' }).click();
  // Back on the map, the next mission opens in front of the child.
  await expect(page.locator('.mission.opened')).toContainText('קונים בננות');

  await page.reload();
  await expect(page.locator('.topbar')).toContainText('10');
  await expect(page.locator('.mission .play').nth(1)).toBeEnabled();
  await expect(page.locator('.mission .play').nth(2)).toBeDisabled();
  // Consent is remembered.
  await startMission(page, 'קונים בננות');
  await expect(page.locator('.game')).toBeVisible();
});

test('choosing places in the city', async ({ page }) => {
  await page.goto(HOME);
  // The map opens at the place of the next mission.
  await expect(page.locator('.panel h2')).toHaveText('חנות הפירות');
  await expect(page.locator('.mission')).toHaveCount(3);

  await choosePlace(page, 'הספרייה');
  await expect(page.locator('.panel .closed')).toContainText('בקרוב');
  await expect(page.locator('.mission')).toHaveCount(0);

  await choosePlace(page, 'חנות הפירות');
  await expect(page.locator('.mission .play').nth(2)).toBeDisabled();
  await page.locator('.mission .play').first().click();
  await expect(page.locator('dialog')).toBeVisible();
});

test('help grows with every failure, up to picking an answer', async ({ page }) => {
  await page.goto(HOME);
  await startMission(page, 'קונים תפוח');
  await passGate(page, 'אישור המיקרופון');
  const help = page.locator('.help');

  await say(page, '');
  await expect(page.locator('.game')).toHaveAttribute('data-status', 'awaiting_input');
  await expect(help).toBeEmpty();

  await say(page, 'banana');
  await expect(help).toContainText('אפשר להגיד שלום באנגלית');
  await say(page, 'banana');
  await expect(help.locator('.listen')).toBeVisible();
  await say(page, 'banana');
  await expect(help.locator('.model')).toHaveText('Hello!');
  await expect(help.locator('.choice')).toHaveCount(0);
  await say(page, 'banana');
  await expect(help.locator('.choice')).toHaveCount(3);

  await help.getByRole('button', { name: 'Goodbye!' }).click();
  await help.getByRole('button', { name: 'Hello!' }).click();
  await goalIs(page, 'לבקש תפוח');
  await expect(help).toBeEmpty();

  // The parents' area shows what was logged, and the export holds it.
  await page.getByRole('button', { name: 'חזרה למפה' }).click();
  await page.getByRole('button', { name: 'להורים' }).click();
  await passGate(page, 'כניסה');
  await expect(page.locator('.words')).toContainText('hello');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /ייצוא/ }).click()]);
  const stream = await download.createReadStream();
  let text = '';
  for await (const chunk of stream) text += String(chunk);
  const records = JSON.parse(text) as { outcome: string; reason: string; transcript: string }[];
  expect(records).toHaveLength(7);
  expect(records[0]).toMatchObject({ outcome: 'fail', reason: 'empty' });
  expect(records[1]).toMatchObject({ outcome: 'fail', reason: 'missing_word', transcript: 'banana' });
});

test('a network fault offers choices without costing stars', async ({ page }) => {
  await page.goto(HOME);
  await startMission(page, 'קונים תפוח');
  await passGate(page, 'אישור המיקרופון');
  await say(page, '!network');
  await expect(page.locator('.choice')).toHaveCount(3);
  await page.getByRole('button', { name: 'Hello!' }).click();
  await goalIs(page, 'לבקש תפוח');
  await expect(page.locator('.choice')).toHaveCount(0);
  await say(page, 'apple');
  await goalIs(page, 'אדום');
  await say(page, 'red');
  await goalIs(page, 'תודה');
  await say(page, 'thanks');
  await expect(page.locator('.reward .star.on')).toHaveCount(3, { timeout: 10_000 });
});

test('playing without the microphone when the parent declines', async ({ page }) => {
  await page.goto(HOME);
  await startMission(page, 'קונים תפוח');
  await page.getByRole('button', { name: 'לשחק בלי מיקרופון' }).click();
  await expect(page.locator('.mic')).toBeHidden();
  await page.getByRole('button', { name: 'Hello!' }).click();
  await goalIs(page, 'לבקש תפוח');
  await expect(page.locator('.choice')).toHaveCount(3);
});
