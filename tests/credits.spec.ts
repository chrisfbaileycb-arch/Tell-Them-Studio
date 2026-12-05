import { test, expect, APIRequestContext } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import { FileCatalogRepository } from '../src/server/catalog/FileCatalogRepository';
import { creditBalance, creditPeriod, reserveCredits, setMembership } from '../src/server/credits';
import { SESSION_COOKIE, createSessionToken } from '../src/server/session';
import type { CatalogContext } from '../src/server/catalog/factory';

/**
 * Managed house keys and monthly credit metering. The test server has no provider key, so the
 * API-level checks cover sessions, refunds and plan assignment; the exhaustion and concurrency
 * checks run the same server code against an in-memory catalog.
 */

const BASE = 'http://localhost:3000';
const ADMIN = { Authorization: 'Bearer test-admin-token-0123456789' };
const handle = () => `@cr_${Math.random().toString(36).slice(2, 10)}`;

function wavUnique(samples = 600): Buffer {
  const data = randomBytes(samples * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(8000, 24);
  h.writeUInt32LE(16000, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

async function signedIn(playwright: any): Promise<{ api: APIRequestContext; handle: string }> {
  const api = await playwright.request.newContext({ baseURL: BASE });
  const h = handle();
  expect((await api.post('/api/session', { data: { handle: h } })).status()).toBe(201);
  return { api, handle: h };
}

/** A real catalog context with only what the metering code reads. */
async function memoryContext() {
  const repo = new FileCatalogRepository(null);
  await repo.init();
  const sessionSecret = randomBytes(48);
  const ctx = { repo, sessionSecret } as unknown as CatalogContext;
  const creator = { id: `c-${randomBytes(4).toString('hex')}`, handle: handle(), displayName: 'Meter', avatarUrl: null, createdAt: new Date().toISOString() };
  await repo.createCreator(creator);
  const req = { headers: { cookie: `${SESSION_COOKIE}=${createSessionToken(creator.id, sessionSecret)}` } } as unknown as Request;
  return { ctx, repo, creator, req, getContext: async () => ctx };
}

test.describe('managed keys and credit metering', () => {
  test('metered endpoints require a creator session and never charge invalid requests', async ({ request }) => {
    const music = await request.post('/api/generate-music', { data: { promptText: 'A rock song', isClip: false } });
    expect(music.status()).toBe(401);
    expect((await music.json()).code).toBe('session_required');
    for (const [endpoint, data] of [
      ['/api/generate-podcast', { showTitle: 'Show', episodeTopic: 'Topic', targetMinutes: 5 }],
      ['/api/generate-commercial', { brandName: 'Brand', spotLength: '30s' }],
    ] as const) {
      const res = await request.post(endpoint, { data });
      expect(res.status(), endpoint).toBe(401);
      expect((await res.json()).code).toBe('session_required');
    }
    // Validation runs before metering.
    expect((await request.post('/api/generate-music', { data: { promptText: 42 } })).status()).toBe(400);
    expect((await request.get('/api/credits')).status()).toBe(401);
  });

  test('a new creator gets the Free allowance and placeholders are refunded', async ({ playwright }) => {
    const { api } = await signedIn(playwright);
    try {
      const start = (await (await api.get('/api/credits')).json()).credits;
      expect(start).toMatchObject({ planId: 'free', allowance: 6, used: 0, remaining: 6, period: creditPeriod() });
      expect(start.costs.map((c: { id: string }) => c.id)).toEqual(['lyrics', 'clip', 'commercial', 'song', 'podcast']);

      const song = await api.post('/api/generate-music', { data: { promptText: 'A rock song for my sister', isClip: false } });
      expect(song.status()).toBe(200);
      const body = await song.json();
      expect(body.fallback?.audio).toBe(true);
      // A placeholder is not what was asked for: nothing is charged and no render receipt is issued.
      expect(body.credits).toMatchObject({ used: 0, remaining: 6 });
      expect(body.renderId).toBeUndefined();

      const podcast = await api.post('/api/generate-podcast', { data: { showTitle: 'Show', episodeTopic: 'Kindness', targetMinutes: 5 } });
      expect((await podcast.json()).credits).toMatchObject({ used: 0 });
      const ad = await api.post('/api/generate-commercial', { data: { brandName: 'Bakery', spotLength: '30s' } });
      expect((await ad.json()).credits).toMatchObject({ used: 0 });

      // Without a paid render receipt the title is the simple, provider-free one and there is no AI cover.
      const title = await api.post('/api/generate-title', { data: { musicPrompt: 'Sunrise harbor song', lyricContext: '' } });
      expect((await title.json()).title).toBe('Sunrise Harbor');
      const cover = await api.post('/api/generate-cover', { data: { musicPrompt: 'x', renderId: '00000000-0000-0000-0000-000000000000' } });
      expect((await cover.json()).coverImageUrl).toBeNull();

      expect((await (await api.get('/api/credits')).json()).credits.used).toBe(0);
    } finally {
      await api.dispose();
    }
  });

  test('moderators assign membership plans, which set the monthly allowance', async ({ playwright, request }) => {
    const { api, handle: h } = await signedIn(playwright);
    try {
      const denied = await request.put(`/api/admin/creators/${encodeURIComponent(h)}/plan`, { data: { planId: 'pro' } });
      expect(denied.status()).toBe(401);
      const bad = await request.put(`/api/admin/creators/${encodeURIComponent(h)}/plan`, { headers: ADMIN, data: { planId: 'platinum' } });
      expect(bad.status()).toBe(400);
      const ok = await request.put(`/api/admin/creators/${encodeURIComponent(h)}/plan`, { headers: ADMIN, data: { planId: 'pro' } });
      expect(ok.status()).toBe(200);
      expect((await ok.json()).membership).toMatchObject({ planId: 'pro', source: 'admin' });
      expect((await (await api.get('/api/credits')).json()).credits).toMatchObject({ planId: 'pro', allowance: 250, remaining: 250 });
    } finally {
      await api.dispose();
    }
  });

  test('reservations stop cleanly at zero, refund once, and follow the plan', async () => {
    const { ctx, creator, req, getContext } = await memoryContext();
    // Free: 6 credits, a full song costs 2.
    const holds = [];
    for (let i = 0; i < 3; i++) {
      const r = await reserveCredits(getContext, req, 'song');
      expect('hold' in r).toBe(true);
      if ('hold' in r) holds.push(r.hold);
    }
    const blocked = await reserveCredits(getContext, req, 'clip');
    expect('hold' in blocked).toBe(false);
    if (!('hold' in blocked)) {
      expect(blocked.status).toBe(402);
      expect(blocked.body.code).toBe('credits_exhausted');
      expect(blocked.body.credits).toMatchObject({ used: 6, remaining: 0, allowance: 6 });
    }
    await holds[0].refund();
    await holds[0].refund(); // idempotent
    expect((await creditBalance(ctx, creator.id)).used).toBe(4);
    expect('hold' in (await reserveCredits(getContext, req, 'song'))).toBe(true);
    expect('hold' in (await reserveCredits(getContext, req, 'lyrics'))).toBe(false);

    await setMembership(ctx, creator.id, 'creator', 'admin');
    expect((await creditBalance(ctx, creator.id)).remaining).toBe(74);

    const anonymous = await reserveCredits(getContext, { headers: {} } as Request, 'lyrics');
    expect('hold' in anonymous ? 200 : anonymous.status).toBe(401);
    const offline = await reserveCredits(async () => Promise.reject(new Error('down')), req, 'lyrics');
    expect('hold' in offline ? 200 : offline.status).toBe(503);
  });

  test('concurrent spending can never exceed the allowance', async () => {
    const { repo, creator } = await memoryContext();
    const period = creditPeriod();
    const results = await Promise.all(Array.from({ length: 25 }, () => repo.consumeCredits(creator.id, period, 1, 6)));
    expect(results.filter((r) => r.ok)).toHaveLength(6);
    expect(await repo.getCreditUsage(creator.id, period)).toBe(6);
    expect(await repo.refundCredits(creator.id, period, 10)).toBe(0);
    // Periods are independent: a new month starts from zero.
    expect(await repo.getCreditUsage(creator.id, '1999-01')).toBe(0);
  });

  test('provider keys never reach the browser', async ({ request }) => {
    for (const file of ['/.env', '/.env.local', '/.env.example']) {
      const res = await request.get(file);
      const text = await res.text();
      expect(text, file).not.toMatch(/GEMINI_API_KEY\s*=/);
    }
    const dist = path.resolve('dist');
    if (!existsSync(dist)) test.skip(true, 'Run `npm run build` first to scan the production bundle.');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(js|html|css|json|webmanifest)$/.test(name)) files.push(full);
      }
    };
    walk(dist);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/AIza[0-9A-Za-z_-]{30,}/);
      expect(text, file).not.toContain('GEMINI_API_KEY');
      expect(text, file).not.toContain('generativelanguage.googleapis.com');
    }
  });
});

test.describe('remix consent on share pages', () => {
  test('share pages state remix permission, and unpublishing withdraws it', async ({ playwright }) => {
    const { api } = await signedIn(playwright);
    try {
      const created = await api.post('/api/creations', {
        data: {
          title: 'Consent Song',
          genre: 'Rock Band',
          lyrics: '[Verse]\nMorning light',
          provenance: 'AI-Generated Material',
          kind: 'music',
          remixPermitted: true,
          audioBase64: wavUnique().toString('base64'),
        },
      });
      const { id } = (await created.json()).creation;
      expect((await api.patch(`/api/creations/${id}/publish`, { data: { isPublished: true } })).status()).toBe(200);
      const open = await (await api.get(`/s/${id}`)).text();
      expect(open).toContain('data-remix-permitted="true"');
      expect(open).toContain('allows remixes');

      const unpublished = await api.patch(`/api/creations/${id}/publish`, { data: { isPublished: false } });
      expect((await unpublished.json()).creation.remixPermitted).toBe(false);
      expect((await api.patch(`/api/creations/${id}/publish`, { data: { isPublished: true } })).status()).toBe(200);
      const closed = await (await api.get(`/s/${id}`)).text();
      expect(closed).toContain('data-remix-permitted="false"');
      expect(closed).toContain('Listening only');
      await api.delete(`/api/creations/${id}`);
    } finally {
      await api.dispose();
    }
  });
});

test.describe('credits in the studio', () => {
  test('without an own handle generation is blocked with a clear message', async ({ page }) => {
    await page.goto('/studio');
    await expect(page.getByTestId('credit-status')).toContainText('choose a handle');
    await expect(page.getByTestId('catalog-status')).toHaveAttribute('data-catalog-status', 'needs-handle');
    await page.getByRole('button', { name: /Create music/ }).click();
    await expect(page.getByTestId('generation-error').first()).toHaveText(
      'Choose your own creator handle to use your monthly generation credits.',
      { timeout: 20_000 }
    );
  });

  test('a creator sees their monthly balance and the lyric ownership notice', async ({ page }) => {
    const h = handle();
    await page.addInitScript((value) => localStorage.setItem('tell-them-handle', value), h);
    await page.goto('/studio');
    await expect(page.getByTestId('credit-status')).toContainText('6 of 6 credits left');
    await page.getByRole('button', { name: /Enter your own lyrics/ }).click();
    const notice = page.getByTestId('lyric-ownership-notice');
    await expect(notice).toContainText('Your lyrics are yours.');
    await expect(notice).toContainText('commercially on any plan');
    await expect(notice.getByRole('link', { name: 'Ownership terms' })).toHaveAttribute('href', '/terms#lyrics-ownership');
  });

  test('terms explain lyric ownership and credits', async ({ page }) => {
    await page.goto('/terms');
    await expect(page.locator('#lyrics-ownership')).toBeVisible();
    await expect(page.locator('main')).toContainText('Lyrics you write or assemble are yours.');
    await expect(page.locator('main')).toContainText('Plans and credits');
    await expect(page.locator('main')).toContainText('Signal F Holdings LLC');
  });
});
