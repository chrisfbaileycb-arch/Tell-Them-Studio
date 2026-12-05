/**
 * Browser view of the signed-in creator's monthly generation credits.
 *
 * The server is the only authority: it reserves and deducts credits atomically on every AI
 * request. This store just mirrors the latest balance the server reported (from `/api/credits`
 * or from the `credits` field every metered response carries) so the studio can show it.
 */
import { useSyncExternalStore } from 'react';

export interface CreditBalance {
  planId: string;
  planName: string;
  period: string;
  allowance: number;
  used: number;
  remaining: number;
  resetsAt: string;
  costs: { id: string; label: string; credits: number }[];
}

export type CreditsState =
  | { status: 'unknown' }
  | { status: 'signed-out' }
  | { status: 'ready'; balance: CreditBalance };

let state: CreditsState = { status: 'unknown' };
/** Bumped by every balance update, so a slower `/api/credits` reply never overwrites a newer one. */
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

export const getCreditsState = (): CreditsState => state;

export const subscribeCredits = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useCredits = (): CreditsState => useSyncExternalStore(subscribeCredits, getCreditsState, getCreditsState);

/** Error thrown for metered requests the server refused (no session, no credits left). */
export class CreditError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'CreditError';
  }
}

/**
 * Turns a refused metered response into a readable error and keeps the balance in sync.
 * Returns null when the response was not a credit refusal.
 */
export function creditErrorFrom(status: number, data: { error?: string; code?: string; credits?: unknown } | null): CreditError | null {
  if (data?.credits) noteCredits(data.credits);
  if (status === 401 && data?.code === 'session_required') {
    setState({ status: 'signed-out' });
    return new CreditError(data.error || 'Choose your own creator handle to use your monthly generation credits.', 'session_required');
  }
  if (status === 402 && data?.code === 'credits_exhausted') {
    return new CreditError(data.error || 'You have no generation credits left this month.', 'credits_exhausted');
  }
  if (status === 503 && data?.code === 'credits_unavailable') {
    return new CreditError(data.error || 'Generation is temporarily unavailable.', 'credits_unavailable');
  }
  return null;
}
