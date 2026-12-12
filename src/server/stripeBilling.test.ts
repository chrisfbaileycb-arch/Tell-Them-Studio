import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import {
  ANNUAL_FIRST_TERM_CAPACITY,
  computeAnnualRenewalDate,
  computeAnnualRenewalUnix,
  formatAnnualRenewalDateLong,
  formatAnnualRenewalNotice,
} from '../config/plans';
import { FileCatalogRepository } from './catalog/FileCatalogRepository';
import type { CatalogContext } from './catalog/factory';
import { creditBalance } from './credits';
import {
  applyStripeWebhookEvent,
  buildSubscriptionCheckoutParams,
  buildTopUpCheckoutParams,
  getStripeConfig,
  verifyStripeWebhookSignature,
} from './stripeBilling';

test('14-month annual renewal date math handles normal dates, leap years, and end-of-month clamping', () => {
  // Standard date: Dec 11, 2026 + 14 months = Feb 11, 2028
  const dec11 = new Date('2026-12-11T15:30:00Z');
  assert.equal(formatAnnualRenewalDateLong(dec11), 'February 11, 2028');
  assert.equal(
    formatAnnualRenewalNotice(dec11),
    'Pay $399 today — renews on February 11, 2028 (14 months included)'
  );
  assert.equal(ANNUAL_FIRST_TERM_CAPACITY, 840);

  // End-of-month clamping into leap-year February: Dec 31, 2026 + 14 months = Feb 29, 2028
  const dec31Leap = new Date('2026-12-31T00:00:00Z');
  const febLeap = computeAnnualRenewalDate(dec31Leap);
  assert.equal(febLeap.getUTCFullYear(), 2028);
  assert.equal(febLeap.getUTCMonth(), 1);
  assert.equal(febLeap.getUTCDate(), 29);

  // End-of-month clamping into non-leap February: Dec 31, 2025 + 14 months = Feb 28, 2027
  const dec31NonLeap = new Date('2025-12-31T00:00:00Z');
  const febNonLeap = computeAnnualRenewalDate(dec31NonLeap);
  assert.equal(febNonLeap.getUTCFullYear(), 2027);
  assert.equal(febNonLeap.getUTCMonth(), 1);
  assert.equal(febNonLeap.getUTCDate(), 28);
});

test('Stripe Checkout params enable allow_promotion_codes and anchor annual renewals to +14 months', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  const expectedUnix = computeAnnualRenewalUnix(now);
  const config = getStripeConfig({
    STRIPE_SECRET_KEY: 'sk_test_example',
    STRIPE_WEBHOOK_SECRET: 'whsec_example',
    STRIPE_PRICE_MONTHLY: 'price_monthly_123',
    STRIPE_PRICE_YEARLY: 'price_yearly_456',
    STRIPE_PRICE_TOPUP_10: 'price_topup_789',
  });

  // Annual: immediate $399 upfront line item + recurring annual price with trial_end at +14 months
  const annual = buildSubscriptionCheckoutParams({
    interval: 'annual',
    creatorId: 'creator_abc',
    origin: 'https://tellthem.studio',
    returnPath: '/pricing',
    config,
    now,
  });

  assert.equal(annual.termMonths, 14);
  assert.equal(annual.termTotalCapacity, 840);
  assert.equal(annual.params.get('mode'), 'subscription');
  assert.equal(annual.params.get('allow_promotion_codes'), 'true');
  assert.equal(annual.params.get('line_items[0][price_data][unit_amount]'), '39900');
  assert.equal(annual.params.get('line_items[1][price]'), 'price_yearly_456');
  assert.equal(annual.params.get('subscription_data[trial_end]'), String(expectedUnix));
  assert.equal(annual.params.get('metadata[billing_interval]'), 'annual');
  assert.equal(annual.params.get('metadata[term_months]'), '14');
  assert.equal(annual.params.get('metadata[entity]'), 'Signal F Holdings LLC');
  assert.equal(annual.params.get('client_reference_id'), 'creator_abc');

  // Monthly: uses STRIPE_PRICE_MONTHLY + allow_promotion_codes
  const monthly = buildSubscriptionCheckoutParams({
    interval: 'monthly',
    creatorId: 'creator_abc',
    origin: 'https://tellthem.studio',
    config,
    now,
  });
  assert.equal(monthly.termMonths, 1);
  assert.equal(monthly.termTotalCapacity, 60);
  assert.equal(monthly.params.get('allow_promotion_codes'), 'true');
  assert.equal(monthly.params.get('line_items[0][price]'), 'price_monthly_123');
  assert.equal(monthly.params.get('subscription_data[trial_end]'), null);

  // Top-Up: $10 pack (+20 rollover generations), clamped packs, allow_promotion_codes
  const topup = buildTopUpCheckoutParams({
    packs: 2,
    creatorId: 'creator_abc',
    origin: 'https://tellthem.studio',
    config,
  });
  assert.equal(topup.safePacks, 2);
  assert.equal(topup.creditsAdded, 40);
  assert.equal(topup.amountUsd, 20);
  assert.equal(topup.params.get('mode'), 'payment');
  assert.equal(topup.params.get('allow_promotion_codes'), 'true');
  assert.equal(topup.params.get('line_items[0][price]'), 'price_topup_789');
  assert.equal(topup.params.get('line_items[0][quantity]'), '2');
});

test('Stripe webhook HMAC-SHA256 verification accepts valid signatures and rejects tampered/expired payloads', () => {
  const secret = 'whsec_test_signal_f_holdings_12345';
  const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
  const nowSec = 1_800_000_000;
  const sigHex = createHmac('sha256', secret).update(`${nowSec}.${payload}`).digest('hex');
  const validHeader = `t=${nowSec},v1=${sigHex}`;

  assert.equal(verifyStripeWebhookSignature(payload, validHeader, secret, nowSec).ok, true);
  assert.equal(verifyStripeWebhookSignature(payload + ' ', validHeader, secret, nowSec).ok, false);
  assert.equal(verifyStripeWebhookSignature(payload, `t=${nowSec - 600},v1=${sigHex}`, secret, nowSec).ok, false);
  assert.equal(verifyStripeWebhookSignature(payload, undefined, secret, nowSec).ok, false);
});

test('Stripe webhook events activate 14-month annual Pro, add rollover top-ups idempotently, and sync cancellations', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tellthem-stripe-test-'));
  try {
    const repo = new FileCatalogRepository(path.join(tmpDir, 'catalog.json'));
    await repo.init();
    const ctx = {
      repo,
      sessionSecret: Buffer.from('test-secret-0123456789abcdef0123456789abcdef', 'utf8'),
    } as unknown as CatalogContext;

    const creatorId = 'creator-stripe-1';
    await repo.createCreator({
      id: creatorId,
      handle: '@founder_pitch',
      displayName: 'Founder Pitch',
      avatarUrl: null,
      createdAt: new Date().toISOString(),
    });

    const renewalIso = '2028-02-11T12:00:00.000Z';

    // 1. Annual checkout.session.completed sets 14-month first term & 840 total capacity
    const annualRes = await applyStripeWebhookEvent(ctx, {
      id: 'evt_annual_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          mode: 'subscription',
          customer: 'cus_signal_1',
          subscription: 'sub_signal_1',
          client_reference_id: creatorId,
          metadata: {
            kind: 'subscription',
            billing_interval: 'annual',
            term_months: '14',
            calculated_renewal_iso: renewalIso,
            creator_id: creatorId,
          },
        },
      },
    });
    assert.equal(annualRes.handled, true);

    let bal = await creditBalance(ctx, creatorId);
    assert.equal(bal.planId, 'pro');
    assert.equal(bal.billingInterval, 'annual');
    assert.equal(bal.termMonths, 14);
    assert.equal(bal.termTotalCapacity, 840);
    assert.equal(bal.allowance, 60);
    assert.equal(bal.currentPeriodEnd, renewalIso);

    // 2. Top-up checkout.session.completed adds +20 rollover gens, and duplicate event ID is ignored!
    const topupEvent = {
      id: 'evt_topup_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          mode: 'payment',
          client_reference_id: creatorId,
          metadata: { kind: 'topup', packs: '1', creator_id: creatorId },
        },
      },
    };
    const t1 = await applyStripeWebhookEvent(ctx, topupEvent);
    const t2 = await applyStripeWebhookEvent(ctx, topupEvent);
    assert.equal(t1.handled, true);
    assert.equal(t2.duplicate, true);
    bal = await creditBalance(ctx, creatorId);
    assert.equal(bal.topupRemaining, 20);
    assert.equal(bal.remaining, 80);

    // 3. customer.subscription.updated syncs Stripe trial_end timestamp using linked subscription ID
    const updatedTrialEnd = Math.floor(Date.parse('2028-02-15T00:00:00.000Z') / 1000);
    const syncRes = await applyStripeWebhookEvent(ctx, {
      id: 'evt_sub_updated_1',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_signal_1',
          customer: 'cus_signal_1',
          status: 'trialing',
          trial_end: updatedTrialEnd,
          current_period_end: updatedTrialEnd,
          metadata: { billing_interval: 'annual', term_months: '14' },
        },
      },
    });
    assert.equal(syncRes.handled, true);
    bal = await creditBalance(ctx, creatorId);
    assert.equal(bal.currentPeriodEnd, '2028-02-15T00:00:00.000Z');

    // 4. customer.subscription.deleted downgrades to trial while preserving rollover top-up generations
    const delRes = await applyStripeWebhookEvent(ctx, {
      id: 'evt_sub_del_1',
      type: 'customer.subscription.deleted',
      data: {
        object: {
          id: 'sub_signal_1',
          customer: 'cus_signal_1',
          status: 'canceled',
        },
      },
    });
    assert.equal(delRes.handled, true);
    bal = await creditBalance(ctx, creatorId);
    assert.equal(bal.planId, 'trial');
    assert.equal(bal.topupRemaining, 20);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
