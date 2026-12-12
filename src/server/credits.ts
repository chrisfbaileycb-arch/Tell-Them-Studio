import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import {
  ALL_ACCESS_PRO_PLAN,
  ANNUAL_RENEWAL_MONTHS,
  BillingInterval,
  CREDIT_COSTS,
  CreditAction,
  DURATION_CREDIT_TABLE,
  DurationAudioMode,
  DurationLockSeconds,
  FREE_TRIAL_GENERATIONS,
  PlanId,
  TOP_UP,
  computeAnnualRenewalDate,
  creditCost,
  durationCreditCost,
  normalizePlanId,
  planById,
} from '../config/plans';
import type { StoredCreator } from '../types/community';
import type { CatalogContext } from './catalog/factory';
import { readSessionCreatorId } from './session';

/**
 * Server-side generation metering for Tell Them Studio.
 *
 * Metering rules:
 * - Every audio render attempt (Social Music & Jingle Studio or Marketing & Video Pitch Studio
 *   ElevenLabs MP3) consumes 1 generation.
 * - Script polishing, lyric drafting, duration detection, browser .mp4 video muxing, and 5-tag
 *   SEO caption generation consume 0 generations (unlimited).
 * - New visitors receive 3 free trial generations; All-Access Pro ($39.95/mo or $399/yr — 14 months)
 *   includes 60 generations per billing cycle (840 total capacity across the 14-month annual first term).
 * - Purchased $10.00 Top-Up Packs (+20 generations) never expire, roll over across billing cycles,
 *   and are drawn down ONLY after the monthly/trial allowance reaches 0.
 * - Failed renders or placeholder fallbacks refund the exact bucket (monthly or top-up) automatically.
 */

export const MEMBERSHIPS = 'memberships';
export const TOPUP_WALLETS = 'topup_wallets';
/** Short-lived receipts that let a paid render fetch its own title and cover art at no extra cost. */
export const RENDER_RECEIPTS = 'render_receipts';
const RECEIPT_TTL_MS = 30 * 60 * 1000;

export interface Membership {
  creatorId: string;
  planId: PlanId;
  updatedAt: string;
  /** Who set it: `default` (3 free trial generations), `admin`, or `billing`. */
  source: 'default' | 'admin' | 'billing';
  /** Active billing cadence for paid All-Access Pro memberships. */
  billingInterval?: BillingInterval;
  /** Covered months in the current term (1 for monthly, 14 for annual first term). */
  termMonths?: number;
  /** ISO date for the next subscription renewal (synced from Stripe `current_period_end` / `trial_end`). */
  currentPeriodEnd?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
}

export interface SetMembershipOptions {
  billingInterval?: BillingInterval;
  termMonths?: number;
  currentPeriodEnd?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
}

export interface TopUpWallet {
  creatorId: string;
  /** Non-expiring rollover generations remaining from $10 Top-Up Packs. */
  remaining: number;
  /** Lifetime total generations purchased via Top-Up Packs. */
  purchasedTotal: number;
  updatedAt: string;
}

export interface CreditBalance {
  planId: PlanId;
  planName: string;
  /** Active billing interval for Pro members (`monthly` | `annual`), or null on Free Trial. */
  billingInterval: BillingInterval | null;
  /** Covered months in the current Pro term (1 for monthly, 14 for annual first term). */
  termMonths: number | null;
  /** Total generation capacity across the current term (e.g. 60/mo × 14 months = 840 on annual). */
  termTotalCapacity: number | null;
  /** Next billing renewal date (ISO string), synced from Stripe webhook or calculated at checkout. */
  currentPeriodEnd: string | null;
  /** Billing period, UTC calendar month `YYYY-MM`. */
  period: string;
  /** Monthly (60 for All-Access Pro) or trial (3) allowance. */
  allowance: number;
  /** Generations consumed from the monthly/trial allowance in `period`. */
  used: number;
  /** Remaining generations in the current monthly/trial allowance. */
  monthlyRemaining: number;
  /** Non-expiring rollover generations remaining from $10 Top-Up Packs. */
  topupRemaining: number;
  /** Lifetime total Top-Up Pack generations added. */
  topupPurchasedTotal: number;
  /** Total available generations (`monthlyRemaining + topupRemaining`). */
  remaining: number;
  /** ISO time the monthly allowance resets (start of the next UTC month). */
  resetsAt: string;
  costs: { id: CreditAction; label: string; credits: number }[];
  durationCredits?: typeof DURATION_CREDIT_TABLE;
  topUpPack: { price: number; credits: number; expires: boolean };
  trialGenerations: number;
}

export interface CreditReservationOptions {
  durationSeconds?: DurationLockSeconds;
  mode?: DurationAudioMode;
}

/** Resolves the generation charge for an action (1 per audio render, 0 for unlimited tools). */
export function resolveCreditCost(action: CreditAction, options?: CreditReservationOptions): number {
  if (action === 'lyrics') return 0;
  if (options?.durationSeconds) {
    const mode: DurationAudioMode =
      options.mode ?? (action === 'commercial' ? 'voiceover-jingle-bed' : 'custom-song');
    return durationCreditCost(options.durationSeconds, mode);
  }
  return creditCost(action);
}

const RECEIPT_USES = 'render_receipt_uses';

interface RenderReceipt {
  creatorId: string;
  expiresAt: number;
}

/** Per-creator async serialization so concurrent rollover top-up deductions never race. */
const creatorLocks = new Map<string, Promise<void>>();

async function withCreatorLock<T>(creatorId: string, fn: () => Promise<T>): Promise<T> {
  const prev = creatorLocks.get(creatorId) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => next);
  creatorLocks.set(creatorId, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (creatorLocks.get(creatorId) === chained) {
      creatorLocks.delete(creatorId);
    }
  }
}

export const creditPeriod = (now = new Date()): string =>
  `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

export const periodResetsAt = (now = new Date()): string =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();

export const isPlanId = (v: unknown): v is PlanId =>
  v === 'trial' || v === 'pro' || v === 'free' || v === 'creator' || v === 'business';

export async function getMembership(ctx: CatalogContext, creatorId: string): Promise<Membership> {
  const stored = await ctx.repo.getDoc<Membership>(MEMBERSHIPS, creatorId);
  if (stored && isPlanId(stored.planId)) {
    return { ...stored, planId: normalizePlanId(stored.planId) };
  }
  return { creatorId, planId: 'trial', updatedAt: new Date(0).toISOString(), source: 'default' };
}

export async function setMembership(
  ctx: CatalogContext,
  creatorId: string,
  planId: PlanId | string,
  source: Membership['source'],
  options?: SetMembershipOptions
): Promise<Membership> {
  const normalized = normalizePlanId(planId);
  const existing = await ctx.repo.getDoc<Membership>(MEMBERSHIPS, creatorId);
  const now = new Date();

  let billingInterval: BillingInterval | undefined;
  let termMonths: number | undefined;
  let currentPeriodEnd: string | null | undefined;

  if (normalized === 'pro') {
    billingInterval = options?.billingInterval ?? existing?.billingInterval ?? 'monthly';
    termMonths = options?.termMonths ?? (billingInterval === 'annual' ? ANNUAL_RENEWAL_MONTHS : 1);
    currentPeriodEnd =
      options?.currentPeriodEnd !== undefined
        ? options.currentPeriodEnd
        : billingInterval === 'annual'
          ? computeAnnualRenewalDate(now).toISOString()
          : periodResetsAt(now);
  } else {
    billingInterval = undefined;
    termMonths = undefined;
    currentPeriodEnd = null;
  }

  const membership: Membership = {
    creatorId,
    planId: normalized,
    updatedAt: now.toISOString(),
    source,
    ...(billingInterval ? { billingInterval } : {}),
    ...(termMonths ? { termMonths } : {}),
    ...(currentPeriodEnd !== undefined ? { currentPeriodEnd } : {}),
    stripeCustomerId:
      options?.stripeCustomerId !== undefined ? options.stripeCustomerId : (existing?.stripeCustomerId ?? null),
    stripeSubscriptionId:
      options?.stripeSubscriptionId !== undefined
        ? options.stripeSubscriptionId
        : (existing?.stripeSubscriptionId ?? null),
  };
  await ctx.repo.putDoc(MEMBERSHIPS, creatorId, membership, { k1: normalized });
  return membership;
}

export async function getTopUpWallet(ctx: CatalogContext, creatorId: string): Promise<TopUpWallet> {
  const stored = await ctx.repo.getDoc<TopUpWallet>(TOPUP_WALLETS, creatorId);
  if (stored && typeof stored.remaining === 'number') {
    return {
      creatorId,
      remaining: Math.max(0, Math.floor(stored.remaining)),
      purchasedTotal: Math.max(0, Math.floor(stored.purchasedTotal || 0)),
      updatedAt: stored.updatedAt || new Date().toISOString(),
    };
  }
  return { creatorId, remaining: 0, purchasedTotal: 0, updatedAt: new Date(0).toISOString() };
}

/**
 * Adds one or more $10.00 Top-Up Packs (+20 non-expiring rollover generations per pack).
 * Top-up generations roll over across billing cycles and are only drawn down after the
 * monthly 60-generation allowance (or 3-generation trial) is exhausted.
 */
export async function addTopUpPack(
  ctx: CatalogContext,
  creatorId: string,
  packs = 1
): Promise<{ wallet: TopUpWallet; balance: CreditBalance; added: number }> {
  const safePacks = Math.max(1, Math.min(10, Math.floor(packs)));
  const added = safePacks * TOP_UP.credits;
  const wallet = await withCreatorLock(creatorId, async () => {
    const current = await getTopUpWallet(ctx, creatorId);
    const updated: TopUpWallet = {
      creatorId,
      remaining: current.remaining + added,
      purchasedTotal: current.purchasedTotal + added,
      updatedAt: new Date().toISOString(),
    };
    await ctx.repo.putDoc(TOPUP_WALLETS, creatorId, updated, { k1: creatorId });
    return updated;
  });
  const balance = await creditBalance(ctx, creatorId);
  return { wallet, balance, added };
}

export async function creditBalance(ctx: CatalogContext, creatorId: string, now = new Date()): Promise<CreditBalance> {
  const [membership, wallet] = await Promise.all([
    getMembership(ctx, creatorId),
    getTopUpWallet(ctx, creatorId),
  ]);
  const plan = planById(membership.planId);
  const period = creditPeriod(now);
  const used = await ctx.repo.getCreditUsage(creatorId, period);
  const monthlyRemaining = Math.max(0, plan.credits - used);
  const topupRemaining = Math.max(0, wallet.remaining);
  const billingInterval: BillingInterval | null =
    plan.id === 'pro' ? (membership.billingInterval ?? 'monthly') : null;
  const termMonths: number | null =
    plan.id === 'pro'
      ? (membership.termMonths ?? (billingInterval === 'annual' ? ANNUAL_RENEWAL_MONTHS : 1))
      : null;
  const termTotalCapacity: number | null =
    plan.id === 'pro' && termMonths ? plan.credits * termMonths : null;
  const currentPeriodEnd: string | null =
    plan.id === 'pro' ? (membership.currentPeriodEnd ?? periodResetsAt(now)) : null;

  return {
    planId: plan.id,
    planName: plan.name,
    billingInterval,
    termMonths,
    termTotalCapacity,
    currentPeriodEnd,
    period,
    allowance: plan.credits,
    used,
    monthlyRemaining,
    topupRemaining,
    topupPurchasedTotal: wallet.purchasedTotal,
    remaining: monthlyRemaining + topupRemaining,
    resetsAt: periodResetsAt(now),
    costs: CREDIT_COSTS.map((c) => ({ id: c.id, label: c.label, credits: c.credits })),
    durationCredits: DURATION_CREDIT_TABLE,
    topUpPack: { price: TOP_UP.price, credits: TOP_UP.credits, expires: TOP_UP.expires },
    trialGenerations: FREE_TRIAL_GENERATIONS,
  };
}

/** A successful reservation. Call `refund()` when the provider produced nothing real. */
export interface CreditHold {
  creator: StoredCreator;
  action: CreditAction;
  cost: number;
  period: string;
  bucket: 'free' | 'monthly' | 'topup';
  /** Idempotent: a hold can be refunded at most once. */
  refund(): Promise<void>;
  /** Balance after this hold (and after a refund, once refunded). */
  balance(): Promise<CreditBalance>;
}

export type ReserveOutcome =
  | { ok: true; hold: CreditHold }
  | { ok: false; status: number; body: Record<string, unknown> };

/**
 * Resolves the signed-in creator and atomically reserves generations for `action`.
 * - 0-generation actions (script polishing, lyric studio, SEO captions) never consume allowance.
 * - 1-generation audio renders draw from the monthly/trial allowance FIRST.
 * - Only when the monthly allowance is 0 are non-expiring rollover Top-Up Pack generations drawn.
 */
export async function reserveCredits(
  getContext: () => Promise<CatalogContext>,
  req: Request,
  action: CreditAction,
  options?: CreditReservationOptions
): Promise<ReserveOutcome> {
  let ctx: CatalogContext;
  try {
    ctx = await getContext();
  } catch {
    return {
      ok: false,
      status: 503,
      body: {
        error: 'Generation is unavailable because the account service is offline. Your library still works locally.',
        code: 'credits_unavailable',
      },
    };
  }
  const creatorId = readSessionCreatorId(req, ctx.sessionSecret);
  const creator = creatorId ? await ctx.repo.getCreatorById(creatorId) : null;
  if (!creator) {
    return {
      ok: false,
      status: 401,
      body: {
        error: `Choose your creator handle to start with ${FREE_TRIAL_GENERATIONS} free trial generations (or ${ALL_ACCESS_PRO_PLAN.credits}/mo with All-Access Pro).`,
        code: 'session_required',
      },
    };
  }

  const cost = resolveCreditCost(action, options);
  const now = new Date();
  const period = creditPeriod(now);

  // Unlimited 0-generation actions (script polishing, lyric drafting, SEO captions)
  if (cost === 0) {
    const hold: CreditHold = {
      creator,
      action,
      cost: 0,
      period,
      bucket: 'free',
      async refund() {
        /* 0-generation action: nothing to refund */
      },
      balance: () => creditBalance(ctx, creator.id),
    };
    return { ok: true, hold };
  }

  const membership = await getMembership(ctx, creator.id);
  const plan = planById(membership.planId);

  // 1. Always draw down the monthly (60) or trial (3) allowance first.
  const monthlyResult = await ctx.repo.consumeCredits(creator.id, period, cost, plan.credits);
  if (monthlyResult.ok) {
    let refunded = false;
    const hold: CreditHold = {
      creator,
      action,
      cost,
      period,
      bucket: 'monthly',
      async refund() {
        if (refunded) return;
        refunded = true;
        await ctx.repo.refundCredits(creator.id, period, cost);
      },
      balance: () => creditBalance(ctx, creator.id),
    };
    return { ok: true, hold };
  }

  // 2. Monthly/trial allowance exhausted -> draw from non-expiring rollover Top-Up wallet.
  const topupConsumed = await withCreatorLock(creator.id, async () => {
    const wallet = await getTopUpWallet(ctx, creator.id);
    if (wallet.remaining < cost) return false;
    const updated: TopUpWallet = {
      ...wallet,
      remaining: wallet.remaining - cost,
      updatedAt: new Date().toISOString(),
    };
    await ctx.repo.putDoc(TOPUP_WALLETS, creator.id, updated, { k1: creator.id });
    return true;
  });

  if (topupConsumed) {
    let refunded = false;
    const hold: CreditHold = {
      creator,
      action,
      cost,
      period,
      bucket: 'topup',
      async refund() {
        if (refunded) return;
        refunded = true;
        await withCreatorLock(creator.id, async () => {
          const wallet = await getTopUpWallet(ctx, creator.id);
          await ctx.repo.putDoc(
            TOPUP_WALLETS,
            creator.id,
            { ...wallet, remaining: wallet.remaining + cost, updatedAt: new Date().toISOString() },
            { k1: creator.id }
          );
        });
      },
      balance: () => creditBalance(ctx, creator.id),
    };
    return { ok: true, hold };
  }

  const balance = await creditBalance(ctx, creator.id, now);
  return {
    ok: false,
    status: 402,
    body: {
      error:
        plan.id === 'trial'
          ? `You have used all ${plan.credits} free trial generations. Upgrade to All-Access Pro ($39.95/mo · 60 generations/mo) or grab a $10.00 Top-Up Pack (+20 rollover generations).`
          : `You have used all ${plan.credits} monthly generations and have 0 rollover top-up generations left. Add a $10.00 Top-Up Pack (+20 generations that never expire) or wait until ${new Date(balance.resetsAt).toUTCString().slice(5, 16)}.`,
      code: 'credits_exhausted',
      credits: balance,
    },
  };
}

/** Sends the failure body from `reserveCredits`. */
export const sendReserveFailure = (res: Response, outcome: Extract<ReserveOutcome, { ok: false }>) =>
  res.status(outcome.status).json(outcome.body);

/** Issues a receipt for a charged render so its title and cover can be generated without another charge. */
export async function issueRenderReceipt(getContext: () => Promise<CatalogContext>, creatorId: string): Promise<string> {
  const ctx = await getContext();
  const now = Date.now();
  for (const row of await ctx.repo.findDocs<RenderReceipt>(RENDER_RECEIPTS, { k1: creatorId, limit: 50 })) {
    if (row.data.expiresAt < now) {
      await ctx.repo.deleteDoc(RENDER_RECEIPTS, row.id);
      await ctx.repo.deleteDoc(RECEIPT_USES, `${row.id}:title`);
      await ctx.repo.deleteDoc(RECEIPT_USES, `${row.id}:cover`);
    }
  }
  const id = randomUUID();
  const receipt: RenderReceipt = { creatorId, expiresAt: now + RECEIPT_TTL_MS };
  await ctx.repo.putDoc(RENDER_RECEIPTS, id, receipt, { k1: creatorId, n1: receipt.expiresAt });
  return id;
}

/**
 * Spends the title or cover allowance of a render receipt. Returns true only for the signed-in
 * creator's own unexpired receipt, and only once per purpose (the unique insert is atomic).
 */
export async function useRenderReceipt(
  getContext: () => Promise<CatalogContext>,
  req: Request,
  renderId: unknown,
  purpose: 'title' | 'cover'
): Promise<boolean> {
  if (typeof renderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(renderId)) return false;
  let ctx: CatalogContext;
  try {
    ctx = await getContext();
  } catch {
    return false;
  }
  const creatorId = readSessionCreatorId(req, ctx.sessionSecret);
  if (!creatorId) return false;
  const receipt = await ctx.repo.getDoc<RenderReceipt>(RENDER_RECEIPTS, renderId);
  if (!receipt || receipt.creatorId !== creatorId || receipt.expiresAt < Date.now()) return false;
  return ctx.repo.insertDocUnique(RECEIPT_USES, `${renderId}:${purpose}`, { at: Date.now() });
}
