import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import {
  ALL_ACCESS_PRO_PLAN,
  FREE_TRIAL_GENERATIONS,
  TOP_UP,
  computeAnnualRenewalDate,
  durationCreditCost,
  normalizePlanId,
} from '../config/plans';
import { FileCatalogRepository } from './catalog/FileCatalogRepository';
import {
  addTopUpPack,
  creditBalance,
  reserveCredits,
  resolveCreditCost,
  setMembership,
} from './credits';
import { SESSION_COOKIE, createSessionToken } from './session';
import type { CatalogContext } from './catalog/factory';

function makeFakeReq(cookieToken: string) {
  return {
    headers: { cookie: `${SESSION_COOKIE}=${cookieToken}` },
  } as unknown as Parameters<typeof reserveCredits>[1];
}

test('All-Access Pro pricing, 14-month annual renewal date, and 1-generation metering config', () => {
  assert.equal(ALL_ACCESS_PRO_PLAN.monthly, 39.95);
  assert.equal(ALL_ACCESS_PRO_PLAN.annual, 399);
  assert.equal(ALL_ACCESS_PRO_PLAN.annualMonthsCovered, 14);
  assert.equal(ALL_ACCESS_PRO_PLAN.credits, 60);
  assert.equal(FREE_TRIAL_GENERATIONS, 3);
  assert.equal(TOP_UP.price, 10);
  assert.equal(TOP_UP.credits, 20);
  assert.equal(TOP_UP.expires, false);

  const renewal = computeAnnualRenewalDate(new Date('2026-12-11T00:00:00Z'));
  assert.equal(renewal.getUTCFullYear(), 2028);
  assert.equal(renewal.getUTCMonth(), 1); // February (0-indexed)
  assert.equal(renewal.getUTCDate(), 11);

  assert.equal(normalizePlanId('free'), 'trial');
  assert.equal(normalizePlanId('creator'), 'pro');
  assert.equal(normalizePlanId('business'), 'pro');
  assert.equal(normalizePlanId('pro'), 'pro');

  // 1 generation per audio render; 0 for script polishing / SEO captions
  assert.equal(resolveCreditCost('song', { durationSeconds: 90, mode: 'custom-song' }), 1);
  assert.equal(resolveCreditCost('commercial', { durationSeconds: 60, mode: 'voiceover-jingle-bed' }), 1);
  assert.equal(resolveCreditCost('lyrics'), 0);
  assert.equal(durationCreditCost(30, 'voiceover-only'), 1);
  assert.equal(durationCreditCost(90, 'custom-song'), 1);
});

test('Trial (3), All-Access Pro (60/mo), and $10 Top-Up (+20 rollover drawn down only after monthly hits 0)', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tellthem-credits-test-'));
  try {
    const repo = new FileCatalogRepository(path.join(tmpDir, 'catalog.json'));
    await repo.init();
    const secret = Buffer.from('test-secret-0123456789abcdef0123456789abcdef', 'utf8');
    const ctx = {
      repo,
      sessionSecret: secret,
    } as unknown as CatalogContext;

    const creatorId = 'creator-pro-test-1';
    await repo.createCreator({
      id: creatorId,
      handle: '@studio_tester',
      displayName: 'Studio Tester',
      avatarUrl: null,
      createdAt: new Date().toISOString(),
    });
    const req = makeFakeReq(createSessionToken(creatorId, secret));
    const getContext = async () => ctx;

    // 1. Default visitor receives 3 free trial generations
    let bal = await creditBalance(ctx, creatorId);
    assert.equal(bal.planId, 'trial');
    assert.equal(bal.allowance, 3);
    assert.equal(bal.remaining, 3);
    assert.equal(bal.topupRemaining, 0);

    // 2. Script polishing / SEO captions consume 0 generations
    const freeRes = await reserveCredits(getContext, req, 'lyrics');
    assert.equal(freeRes.ok, true);
    if (freeRes.ok) {
      assert.equal(freeRes.hold.cost, 0);
      assert.equal(freeRes.hold.bucket, 'free');
    }
    bal = await creditBalance(ctx, creatorId);
    assert.equal(bal.used, 0);

    // 3. Add a $10 Top-Up Pack (+20 non-expiring rollover generations)
    const topup = await addTopUpPack(ctx, creatorId, 1);
    assert.equal(topup.added, 20);
    assert.equal(topup.balance.monthlyRemaining, 3);
    assert.equal(topup.balance.topupRemaining, 20);
    assert.equal(topup.balance.remaining, 23);

    // 4. Monthly/trial allowance MUST be drawn down BEFORE rollover top-up
    for (let i = 0; i < 3; i++) {
      const r = await reserveCredits(getContext, req, 'commercial', { durationSeconds: 60, mode: 'voiceover-jingle-bed' });
      assert.equal(r.ok, true);
      if (r.ok) assert.equal(r.hold.bucket, 'monthly');
    }
    bal = await creditBalance(ctx, creatorId);
    assert.equal(bal.monthlyRemaining, 0);
    assert.equal(bal.topupRemaining, 20);

    // 5. Next audio render draws from non-expiring Top-Up wallet, and refund returns to Top-Up wallet
    const rTop = await reserveCredits(getContext, req, 'song', { durationSeconds: 90, mode: 'custom-song' });
    assert.equal(rTop.ok, true);
    if (rTop.ok) {
      assert.equal(rTop.hold.bucket, 'topup');
      const afterCharge = await rTop.hold.balance();
      assert.equal(afterCharge.topupRemaining, 19);
      await rTop.hold.refund();
      const afterRefund = await rTop.hold.balance();
      assert.equal(afterRefund.topupRemaining, 20);
      assert.equal(afterRefund.monthlyRemaining, 0);
    }

    // 6. Upgrade to All-Access Pro -> 60 generations/month + rollover top-up still intact across future billing cycle
    await setMembership(ctx, creatorId, 'pro', 'billing');
    const nextMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() + 2, 5));
    const rolledBalance = await creditBalance(ctx, creatorId, nextMonth);
    assert.equal(rolledBalance.planId, 'pro');
    assert.equal(rolledBalance.allowance, 60);
    assert.equal(rolledBalance.monthlyRemaining, 60);
    assert.equal(rolledBalance.topupRemaining, 20);
    assert.equal(rolledBalance.remaining, 80);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
