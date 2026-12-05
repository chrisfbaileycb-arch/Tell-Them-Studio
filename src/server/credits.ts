import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { CREDIT_COSTS, CreditAction, PLANS, PlanId, creditCost, planById } from '../config/plans';
import type { StoredCreator } from '../types/community';
import type { CatalogContext } from './catalog/factory';
import { readSessionCreatorId } from './session';

/**
 * Server-side credit metering for AI generation.
 *
 * Every provider call made with the platform's own (house) API key is paid for out of the
 * signed-in creator's monthly allowance, which comes from their membership plan in
 * `src/config/plans.ts`. Credits are reserved atomically *before* the provider is called and
 * refunded when the request fails or only a labeled placeholder could be produced, so a creator
 * is only ever charged for real output and can never exceed their allowance, even with many
 * requests in flight.
 *
 * Membership plans are stored per creator in the `memberships` document collection. Until
 * billing ships, creators default to the Free plan; a moderator can assign a plan with the
 * admin API (`PUT /api/admin/creators/:handle/plan`).
 */

export const MEMBERSHIPS = 'memberships';
/** Short-lived receipts that let a paid render fetch its own title and cover art at no extra cost. */
export const RENDER_RECEIPTS = 'render_receipts';
const RECEIPT_TTL_MS = 30 * 60 * 1000;

export interface Membership {
  creatorId: string;
  planId: PlanId;
  updatedAt: string;
  /** Who set it: `default` (never assigned), `admin` (moderator API) or, later, `billing`. */
  source: 'default' | 'admin' | 'billing';
}

export interface CreditBalance {
  planId: PlanId;
  planName: string;
  /** Billing period, UTC calendar month `YYYY-MM`. */
  period: string;
  allowance: number;
  used: number;
  remaining: number;
  /** ISO time the allowance resets (start of the next UTC month). */
  resetsAt: string;
  costs: { id: CreditAction; label: string; credits: number }[];
}

const RECEIPT_USES = 'render_receipt_uses';

interface RenderReceipt {
  creatorId: string;
  expiresAt: number;
}

export const creditPeriod = (now = new Date()): string =>
  `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

export const periodResetsAt = (now = new Date()): string =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();

export const isPlanId = (v: unknown): v is PlanId => typeof v === 'string' && PLANS.some((p) => p.id === v);

export async function getMembership(ctx: CatalogContext, creatorId: string): Promise<Membership> {
  const stored = await ctx.repo.getDoc<Membership>(MEMBERSHIPS, creatorId);
  if (stored && isPlanId(stored.planId)) return stored;
  return { creatorId, planId: 'free', updatedAt: new Date(0).toISOString(), source: 'default' };
}

export async function setMembership(
  ctx: CatalogContext,
  creatorId: string,
  planId: PlanId,
  source: Membership['source']
): Promise<Membership> {
  const membership: Membership = { creatorId, planId, updatedAt: new Date().toISOString(), source };
  await ctx.repo.putDoc(MEMBERSHIPS, creatorId, membership, { k1: planId });
  return membership;
}

export async function creditBalance(ctx: CatalogContext, creatorId: string, now = new Date()): Promise<CreditBalance> {
  const membership = await getMembership(ctx, creatorId);
  const plan = planById(membership.planId);
  const period = creditPeriod(now);
  const used = await ctx.repo.getCreditUsage(creatorId, period);
  return {
    planId: plan.id,
    planName: plan.name,
    period,
    allowance: plan.credits,
    used,
    remaining: Math.max(0, plan.credits - used),
    resetsAt: periodResetsAt(now),
    costs: CREDIT_COSTS.map((c) => ({ id: c.id, label: c.label, credits: c.credits })),
  };
}

/** A successful reservation. Call `refund()` when the provider produced nothing real. */
export interface CreditHold {
  creator: StoredCreator;
  action: CreditAction;
  cost: number;
  period: string;
  /** Idempotent: a hold can be refunded at most once. */
  refund(): Promise<void>;
  /** Balance after this hold (and after a refund, once refunded). */
  balance(): Promise<CreditBalance>;
}

export type ReserveOutcome =
  | { ok: true; hold: CreditHold }
  | { ok: false; status: number; body: Record<string, unknown> };

/**
 * Resolves the signed-in creator and atomically reserves the credits for `action`. Never calls
 * the AI provider; the caller does that only after `ok: true`.
 */
export async function reserveCredits(
  getContext: () => Promise<CatalogContext>,
  req: Request,
  action: CreditAction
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
        error: 'Choose your own creator handle to use your monthly generation credits.',
        code: 'session_required',
      },
    };
  }
  const membership = await getMembership(ctx, creator.id);
  const plan = planById(membership.planId);
  const cost = creditCost(action);
  const now = new Date();
  const period = creditPeriod(now);
  const result = await ctx.repo.consumeCredits(creator.id, period, cost, plan.credits);
  if (!result.ok) {
    const balance = await creditBalance(ctx, creator.id, now);
    return {
      ok: false,
      status: 402,
      body: {
        error:
          balance.remaining === 0
            ? `You have used all ${plan.credits} of your ${plan.name} plan credits this month. They reset on ${new Date(balance.resetsAt).toUTCString().slice(5, 16)}.`
            : `This needs ${cost} credit${cost === 1 ? '' : 's'} and you have ${balance.remaining} left this month.`,
        code: 'credits_exhausted',
        credits: balance,
      },
    };
  }
  let refunded = false;
  const hold: CreditHold = {
    creator,
    action,
    cost,
    period,
    async refund() {
      if (refunded) return;
      refunded = true;
      await ctx.repo.refundCredits(creator.id, period, cost);
    },
    balance: () => creditBalance(ctx, creator.id),
  };
  return { ok: true, hold };
}

/** Sends the failure body from `reserveCredits`. */
export const sendReserveFailure = (res: Response, outcome: Extract<ReserveOutcome, { ok: false }>) =>
  res.status(outcome.status).json(outcome.body);

/** Issues a receipt for a charged render so its title and cover can be generated without another charge. */
export async function issueRenderReceipt(getContext: () => Promise<CatalogContext>, creatorId: string): Promise<string> {
  const ctx = await getContext();
  const now = Date.now();
  // Lazy cleanup keeps the collection to a handful of rows per creator.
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
