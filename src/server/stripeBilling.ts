import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import {
  ALL_ACCESS_PRO_PLAN,
  ANNUAL_FIRST_TERM_CAPACITY,
  ANNUAL_FREE_MONTHS,
  ANNUAL_RENEWAL_MONTHS,
  BillingInterval,
  TOP_UP,
  computeAnnualRenewalDate,
  computeAnnualRenewalUnix,
  formatAnnualRenewalDateLong,
  formatAnnualRenewalNotice,
} from '../config/plans';
import { SITE } from '../config/site';
import type { CatalogContext } from './catalog/factory';
import {
  addTopUpPack,
  creditBalance,
  periodResetsAt,
  setMembership,
  type CreditBalance,
} from './credits';
import { readSessionCreatorId } from './session';

/**
 * Environment-driven Stripe Checkout & Webhook integration for Tell Them Studio
 * (Signal F Holdings LLC).
 *
 * - Reads STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_MONTHLY,
 *   STRIPE_PRICE_YEARLY, and STRIPE_PRICE_TOPUP_10 exclusively on the server.
 * - Operates in a safe local preview/mock mode whenever STRIPE_SECRET_KEY is unset so
 *   staging and personal testing transition to a live Signal F Holdings LLC Stripe
 *   account with zero code edits.
 * - Enables Stripe-managed promotion codes (`allow_promotion_codes=true`) without
 *   hardcoding any directory or partner code names.
 * - Configures the $399/year All-Access Pro checkout so the customer pays $399 today
 *   and renews automatically 14 months later (12 paid months + 2 months free).
 */

export const STRIPE_EVENTS = 'stripe_webhook_events';
export const STRIPE_LINKS = 'stripe_customer_links';
const STRIPE_API_BASE = 'https://api.stripe.com/v1';
const WEBHOOK_TOLERANCE_SECONDS = 300;
const ENTITY_NAME = SITE.legal.entityName || 'Signal F Holdings LLC';

export interface StripeEnvConfig {
  secretKey: string;
  webhookSecret: string;
  priceMonthly: string;
  priceYearly: string;
  priceTopUp10: string;
  liveMode: boolean;
  webhookConfigured: boolean;
}

export function getStripeConfig(env: NodeJS.ProcessEnv = process.env): StripeEnvConfig {
  const secretKey = (env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (env.STRIPE_WEBHOOK_SECRET || '').trim();
  const priceMonthly = (env.STRIPE_PRICE_MONTHLY || '').trim();
  const priceYearly = (env.STRIPE_PRICE_YEARLY || '').trim();
  const priceTopUp10 = (env.STRIPE_PRICE_TOPUP_10 || '').trim();
  return {
    secretKey,
    webhookSecret,
    priceMonthly,
    priceYearly,
    priceTopUp10,
    liveMode: Boolean(secretKey),
    webhookConfigured: Boolean(webhookSecret),
  };
}

export function normalizeBillingInterval(raw: unknown): BillingInterval {
  return raw === 'annual' || raw === 'yearly' || raw === 'year' ? 'annual' : 'monthly';
}

export function sanitizeReturnPath(raw: unknown): '/pricing' | '/studio' {
  return raw === '/pricing' ? '/pricing' : '/studio';
}

export function resolveSafeOrigin(req: Request, env: NodeJS.ProcessEnv = process.env): string {
  const configured = (env.APP_URL || '').trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    try {
      return new URL(configured).origin;
    } catch {
      /* fall through to request origin */
    }
  }
  const host = req.get('host');
  if (host && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    const proto = req.protocol === 'https' ? 'https' : 'http';
    return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}

export interface SubscriptionCheckoutBuildInput {
  interval: BillingInterval;
  creatorId?: string | null;
  origin: string;
  returnPath?: '/pricing' | '/studio';
  config: StripeEnvConfig;
  now?: Date;
}

/**
 * Builds URL-encoded form parameters for `POST /v1/checkout/sessions` (mode=subscription).
 *
 * For `annual` ($399/year — 2 months free, 14 months total):
 * - Charges the immediate $399 upfront invoice item at checkout (promo codes apply automatically).
 * - Attaches the recurring annual subscription (`STRIPE_PRICE_YEARLY`) with
 *   `subscription_data[trial_end]` set to the exact Unix timestamp of `today + 14 months`,
 *   so the next automatic renewal occurs 14 months from signup with zero mid-term charges.
 */
export function buildSubscriptionCheckoutParams(
  input: SubscriptionCheckoutBuildInput
): {
  params: URLSearchParams;
  renewalDate: Date;
  renewalUnix: number;
  termMonths: number;
  termTotalCapacity: number;
} {
  const now = input.now ?? new Date();
  const safePath = sanitizeReturnPath(input.returnPath);
  const params = new URLSearchParams();
  params.set('mode', 'subscription');
  params.set('allow_promotion_codes', 'true');
  params.set(
    'success_url',
    `${input.origin}${safePath}?checkout=success&interval=${input.interval}&session_id={CHECKOUT_SESSION_ID}`
  );
  params.set('cancel_url', `${input.origin}${safePath}?checkout=canceled&interval=${input.interval}`);

  if (input.creatorId) {
    params.set('client_reference_id', input.creatorId);
  }

  let renewalDate: Date;
  let termMonths: number;

  if (input.interval === 'annual') {
    renewalDate = computeAnnualRenewalDate(now);
    const renewalUnix = computeAnnualRenewalUnix(now);
    termMonths = ANNUAL_RENEWAL_MONTHS;
    const annualCents = Math.round((ALL_ACCESS_PRO_PLAN.annual ?? 399) * 100);

    // Line item 0: Immediate $399 charge covering the full 14-month first term (12 paid + 2 free).
    params.set('line_items[0][price_data][currency]', 'usd');
    params.set('line_items[0][price_data][unit_amount]', String(annualCents));
    params.set(
      'line_items[0][price_data][product_data][name]',
      `${SITE.name} — All-Access Pro (First ${ANNUAL_RENEWAL_MONTHS} Months)`
    );
    params.set(
      'line_items[0][price_data][product_data][description]',
      `12 paid months + ${ANNUAL_FREE_MONTHS} months free (${ANNUAL_FIRST_TERM_CAPACITY} generations across ${ANNUAL_RENEWAL_MONTHS} months, 60/mo). Renews ${formatAnnualRenewalDateLong(now)}.`
    );
    params.set('line_items[0][quantity]', '1');

    // Line item 1: Recurring annual subscription anchored to renew exactly 14 months from signup.
    if (input.config.priceYearly) {
      params.set('line_items[1][price]', input.config.priceYearly);
    } else {
      params.set('line_items[1][price_data][currency]', 'usd');
      params.set('line_items[1][price_data][unit_amount]', String(annualCents));
      params.set('line_items[1][price_data][recurring][interval]', 'year');
      params.set('line_items[1][price_data][product_data][name]', `${SITE.name} — All-Access Pro Annual Renewal`);
    }
    params.set('line_items[1][quantity]', '1');
    params.set('subscription_data[trial_end]', String(renewalUnix));
  } else {
    renewalDate = new Date(periodResetsAt(now));
    termMonths = 1;
    const monthlyCents = Math.round(ALL_ACCESS_PRO_PLAN.monthly * 100);

    if (input.config.priceMonthly) {
      params.set('line_items[0][price]', input.config.priceMonthly);
    } else {
      params.set('line_items[0][price_data][currency]', 'usd');
      params.set('line_items[0][price_data][unit_amount]', String(monthlyCents));
      params.set('line_items[0][price_data][recurring][interval]', 'month');
      params.set('line_items[0][price_data][product_data][name]', `${SITE.name} — All-Access Pro Monthly`);
      params.set(
        'line_items[0][price_data][product_data][description]',
        `${ALL_ACCESS_PRO_PLAN.credits} audio generations/month across both studios + unlimited video muxing and SEO captions.`
      );
    }
    params.set('line_items[0][quantity]', '1');
  }

  const renewalIso = renewalDate.toISOString();
  const renewalUnix = Math.floor(renewalDate.getTime() / 1000);
  const termTotalCapacity = ALL_ACCESS_PRO_PLAN.credits * termMonths;

  const sharedMeta: Record<string, string> = {
    kind: 'subscription',
    plan_id: 'pro',
    billing_interval: input.interval,
    term_months: String(termMonths),
    term_total_capacity: String(termTotalCapacity),
    calculated_renewal_iso: renewalIso,
    entity: ENTITY_NAME,
    ...(input.creatorId ? { creator_id: input.creatorId } : {}),
  };

  for (const [k, v] of Object.entries(sharedMeta)) {
    params.set(`metadata[${k}]`, v);
    params.set(`subscription_data[metadata][${k}]`, v);
  }

  return { params, renewalDate, renewalUnix, termMonths, termTotalCapacity };
}

export interface TopUpCheckoutBuildInput {
  packs: number;
  creatorId?: string | null;
  origin: string;
  returnPath?: '/pricing' | '/studio';
  config: StripeEnvConfig;
}

/** Builds URL-encoded form parameters for `POST /v1/checkout/sessions` (mode=payment, $10 Top-Up Pack). */
export function buildTopUpCheckoutParams(input: TopUpCheckoutBuildInput): {
  params: URLSearchParams;
  safePacks: number;
  creditsAdded: number;
  amountUsd: number;
} {
  const safePacks = Math.max(1, Math.min(10, Math.floor(Number.isFinite(input.packs) ? input.packs : 1)));
  const creditsAdded = safePacks * TOP_UP.credits;
  const amountUsd = safePacks * TOP_UP.price;
  const safePath = sanitizeReturnPath(input.returnPath);

  const params = new URLSearchParams();
  params.set('mode', 'payment');
  params.set('allow_promotion_codes', 'true');
  params.set(
    'success_url',
    `${input.origin}${safePath}?checkout=topup-success&packs=${safePacks}&session_id={CHECKOUT_SESSION_ID}`
  );
  params.set('cancel_url', `${input.origin}${safePath}?checkout=canceled&kind=topup`);

  if (input.creatorId) {
    params.set('client_reference_id', input.creatorId);
  }

  if (input.config.priceTopUp10) {
    params.set('line_items[0][price]', input.config.priceTopUp10);
  } else {
    params.set('line_items[0][price_data][currency]', 'usd');
    params.set('line_items[0][price_data][unit_amount]', String(Math.round(TOP_UP.price * 100)));
    params.set('line_items[0][price_data][product_data][name]', `${SITE.name} — ${TOP_UP.label}`);
    params.set(
      'line_items[0][price_data][product_data][description]',
      `+${TOP_UP.credits} non-expiring rollover audio generations drawn down only after your monthly allowance reaches 0.`
    );
  }
  params.set('line_items[0][quantity]', String(safePacks));

  params.set('metadata[kind]', 'topup');
  params.set('metadata[packs]', String(safePacks));
  params.set('metadata[credits_added]', String(creditsAdded));
  params.set('metadata[entity]', ENTITY_NAME);
  if (input.creatorId) {
    params.set('metadata[creator_id]', input.creatorId);
  }

  return { params, safePacks, creditsAdded, amountUsd };
}

/**
 * Verifies a Stripe webhook `Stripe-Signature` header against exact raw body bytes using
 * HMAC-SHA256, `crypto.timingSafeEqual`, and a 5-minute replay-protection window.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  webhookSecret: string,
  nowSec = Math.floor(Date.now() / 1000),
  toleranceSec = WEBHOOK_TOLERANCE_SECONDS
): { ok: true; timestamp: number } | { ok: false; error: string } {
  if (!webhookSecret) {
    return { ok: false, error: 'Stripe webhook secret is not configured.' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { ok: false, error: 'Missing Stripe-Signature header.' };
  }

  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of signatureHeader.split(',')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key === 't') {
      const parsed = Number(val);
      if (Number.isInteger(parsed) && parsed > 0) timestamp = parsed;
    } else if (key === 'v1' && /^[a-f0-9]{64}$/i.test(val)) {
      signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || signatures.length === 0) {
    return { ok: false, error: 'Malformed Stripe-Signature header.' };
  }

  if (Math.abs(nowSec - timestamp) > toleranceSec) {
    return { ok: false, error: 'Stripe webhook timestamp is outside the allowed tolerance window.' };
  }

  const payload = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  const expected = createHmac('sha256', webhookSecret).update(`${timestamp}.${payload}`).digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  for (const sig of signatures) {
    const candidateBuf = Buffer.from(sig, 'hex');
    if (candidateBuf.length === expectedBuf.length && timingSafeEqual(candidateBuf, expectedBuf)) {
      return { ok: true, timestamp };
    }
  }

  return { ok: false, error: 'Invalid Stripe webhook signature.' };
}

/**
 * Resolves the authoritative renewal ISO timestamp from a Stripe subscription or checkout payload.
 * When a 14-month annual subscription uses `trial_end`, `trial_end` holds the exact 14-month
 * renewal timestamp until the first renewal invoice fires.
 */
export function resolveStripePeriodEndIso(obj: Record<string, unknown>, fallbackIso?: string): string | null {
  const trialEnd = typeof obj.trial_end === 'number' && obj.trial_end > 0 ? obj.trial_end : null;
  const currentPeriodEnd =
    typeof obj.current_period_end === 'number' && obj.current_period_end > 0 ? obj.current_period_end : null;
  const bestUnix =
    trialEnd && (!currentPeriodEnd || trialEnd > currentPeriodEnd) ? trialEnd : currentPeriodEnd;
  if (bestUnix) {
    return new Date(bestUnix * 1000).toISOString();
  }
  const metadata = obj.metadata as Record<string, unknown> | undefined;
  if (typeof metadata?.calculated_renewal_iso === 'string' && !Number.isNaN(Date.parse(metadata.calculated_renewal_iso))) {
    return metadata.calculated_renewal_iso;
  }
  return fallbackIso ?? null;
}

async function callStripeCheckoutApi(
  secretKey: string,
  params: URLSearchParams
): Promise<{ ok: true; id: string; url: string } | { ok: false; status: number; error: string }> {
  try {
    const response = await fetch(`${STRIPE_API_BASE}/checkout/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: params.toString(),
    });
    const data = (await response.json().catch(() => null)) as
      | { id?: string; url?: string; error?: { message?: string } }
      | null;
    if (!response.ok || !data?.id || !data?.url) {
      return {
        ok: false,
        status: response.status >= 400 && response.status < 500 ? 400 : 502,
        error: data?.error?.message || 'Stripe Checkout could not create a session right now.',
      };
    }
    return { ok: true, id: data.id, url: data.url };
  } catch {
    return { ok: false, status: 502, error: 'Unable to reach Stripe Checkout API right now.' };
  }
}

async function linkStripeIds(
  ctx: CatalogContext,
  creatorId: string,
  customerId?: string | null,
  subscriptionId?: string | null
): Promise<void> {
  if (customerId) {
    await ctx.repo.putDoc(STRIPE_LINKS, `cus:${customerId}`, { creatorId, updatedAt: new Date().toISOString() });
  }
  if (subscriptionId) {
    await ctx.repo.putDoc(STRIPE_LINKS, `sub:${subscriptionId}`, { creatorId, updatedAt: new Date().toISOString() });
  }
}

async function resolveCreatorFromStripeEvent(
  ctx: CatalogContext,
  obj: Record<string, unknown>
): Promise<string | null> {
  const metadata = obj.metadata as Record<string, unknown> | undefined;
  if (typeof metadata?.creator_id === 'string' && metadata.creator_id.trim()) {
    return metadata.creator_id.trim();
  }
  if (typeof obj.client_reference_id === 'string' && obj.client_reference_id.trim()) {
    return obj.client_reference_id.trim();
  }
  const subId =
    typeof obj.subscription === 'string'
      ? obj.subscription
      : typeof obj.id === 'string' && obj.id.startsWith('sub_')
        ? obj.id
        : null;
  if (subId) {
    const link = await ctx.repo.getDoc<{ creatorId?: string }>(STRIPE_LINKS, `sub:${subId}`);
    if (link?.creatorId) return link.creatorId;
  }
  const cusId = typeof obj.customer === 'string' ? obj.customer : null;
  if (cusId) {
    const link = await ctx.repo.getDoc<{ creatorId?: string }>(STRIPE_LINKS, `cus:${cusId}`);
    if (link?.creatorId) return link.creatorId;
  }
  return null;
}

export interface StripeEventResult {
  handled: boolean;
  duplicate?: boolean;
  eventType: string;
  creatorId?: string | null;
  action?: string;
}

/**
 * Processes a verified Stripe webhook event idempotently, keeping All-Access Pro
 * `currentPeriodEnd` (including the 14-month annual first term) and `$10` rollover
 * Top-Up balances synced in `credits.ts`.
 */
export async function applyStripeWebhookEvent(
  ctx: CatalogContext,
  event: { id?: string; type?: string; data?: { object?: Record<string, unknown> } }
): Promise<StripeEventResult> {
  const eventId = typeof event.id === 'string' && event.id.trim() ? event.id.trim() : '';
  const eventType = typeof event.type === 'string' ? event.type : 'unknown';
  const obj = (event.data?.object ?? {}) as Record<string, unknown>;

  if (eventId) {
    const fresh = await ctx.repo.insertDocUnique(STRIPE_EVENTS, eventId, {
      type: eventType,
      receivedAt: new Date().toISOString(),
    });
    if (!fresh) {
      return { handled: true, duplicate: true, eventType, action: 'duplicate_ignored' };
    }
  }

  const creatorId = await resolveCreatorFromStripeEvent(ctx, obj);
  if (!creatorId) {
    return { handled: false, eventType, creatorId: null, action: 'no_creator_match' };
  }

  const metadata = (obj.metadata ?? {}) as Record<string, unknown>;
  const customerId = typeof obj.customer === 'string' ? obj.customer : null;
  const subscriptionId =
    typeof obj.subscription === 'string'
      ? obj.subscription
      : typeof obj.id === 'string' && obj.id.startsWith('sub_')
        ? obj.id
        : null;

  if (eventType === 'checkout.session.completed') {
    const kind = metadata.kind === 'topup' || obj.mode === 'payment' ? 'topup' : 'subscription';
    if (kind === 'topup') {
      const packs = Math.max(1, Math.min(10, Number(metadata.packs) || 1));
      await addTopUpPack(ctx, creatorId, packs);
      return { handled: true, eventType, creatorId, action: `topup_added_${packs}` };
    }

    const interval = normalizeBillingInterval(metadata.billing_interval);
    const termMonths =
      Number(metadata.term_months) || (interval === 'annual' ? ANNUAL_RENEWAL_MONTHS : 1);
    const fallbackIso =
      interval === 'annual' ? computeAnnualRenewalDate().toISOString() : periodResetsAt();
    const currentPeriodEnd = resolveStripePeriodEndIso(obj, fallbackIso);

    await linkStripeIds(ctx, creatorId, customerId, subscriptionId);
    await setMembership(ctx, creatorId, 'pro', 'billing', {
      billingInterval: interval,
      termMonths,
      currentPeriodEnd,
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
    });
    return { handled: true, eventType, creatorId, action: `subscription_activated_${interval}` };
  }

  if (eventType === 'customer.subscription.created' || eventType === 'customer.subscription.updated') {
    const status = typeof obj.status === 'string' ? obj.status : 'active';
    const isActive = status === 'active' || status === 'trialing' || status === 'past_due';
    const interval = normalizeBillingInterval(metadata.billing_interval);
    const termMonths =
      Number(metadata.term_months) || (interval === 'annual' ? ANNUAL_RENEWAL_MONTHS : 1);
    const currentPeriodEnd = resolveStripePeriodEndIso(obj);

    await linkStripeIds(ctx, creatorId, customerId, subscriptionId);
    if (isActive) {
      await setMembership(ctx, creatorId, 'pro', 'billing', {
        billingInterval: interval,
        termMonths,
        currentPeriodEnd,
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscriptionId,
      });
      return { handled: true, eventType, creatorId, action: `subscription_synced_${status}` };
    }
    await setMembership(ctx, creatorId, 'trial', 'billing', {
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
    });
    return { handled: true, eventType, creatorId, action: `subscription_ended_${status}` };
  }

  if (eventType === 'customer.subscription.deleted') {
    await setMembership(ctx, creatorId, 'trial', 'billing', {
      stripeCustomerId: customerId,
      stripeSubscriptionId: null,
    });
    return { handled: true, eventType, creatorId, action: 'subscription_canceled' };
  }

  if (eventType === 'invoice.paid') {
    const lines = (obj.lines as { data?: Array<{ period?: { end?: number } }> } | undefined)?.data;
    const lineEnd = lines?.[0]?.period?.end;
    const currentPeriodEnd =
      typeof lineEnd === 'number' && lineEnd > 0
        ? new Date(lineEnd * 1000).toISOString()
        : resolveStripePeriodEndIso(obj);
    if (currentPeriodEnd) {
      const interval = normalizeBillingInterval(metadata.billing_interval);
      await setMembership(ctx, creatorId, 'pro', 'billing', {
        billingInterval: interval,
        currentPeriodEnd,
        stripeCustomerId: customerId,
        stripeSubscriptionId: subscriptionId,
      });
      return { handled: true, eventType, creatorId, action: 'invoice_period_synced' };
    }
  }

  return { handled: false, eventType, creatorId, action: 'ignored' };
}

/**
 * Registers Stripe Checkout, Top-Up Checkout, Webhook, and Billing Status endpoints.
 */
export function registerStripeBillingRoutes(
  app: import('express').Express,
  deps: {
    getContext: () => Promise<CatalogContext>;
    originGuard: import('express').RequestHandler;
    rateLimiter: import('express').RequestHandler;
  }
): void {
  const { getContext, originGuard, rateLimiter } = deps;

  /** Public, secret-free billing capability snapshot for the pricing page and studio modal. */
  app.get('/api/billing/status', (_req: Request, res: Response) => {
    const cfg = getStripeConfig();
    const now = new Date();
    res.json({
      entityName: ENTITY_NAME,
      mode: cfg.liveMode ? 'live' : 'preview',
      allowPromotionCodes: true,
      monthlyPriceUsd: ALL_ACCESS_PRO_PLAN.monthly,
      annualPriceUsd: ALL_ACCESS_PRO_PLAN.annual ?? 399,
      annualRenewalMonths: ANNUAL_RENEWAL_MONTHS,
      annualFreeMonths: ANNUAL_FREE_MONTHS,
      annualFirstTermCapacity: ANNUAL_FIRST_TERM_CAPACITY,
      monthlyGenerations: ALL_ACCESS_PRO_PLAN.credits,
      topUpPriceUsd: TOP_UP.price,
      topUpGenerations: TOP_UP.credits,
      calculatedAnnualRenewalIso: computeAnnualRenewalDate(now).toISOString(),
      calculatedAnnualRenewalFormatted: formatAnnualRenewalDateLong(now),
      annualRenewalNotice: formatAnnualRenewalNotice(now),
    });
  });

  /**
   * POST /api/create-checkout-session
   * Creates an environment-driven Stripe Checkout Session (or safe preview activation when
   * STRIPE_SECRET_KEY is unset) for Monthly ($39.95/mo) or Annual ($399/yr — 14 months included).
   */
  app.post('/api/create-checkout-session', originGuard, rateLimiter, async (req: Request, res: Response) => {
    const interval = normalizeBillingInterval(req.body?.interval);
    const returnPath = sanitizeReturnPath(req.body?.returnPath);
    const config = getStripeConfig();
    const origin = resolveSafeOrigin(req);
    const now = new Date();

    let ctx: CatalogContext | null = null;
    let creatorId: string | null = null;
    try {
      ctx = await getContext();
      creatorId = readSessionCreatorId(req, ctx.sessionSecret);
    } catch {
      /* offline fallback: preview response still works without DB */
    }

    const built = buildSubscriptionCheckoutParams({
      interval,
      creatorId,
      origin,
      returnPath,
      config,
      now,
    });

    if (config.liveMode) {
      const created = await callStripeCheckoutApi(config.secretKey, built.params);
      if ('error' in created) {
        return res.status(created.status).json({ error: created.error });
      }
      return res.json({
        mode: 'live',
        mock: false,
        sessionId: created.id,
        url: created.url,
        interval,
        entityName: ENTITY_NAME,
        allowPromotionCodes: true,
        termMonths: built.termMonths,
        termTotalCapacity: built.termTotalCapacity,
        renewalDateIso: built.renewalDate.toISOString(),
        renewalDateFormatted: formatAnnualRenewalDateLong(now),
        annualRenewalNotice: interval === 'annual' ? formatAnnualRenewalNotice(now) : undefined,
      });
    }

    // Safe local preview / mock mode when STRIPE_SECRET_KEY is unset.
    let credits: CreditBalance | undefined;
    if (ctx && creatorId) {
      const creator = await ctx.repo.getCreatorById(creatorId);
      if (creator) {
        await setMembership(ctx, creatorId, 'pro', 'billing', {
          billingInterval: interval,
          termMonths: built.termMonths,
          currentPeriodEnd: built.renewalDate.toISOString(),
        });
        credits = await creditBalance(ctx, creatorId, now);
      }
    }

    const sessionId = `cs_preview_${randomUUID().slice(0, 12)}`;
    const renewalFormatted = formatAnnualRenewalDateLong(now);
    const previewMessage =
      interval === 'annual'
        ? `Preview Checkout ready (${ENTITY_NAME}) — ${formatAnnualRenewalNotice(now)}. ${
            credits
              ? `All-Access Pro Annual is now active (${built.termTotalCapacity} generations over ${ANNUAL_RENEWAL_MONTHS} months, 60/mo).`
              : 'Open the studio and choose a handle to activate your 14-month preview allowance.'
          }`
        : `Preview Checkout ready (${ENTITY_NAME}) — $39.95/month All-Access Pro (promo codes enabled in live Stripe). ${
            credits
              ? 'All-Access Pro Monthly (60 generations/mo) is now active.'
              : 'Open the studio and choose a handle to activate your monthly preview allowance.'
          }`;

    return res.json({
      mode: 'preview',
      mock: true,
      sessionId,
      url: `${origin}${returnPath}?checkout=preview&interval=${interval}&session_id=${sessionId}`,
      interval,
      entityName: ENTITY_NAME,
      allowPromotionCodes: true,
      termMonths: built.termMonths,
      termTotalCapacity: built.termTotalCapacity,
      renewalDateIso: built.renewalDate.toISOString(),
      renewalDateFormatted: renewalFormatted,
      annualRenewalNotice: interval === 'annual' ? formatAnnualRenewalNotice(now) : undefined,
      message: previewMessage,
      ...(credits ? { credits } : {}),
    });
  });

  /**
   * POST /api/create-topup-session
   * Creates an environment-driven Stripe Checkout Session for the $10.00 Top-Up Pack (+20
   * non-expiring rollover generations), or credits the local preview wallet when Stripe keys are unset.
   */
  app.post('/api/create-topup-session', originGuard, rateLimiter, async (req: Request, res: Response) => {
    const rawPacks = Number(req.body?.packs ?? 1);
    const returnPath = sanitizeReturnPath(req.body?.returnPath);
    const config = getStripeConfig();
    const origin = resolveSafeOrigin(req);

    let ctx: CatalogContext | null = null;
    let creatorId: string | null = null;
    try {
      ctx = await getContext();
      creatorId = readSessionCreatorId(req, ctx.sessionSecret);
    } catch {
      /* offline fallback */
    }

    const built = buildTopUpCheckoutParams({
      packs: rawPacks,
      creatorId,
      origin,
      returnPath,
      config,
    });

    if (config.liveMode) {
      const created = await callStripeCheckoutApi(config.secretKey, built.params);
      if ('error' in created) {
        return res.status(created.status).json({ error: created.error });
      }
      return res.json({
        mode: 'live',
        mock: false,
        sessionId: created.id,
        url: created.url,
        packs: built.safePacks,
        creditsAdded: built.creditsAdded,
        amountUsd: built.amountUsd,
        entityName: ENTITY_NAME,
        allowPromotionCodes: true,
      });
    }

    let credits: CreditBalance | undefined;
    let added = built.creditsAdded;
    if (ctx && creatorId) {
      const creator = await ctx.repo.getCreatorById(creatorId);
      if (creator) {
        const result = await addTopUpPack(ctx, creatorId, built.safePacks);
        credits = result.balance;
        added = result.added;
      }
    }

    const sessionId = `cs_preview_topup_${randomUUID().slice(0, 10)}`;
    const previewMessage = credits
      ? `Preview Top-Up complete (${ENTITY_NAME}) — added +${added} non-expiring rollover generations ($${built.amountUsd.toFixed(2)}).`
      : `Preview Top-Up ready (${ENTITY_NAME}) — $${built.amountUsd.toFixed(2)} for +${added} non-expiring rollover generations. Open the studio and choose a handle to credit your wallet.`;

    return res.json({
      mode: 'preview',
      mock: true,
      sessionId,
      url: `${origin}${returnPath}?checkout=topup-preview&packs=${built.safePacks}&session_id=${sessionId}`,
      packs: built.safePacks,
      creditsAdded: added,
      amountUsd: built.amountUsd,
      entityName: ENTITY_NAME,
      allowPromotionCodes: true,
      message: previewMessage,
      ...(credits ? { credits } : {}),
    });
  });

  /**
   * POST /api/stripe/webhook
   * Verifies `Stripe-Signature` against `req.rawBody` using `STRIPE_WEBHOOK_SECRET` and
   * updates membership `currentPeriodEnd` / Top-Up rollover wallets idempotently.
   */
  app.post('/api/stripe/webhook', async (req: Request, res: Response) => {
    const config = getStripeConfig();
    if (!config.webhookConfigured) {
      return res.status(503).json({
        error: 'Stripe webhook secret is not configured on this server yet.',
      });
    }

    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!rawBody || rawBody.length === 0) {
      return res.status(400).json({ error: 'Missing raw webhook body for signature verification.' });
    }

    const verification = verifyStripeWebhookSignature(
      rawBody,
      req.header('stripe-signature'),
      config.webhookSecret
    );
    if ('error' in verification) {
      return res.status(400).json({ error: verification.error });
    }

    let event: { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload in Stripe webhook.' });
    }

    try {
      const ctx = await getContext();
      const result = await applyStripeWebhookEvent(ctx, event);
      return res.status(200).json({ received: true, ...result });
    } catch (err) {
      console.error('Stripe webhook processing error:', err instanceof Error ? err.message : err);
      return res.status(500).json({ error: 'Failed to process Stripe webhook event.' });
    }
  });
}
