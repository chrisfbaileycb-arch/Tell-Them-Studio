/**
 * Browser view of the signed-in creator's monthly generations and non-expiring Top-Up Packs.
 *
 * The server is the only authority: it reserves and deducts 1 generation atomically on every
 * audio render attempt, while script polishing, video muxing, and 5-tag SEO captions use 0.
 */
import { useSyncExternalStore } from 'react';
import type { BillingInterval } from '../config/plans';

export interface CreditBalance {
  planId: string;
  planName: string;
  billingInterval?: BillingInterval | null;
  termMonths?: number | null;
  termTotalCapacity?: number | null;
  currentPeriodEnd?: string | null;
  period: string;
  allowance: number;
  used: number;
  monthlyRemaining?: number;
  topupRemaining?: number;
  topupPurchasedTotal?: number;
  remaining: number;
  resetsAt: string;
  costs: { id: string; label: string; credits: number }[];
  topUpPack?: { price: number; credits: number; expires: boolean };
  trialGenerations?: number;
}

export interface CheckoutSessionResult {
  ok: boolean;
  mode?: 'live' | 'preview';
  url?: string;
  message: string;
  renewalDateFormatted?: string;
  annualRenewalNotice?: string;
  credits?: CreditBalance;
}

export type CreditsState =
  | { status: 'unknown' }
  | { status: 'signed-out' }
  | { status: 'ready'; balance: CreditBalance };

let state: CreditsState = { status: 'unknown' };
let version = 0;
const listeners = new Set<() => void>();

const setState = (next: CreditsState) => {
  version++;
  state = next;
  listeners.forEach((l) => l());
};

const isBalance = (v: unknown): v is CreditBalance =>
  Boolean(v) && typeof (v as CreditBalance).remaining === 'number' && typeof (v as CreditBalance).allowance === 'number';

/** Records a balance reported by any metered API response. */
export function noteCredits(credits: unknown): void {
  if (isBalance(credits)) setState({ status: 'ready', balance: credits });
}

export async function refreshCredits(): Promise<CreditsState> {
  const startedAt = version;
  try {
    const res = await fetch('/api/credits', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const data = res.ok ? await res.json().catch(() => null) : null;
    if (version !== startedAt) return state;
    if (res.status === 401) {
      setState({ status: 'signed-out' });
    } else if (isBalance(data?.credits)) {
      setState({ status: 'ready', balance: data.credits });
    }
  } catch {
    /* offline: keep whatever was last known */
  }
  return state;
}

/**
 * Starts Stripe Checkout (or activates preview mode when Stripe keys are unset) for
 * All-Access Pro Monthly ($39.95/mo) or Annual ($399/yr — 14 months included).
 */
export async function createCheckoutSession(
  interval: BillingInterval,
  returnPath: '/pricing' | '/studio' = '/studio'
): Promise<CheckoutSessionResult> {
  try {
    const res = await fetch('/api/create-checkout-session', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ interval, returnPath }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        message: data?.error || 'Could not start Stripe Checkout right now.',
      };
    }
    if (isBalance(data?.credits)) {
      setState({ status: 'ready', balance: data.credits });
    }
    return {
      ok: true,
      mode: data?.mode === 'live' ? 'live' : 'preview',
      url: typeof data?.url === 'string' ? data.url : undefined,
      renewalDateFormatted: typeof data?.renewalDateFormatted === 'string' ? data.renewalDateFormatted : undefined,
      annualRenewalNotice: typeof data?.annualRenewalNotice === 'string' ? data.annualRenewalNotice : undefined,
      message:
        data?.message ||
        (interval === 'annual'
          ? 'All-Access Pro Annual (14 months included) ready.'
          : 'All-Access Pro Monthly ($39.95/mo) ready.'),
      credits: isBalance(data?.credits) ? data.credits : undefined,
    };
  } catch {
    return { ok: false, message: 'Could not reach the billing server right now.' };
  }
}

/**
 * Starts Stripe Checkout (or credits preview wallet when Stripe keys are unset) for the
 * $10.00 Top-Up Pack (+20 non-expiring rollover generations).
 */
export async function createTopUpSession(
  packs = 1,
  returnPath: '/pricing' | '/studio' = '/studio'
): Promise<CheckoutSessionResult> {
  try {
    const res = await fetch('/api/create-topup-session', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ packs, returnPath }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        message: data?.error || 'Could not start Top-Up Checkout right now.',
      };
    }
    if (isBalance(data?.credits)) {
      setState({ status: 'ready', balance: data.credits });
    }
    return {
      ok: true,
      mode: data?.mode === 'live' ? 'live' : 'preview',
      url: typeof data?.url === 'string' ? data.url : undefined,
      message:
        data?.message ||
        `Added +${data?.creditsAdded ?? 20} rollover generations ($10.00 Top-Up Pack).`,
      credits: isBalance(data?.credits) ? data.credits : undefined,
    };
  } catch {
    return { ok: false, message: 'Could not reach the billing service right now.' };
  }
}

/** Backwards-compatible alias for one-click $10.00 Top-Up Pack (+20 rollover generations). */
export async function purchaseTopUpPack(packs = 1): Promise<CheckoutSessionResult> {
  return createTopUpSession(packs, '/studio');
}

/** Backwards-compatible alias for activating All-Access Pro (defaults to monthly, supports annual). */
export async function activateAllAccessPro(interval: BillingInterval = 'monthly'): Promise<CheckoutSessionResult> {
  return createCheckoutSession(interval, '/studio');
}

export const getCreditsState = (): CreditsState => state;

export const subscribeCredits = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useCredits = (): CreditsState => useSyncExternalStore(subscribeCredits, getCreditsState, getCreditsState);

/** Error thrown for metered requests the server refused (no session, no generations left). */
export class CreditError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'CreditError';
  }
}

export function creditErrorFrom(status: number, data: { error?: string; code?: string; credits?: unknown } | null): CreditError | null {
  if (data?.credits) noteCredits(data.credits);
  if (status === 401 && data?.code === 'session_required') {
    setState({ status: 'signed-out' });
    return new CreditError(
      data.error || 'Choose your own creator handle to start with 3 free trial generations.',
      'session_required'
    );
  }
  if (status === 402 && data?.code === 'credits_exhausted') {
    return new CreditError(
      data.error || 'No generations left in your current allowance. Add a $10.00 Top-Up Pack (+20 rollover generations).',
      'credits_exhausted'
    );
  }
  if (status === 503 && data?.code === 'credits_unavailable') {
    return new CreditError(data.error || 'Generation is temporarily unavailable.', 'credits_unavailable');
  }
  return null;
}
