import React, { useEffect, useMemo, useState } from 'react';
import {
  ALL_ACCESS_PRO_PLAN,
  ANNUAL_FIRST_TERM_CAPACITY,
  ANNUAL_FREE_MONTHS,
  ANNUAL_RENEWAL_MONTHS,
  BillingInterval,
  TOP_UP,
  formatAnnualRenewalNotice,
  formatUsd,
} from '../config/plans';
import { SITE } from '../config/site';
import { useCatalogState } from '../utils/catalogSession';
import {
  createCheckoutSession,
  createTopUpSession,
  refreshCredits,
  useCredits,
} from '../utils/creditsClient';

/**
 * Honest, low-key indicator of whether this session is syncing with the live catalog or
 * working purely locally. Never blocks anything: every workflow also works while offline.
 */
export function CatalogStatus({ className = '' }: { className?: string }) {
  const state = useCatalogState();
  const label =
    state.status === 'online'
      ? 'Live catalog: on'
      : state.status === 'checking'
        ? 'Live catalog: connecting…'
        : state.status === 'needs-handle'
          ? 'Live catalog: choose handle'
          : 'Live catalog: local mode';
  const tone =
    state.status === 'online'
      ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
      : state.status === 'checking'
        ? 'bg-gray-50 text-gray-700 border-gray-200'
        : 'bg-amber-50 text-amber-900 border-amber-200';
  return (
    <span
      data-testid="catalog-status"
      data-catalog-status={state.status}
      title={state.message}
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone} ${className}`}
    >
      {label}
    </span>
  );
}

/** Truthful note for the Listen tabs: only claims live publishing while the catalog is connected. */
export function ListenPreviewNote({ className = '' }: { className?: string }) {
  const state = useCatalogState();
  return (
    <p className={className}>
      {state.status === 'online'
        ? 'Listening to the live community catalog plus this browser’s shared tracks. Only creations that pass moderation are published.'
        : 'Local listening preview · demo activity and this browser’s shared tracks. Nothing is published online.'}
    </p>
  );
}

/**
 * Monthly / trial generation allowance + non-expiring $10.00 Top-Up Pack (+20 Generations)
 * status pill with an in-studio Stripe Checkout modal supporting Monthly ($39.95/mo) and
 * Annual ($399/yr — 14 months included) with dynamic renewal date calculation.
 */
export function CreditStatus({ className = '' }: { className?: string }) {
  const catalog = useCatalogState();
  const credits = useCredits();
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [billingOpen, setBillingOpen] = useState(false);
  const [selectedInterval, setSelectedInterval] = useState<BillingInterval>('annual');

  const annualRenewalNotice = useMemo(() => formatAnnualRenewalNotice(new Date()), [billingOpen]);

  useEffect(() => {
    if (catalog.status === 'online' || catalog.status === 'needs-handle') void refreshCredits();
  }, [catalog.status, catalog.handle]);

  const handleTopUp = async () => {
    setBusy(true);
    const res = await createTopUpSession(1, '/studio');
    setBusy(false);
    if (res.ok && res.mode === 'live' && res.url) {
      window.location.assign(res.url);
      return;
    }
    setFlash(res.message);
    window.setTimeout(() => setFlash(null), 6000);
  };

  const handleCheckout = async (interval: BillingInterval) => {
    setBusy(true);
    const res = await createCheckoutSession(interval, '/studio');
    setBusy(false);
    if (res.ok && res.mode === 'live' && res.url) {
      window.location.assign(res.url);
      return;
    }
    setBillingOpen(false);
    setFlash(res.message);
    window.setTimeout(() => setFlash(null), 7000);
  };

  let label: string;
  let title: string;
  let tone = 'bg-gray-50 text-gray-700 border-gray-200';

  if (credits.status === 'ready' && catalog.status === 'online') {
    const b = credits.balance;
    const resets = new Date(b.resetsAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const monthlyRem = b.monthlyRemaining ?? Math.max(0, b.allowance - b.used);
    const topupRem = b.topupRemaining ?? 0;
    const renewalShort =
      b.planId === 'pro' && b.billingInterval === 'annual' && b.currentPeriodEnd
        ? new Date(b.currentPeriodEnd).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            timeZone: 'UTC',
          })
        : null;
    const planTag =
      b.planId === 'pro'
        ? b.billingInterval === 'annual'
          ? 'All-Access Pro Annual'
          : 'All-Access Pro'
        : 'Trial';
    label =
      topupRem > 0
        ? `${planTag}: ${monthlyRem}/${b.allowance} + ${topupRem} rollover`
        : `${planTag}: ${monthlyRem}/${b.allowance} gens left`;
    title = renewalShort
      ? `${b.planName} (14-month term · renews ${renewalShort} · ${b.termTotalCapacity ?? ANNUAL_FIRST_TERM_CAPACITY} total capacity) · 60/mo resets ${resets}`
      : `${b.planName} · 1 gen per audio render · scripts, muxing & SEO captions are unlimited · resets ${resets}`;
    if (b.remaining === 0) tone = 'bg-amber-50 text-amber-900 border-amber-200';
  } else if (catalog.status === 'checking') {
    label = 'Generations: checking…';
    title = 'Connecting to your creator account.';
  } else {
    label = '3 free trial gens · choose handle';
    title = 'Start with 3 free trial audio generations (or 60/mo with All-Access Pro $39.95/mo). Choose your creator handle to track generations.';
    tone = 'bg-amber-50 text-amber-900 border-amber-200';
  }

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <span
        data-testid="credit-status"
        data-credits-remaining={credits.status === 'ready' ? credits.balance.remaining : undefined}
        title={title}
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone}`}
      >
        {label}
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => setBillingOpen(true)}
        data-testid="activate-pro-btn"
        className="rounded-full border border-purple-500/60 bg-purple-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-purple-200 hover:bg-purple-900/70"
      >
        {credits.status === 'ready' && credits.balance.planId === 'pro' ? 'Plan & Renewal' : 'Upgrade Pro (60/mo)'}
      </button>
      {credits.status === 'ready' && catalog.status === 'online' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleTopUp()}
          data-testid="topup-pack-btn"
          title="Add 20 non-expiring rollover generations ($10.00). Drawn down only after your monthly allowance reaches 0."
          className="rounded-full border border-emerald-500/50 bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/60"
        >
          +$10 Top-Up (+20)
        </button>
      )}
      {flash && (
        <span role="status" data-testid="credit-flash" className="text-[11px] text-emerald-300">
          {flash}
        </span>
      )}

      {billingOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="studio-billing-title"
          data-testid="studio-billing-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBillingOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900 p-6 text-slate-100 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-purple-300">
                  Everybody is a Pro · {SITE.legal.entityName || 'Signal F Holdings LLC'}
                </p>
                <h2 id="studio-billing-title" className="mt-1 text-xl font-bold text-white">
                  All-Access Pro Membership
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setBillingOpen(false)}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Close
              </button>
            </div>

            <div
              className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-1.5 sm:grid-cols-2"
              role="group"
              aria-label="Choose billing cadence"
            >
              <button
                type="button"
                data-testid="studio-billing-monthly"
                aria-pressed={selectedInterval === 'monthly'}
                onClick={() => setSelectedInterval('monthly')}
                className={`rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                  selectedInterval === 'monthly'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div>{formatUsd(ALL_ACCESS_PRO_PLAN.monthly)}/month</div>
                <div className="mt-0.5 text-[11px] font-normal opacity-80">60 generations/mo · Cancel anytime</div>
              </button>
              <button
                type="button"
                data-testid="studio-billing-annual"
                aria-pressed={selectedInterval === 'annual'}
                onClick={() => setSelectedInterval('annual')}
                className={`rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                  selectedInterval === 'annual'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <div>${ALL_ACCESS_PRO_PLAN.annual ?? 399}/year</div>
                <div className="mt-0.5 text-[11px] font-normal text-emerald-300">
                  {ANNUAL_FREE_MONTHS} Months Free, {ANNUAL_RENEWAL_MONTHS} Months Total
                </div>
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-purple-500/35 bg-purple-950/30 p-3.5 text-sm">
              {selectedInterval === 'annual' ? (
                <>
                  <p className="font-semibold text-white" data-testid="studio-annual-renewal-notice">
                    {annualRenewalNotice}
                  </p>
                  <p className="mt-1 text-xs text-slate-300">
                    Includes {ANNUAL_FIRST_TERM_CAPACITY} generations across {ANNUAL_RENEWAL_MONTHS} months ({ALL_ACCESS_PRO_PLAN.credits}/mo resetting every billing cycle) across both the Social Music &amp; Jingle Studio and Marketing &amp; Video Pitch Studio.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-white">
                    Pay {formatUsd(ALL_ACCESS_PRO_PLAN.monthly)}/month — {ALL_ACCESS_PRO_PLAN.credits} audio generations per billing cycle
                  </p>
                  <p className="mt-1 text-xs text-slate-300">
                    Full access to both studios, unlimited browser .mp4 video muxing, 5-tag SEO captions, and flow-through OAuth publishing.
                  </p>
                </>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                data-testid="studio-checkout-confirm"
                onClick={() => void handleCheckout(selectedInterval)}
                className="flex-1 rounded-xl bg-gradient-to-r from-purple-600 to-fuchsia-600 px-4 py-2.5 text-sm font-semibold text-white shadow hover:brightness-110 disabled:opacity-60"
              >
                {busy
                  ? 'Opening Stripe Checkout…'
                  : selectedInterval === 'annual'
                    ? `Subscribe Annual ($${ALL_ACCESS_PRO_PLAN.annual ?? 399} — 14 Months)`
                    : `Subscribe Monthly (${formatUsd(ALL_ACCESS_PRO_PLAN.monthly)}/mo)`}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleTopUp()}
                className="rounded-xl border border-emerald-500/50 bg-emerald-950/60 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/60 disabled:opacity-60"
              >
                {formatUsd(TOP_UP.price)} Top-Up (+{TOP_UP.credits})
              </button>
            </div>

            <p className="mt-3 text-[11px] text-slate-400">
              Promotion codes are supported directly at Stripe Checkout. Need extra renders? Top-Up Packs never expire and draw down only after your monthly allowance reaches 0.
            </p>
          </div>
        </div>
      )}
    </span>
  );
}
