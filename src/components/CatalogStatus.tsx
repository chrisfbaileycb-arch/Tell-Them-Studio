import React, { useEffect } from 'react';
import { useCatalogState } from '../utils/catalogSession';
import { refreshCredits, useCredits } from '../utils/creditsClient';

/**
 * Honest, low-key indicator of whether this session is syncing with the live catalog or
 * working purely locally. Never blocks anything: every workflow also works while offline.
 */
export function CatalogStatus({ className = '' }: { className?: string }) {
  const state = useCatalogState();
  const label =
    state.status === 'online'
      ? 'Live catalog: on — generated tracks are backed up privately; public ones are shared'
      : state.status === 'checking'
        ? 'Live catalog: connecting…'
        : state.status === 'needs-handle'
          ? 'Live catalog: choose a handle to sync'
          : 'Live catalog: offline (working locally)';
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
 * Monthly generation credits for the signed-in creator, as last reported by the server. AI
 * requests are metered on the server with the platform's own provider key; nobody brings a key.
 */
export function CreditStatus({ className = '' }: { className?: string }) {
  const catalog = useCatalogState();
  const credits = useCredits();
  useEffect(() => {
    if (catalog.status === 'online' || catalog.status === 'needs-handle') void refreshCredits();
  }, [catalog.status, catalog.handle]);

  let label: string;
  let title: string;
  let tone = 'bg-gray-50 text-gray-700 border-gray-200';
  if (credits.status === 'ready' && catalog.status === 'online') {
    const b = credits.balance;
    const resets = new Date(b.resetsAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
    label = `${b.remaining} of ${b.allowance} credits left`;
    title = `${b.planName} plan · ${b.used} used this month · resets ${resets}`;
    if (b.remaining === 0) tone = 'bg-amber-50 text-amber-900 border-amber-200';
  } else if (catalog.status === 'checking') {
    label = 'Credits: checking…';
    title = 'Connecting to your creator account.';
  } else {
    label = 'Credits: choose a handle';
    title = 'AI generation uses your monthly plan credits. Choose your own creator handle to start.';
    tone = 'bg-amber-50 text-amber-900 border-amber-200';
  }
  return (
    <span
      data-testid="credit-status"
      data-credits-remaining={credits.status === 'ready' ? credits.balance.remaining : undefined}
      title={title}
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone} ${className}`}
    >
      {label}
    </span>
  );
}
