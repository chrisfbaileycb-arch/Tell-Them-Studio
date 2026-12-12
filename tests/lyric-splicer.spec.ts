import { test, expect } from '@playwright/test';
import {
  buildLyricOptionsPrompt,
  compileMasterLyrics,
  moveBlock,
  normalizeLyricOptions,
  type MasterBlock,
} from '../src/utils/lyricSplicer';

const handle = () => `@ls_${Math.random().toString(36).slice(2, 10)}`;
const PREMISE = 'My neighbors are a pain in the ass and the moon is red tonight, so the next-door neighbor must be a witch';

const option = (n: number, angle: string) => ({
  angle,
  title: `Red Moon Take ${n}`,
  sections: {
    verse_1: `Option ${n} verse one line one\nOption ${n} verse one line two\nOption ${n} verse one line three\nOption ${n} verse one line four`,
    chorus: `Option ${n} chorus, the moon is red\nOption ${n} chorus, a spell instead\nOption ${n} chorus, over the fence\nOption ${n} chorus, it all makes sense`,
    verse_2: `Option ${n} verse two line one\nOption ${n} verse two line two\nOption ${n} verse two line three\nOption ${n} verse two line four`,
    bridge: `Option ${n} bridge line one\nOption ${n} bridge line two`,
    outro: `Option ${n} outro line one\nOption ${n} outro line two`,
  },
});
const OPTIONS = [option(1, 'Playful tall tale'), option(2, 'Spooky surf mystery'), option(3, 'Warm neighborly twist')];

test.describe('3-option lyric studio: shared logic', () => {
  test('provider output must be three complete options, cleaned for splicing', () => {
    const raw = {
      options: [
        { ...OPTIONS[0], sections: { ...OPTIONS[0].sections, chorus: '[Chorus]\n  Line A  \r\nLine B\n\n\n\nLine C' } },
        OPTIONS[1],
        OPTIONS[2],
        OPTIONS[0],
      ],
    };
    const options = normalizeLyricOptions(raw)!;
    expect(options).toHaveLength(3);
    expect(options[0].sections.chorus).toBe('Line A\nLine B\n\nLine C');
    expect(normalizeLyricOptions({ options: OPTIONS.slice(0, 2) })).toBeNull();
    expect(normalizeLyricOptions({ options: [OPTIONS[0], OPTIONS[1], { ...OPTIONS[2], sections: { ...OPTIONS[2].sections, bridge: '  ' } }] })).toBeNull();
    expect(normalizeLyricOptions('not json')).toBeNull();
  });

  test('the master compiles in order with section labels and reorders safely', () => {
    const blocks: MasterBlock[] = [
      { id: 'a', section: 'verse_1', text: 'First verse', fromOption: 0 },
      { id: 'b', section: 'chorus', text: 'Big chorus', fromOption: 2 },
      { id: 'c', section: 'outro', text: '   ', fromOption: 1 },
      { id: 'd', section: 'outro', text: 'Goodnight', fromOption: 1 },
    ];
    expect(compileMasterLyrics(blocks)).toBe('[Verse 1]\nFirst verse\n\n[Chorus]\nBig chorus\n\n[Outro]\nGoodnight');
    expect(moveBlock(blocks, 3, 0).map((b) => b.id)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveBlock(blocks, 0, -5).map((b) => b.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(moveBlock(blocks, 9, 0)).toBe(blocks);
  });

  test('the prompt asks for matching structure and treats the premise as data', () => {
    const prompt = buildLyricOptionsPrompt({ premise: PREMISE, genre: 'Rock Band', vocals: 'Duet' });
    expect(prompt).toContain('THREE distinct');
    expect(prompt).toContain('verse_1, chorus, verse_2, bridge, outro');
    expect(prompt).toContain(`"""${PREMISE}"""`);
    expect(prompt).toContain('radio-safe');
  });
});

test.describe('3-option lyric studio: API', () => {
  test('validates before metering and never charges when the writer is not connected', async ({ playwright }) => {
    const api = await playwright.request.newContext({ baseURL: 'http://localhost:3000' });
    try {
      expect((await api.post('/api/lyric-options', { data: { premise: 42 } })).status()).toBe(400);
      expect((await api.post('/api/lyric-options', { data: { premise: 'x'.repeat(2001) } })).status()).toBe(400);
      const unkind = await api.post('/api/lyric-options', { data: { premise: 'My neighbor is an idiot' } });
      expect(unkind.status()).toBe(400);
      expect((await unkind.json()).code).toBe('unsafe_input');
      const crossSite = await api.post('/api/lyric-options', { headers: { Origin: 'https://evil.example' }, data: { premise: PREMISE } });
      expect(crossSite.status()).toBe(403);

      expect((await api.post('/api/session', { data: { handle: handle() } })).status()).toBe(201);
      const res = await api.post('/api/lyric-options', { data: { premise: PREMISE, genre: 'Rock Band', vocals: 'Duet' } });
      // The test server has no provider key: the request is refused before any credit is reserved.
      expect(res.status()).toBe(503);
      expect((await res.json()).code).toBe('not_configured');
      expect((await (await api.get('/api/credits')).json()).credits.used).toBe(0);
    } finally {
      await api.dispose();
    }
  });
});

test.describe('3-option lyric studio: workbench', () => {
  test('splice sections from different options, edit, reorder, lock and render', async ({ page }) => {
    const h = handle();
    await page.addInitScript((value) => localStorage.setItem('tell-them-handle', value), h);
    let lyricRequests = 0;
    let lyricBody: Record<string, unknown> | null = null;
    await page.route('**/api/lyric-options', async (route) => {
      lyricRequests++;
      lyricBody = route.request().postDataJSON();
      await route.fulfill({
        json: {
          options: OPTIONS,
          credits: { planId: 'free', planName: 'Free', period: '2026-12', allowance: 6, used: 1, remaining: 5, resetsAt: '2027-01-01T00:00:00.000Z', costs: [] },
        },
      });
    });
    let musicBody: { promptText: string; isClip: boolean } | null = null;
    await page.route('**/api/generate-music', async (route) => {
      musicBody = route.request().postDataJSON();
      await route.fulfill({ json: { audioBase64: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=', mimeType: 'audio/wav', rawText: 'Lyrics' } });
    });
    await page.route('**/api/generate-title', (route) => route.fulfill({ json: { title: 'Red Moon Witch' } }));
    await page.route('**/api/generate-cover', (route) => route.fulfill({ json: { coverImageUrl: null } }));

    await page.goto('/studio');
    await expect(page.getByTestId('catalog-status')).toHaveAttribute('data-catalog-status', 'online');
    // Let late-loading catalog content settle so nothing shifts under the clicks below.
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: /Mix & match 3 options/ }).click();
    const splicer = page.getByTestId('lyric-splicer');
    await expect(splicer).toBeVisible();

    await splicer.getByLabel('Your song idea').fill(PREMISE);
    await splicer.getByRole('button', { name: 'Write 3 options · 1 credit' }).click();
    await expect(splicer.getByTestId('splicer-options').locator('article')).toHaveCount(3);
    expect(lyricRequests).toBe(1);
    expect(lyricBody).toMatchObject({ premise: PREMISE, genre: 'Rock Band' });
    await expect(page.getByTestId('credit-status')).toContainText('5 of 6 credits left');
    await expect(splicer.getByTestId('splicer-option-2')).toContainText('Spooky surf mystery');

    // Inline edit on an option, free of charge.
    const editor = splicer.getByLabel('Editing Verse 1, option 1');
    await expect(async () => {
      if (!(await editor.isVisible())) await splicer.getByRole('button', { name: 'Edit Verse 1, option 1' }).click();
      await expect(editor).toBeVisible({ timeout: 1000 });
    }).toPass();
    await editor.fill('Porch light flickers, the cat runs inside\nThe moon turned red and the wind replied');
    await splicer.getByRole('button', { name: 'Save' }).click();
    await expect(splicer.getByTestId('splicer-option-1')).toContainText('Porch light flickers');

    // Verse 1 from option 1, chorus from option 3, outro from option 2.
    await splicer.getByRole('button', { name: 'Send Verse 1, option 1 to master' }).click();
    await splicer.getByRole('button', { name: 'Send Outro, option 2 to master' }).click();
    await splicer.getByRole('button', { name: 'Send Chorus, option 3 to master' }).click();
    const blocks = splicer.getByTestId('master-block');
    await expect(blocks).toHaveCount(3);
    await expect(blocks.nth(1)).toContainText('From option 2');

    // Reorder: chorus up above the outro.
    await splicer.getByRole('button', { name: 'Move block 3 up' }).click();
    await expect(splicer.getByLabel('Section type for block 2')).toHaveValue('chorus');
    await expect(splicer.getByLabel('Section type for block 3')).toHaveValue('outro');

    // Manual line edit on the workbench.
    const outro = splicer.getByLabel('Lyrics for block 3');
    await outro.fill('Lock the door and say goodnight\nThe witch next door just waved, alright');

    const render = splicer.getByRole('button', { name: /Create music with these lyrics · 2 credits/ });
    await expect(render).toBeDisabled();
    await splicer.getByRole('button', { name: 'Lock in lyrics' }).click();
    await expect(splicer.getByRole('button', { name: 'Lyrics locked in' })).toBeDisabled();
    const expected =
      '[Verse 1]\nPorch light flickers, the cat runs inside\nThe moon turned red and the wind replied\n\n' +
      `[Chorus]\n${OPTIONS[2].sections.chorus}\n\n` +
      '[Outro]\nLock the door and say goodnight\nThe witch next door just waved, alright';
    await expect(page.getByLabel('Custom lyrics')).toHaveValue(expected);

    // Changing the master after locking requires locking again before rendering.
    await outro.fill('Lock the door and say goodnight\nThe witch next door just waved, all right');
    await expect(render).toBeDisabled();
    await expect(splicer.getByTestId('splicer-render-hint')).toContainText('Lock in again');
    await splicer.getByRole('button', { name: 'Lock in changes' }).click();
    await expect(render).toBeEnabled();
    await render.click();

    await expect.poll(() => musicBody?.promptText ?? '').toContain('Use these exact lyrics');
    expect(musicBody!.isClip).toBe(false);
    expect(musicBody!.promptText).toContain(expected.replace('waved, alright', 'waved, all right'));
    expect(lyricRequests).toBe(1);

    // Options and the master survive a reload: nothing has to be generated again.
    await page.reload();
    await expect(page.getByTestId('lyric-splicer').getByTestId('splicer-options').locator('article')).toHaveCount(3);
    await expect(page.getByTestId('master-block')).toHaveCount(3);
    expect(lyricRequests).toBe(1);
  });

  test('a refused request shows the reason and keeps the workbench', async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem('tell-them-handle', value), handle());
    await page.route('**/api/lyric-options', (route) =>
      route.fulfill({
        status: 402,
        json: {
          error: 'You have used all 6 of your Free plan credits this month. They reset on 01 Jan 2027.',
          code: 'credits_exhausted',
          credits: { planId: 'free', planName: 'Free', period: '2026-12', allowance: 6, used: 6, remaining: 0, resetsAt: '2027-01-01T00:00:00.000Z', costs: [] },
        },
      })
    );
    await page.goto('/studio');
    await expect(page.getByTestId('catalog-status')).toHaveAttribute('data-catalog-status', 'online');
    await page.getByRole('button', { name: /Mix & match 3 options/ }).click();
    const splicer = page.getByTestId('lyric-splicer');
    await splicer.getByLabel('Your song idea').fill(PREMISE);
    await splicer.getByRole('button', { name: 'Write 3 options · 1 credit' }).click();
    await expect(splicer.getByTestId('splicer-notice')).toContainText('used all 6 of your Free plan credits');
    await expect(page.getByTestId('credit-status')).toContainText('0 of 6 credits left');
    // Writing your own sections on the workbench still works with no credits.
    await splicer.getByRole('button', { name: 'Add a blank section' }).click();
    await splicer.getByLabel('Lyrics for block 1').fill('My own first line');
    await splicer.getByRole('button', { name: 'Lock in lyrics' }).click();
    await expect(page.getByLabel('Custom lyrics')).toHaveValue('[Verse 1]\nMy own first line');
  });
});
