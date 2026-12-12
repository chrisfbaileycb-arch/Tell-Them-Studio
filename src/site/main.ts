/**
 * Progressive enhancement for the marketing pages. Plain DOM code, no framework: every page
 * is readable and navigable without it.
 */
import {
  ALL_ACCESS_PRO_PLAN,
  ANNUAL_FIRST_TERM_CAPACITY,
  ANNUAL_RENEWAL_MONTHS,
  annualPerMonth,
  formatAnnualRenewalNotice,
  formatUsd,
} from '../config/plans';
import { getActiveTheme, initTheme, toggleTheme, type ThemeMode } from '../utils/theme';

// ------------------------------------------------------------------------- theme toggle
const syncThemeToggleUi = (mode: ThemeMode) => {
  const nextLabel = mode === 'dark' ? 'Light' : 'Dark';
  document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((btn) => {
    btn.setAttribute('aria-label', `Switch to ${nextLabel.toLowerCase()} mode`);
    btn.setAttribute('aria-pressed', String(mode === 'light'));
    const textEl = btn.querySelector<HTMLElement>('[data-theme-label]');
    if (textEl) textEl.textContent = nextLabel;
  });
};

syncThemeToggleUi(initTheme());
document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((btn) => {
  btn.addEventListener('click', () => {
    syncThemeToggleUi(toggleTheme());
  });
});
window.addEventListener('storage', () => {
  syncThemeToggleUi(getActiveTheme());
});

// ------------------------------------------------------------------------- phone menu
const navToggle = document.querySelector<HTMLButtonElement>('.nav-toggle');
const siteNav = document.getElementById('site-nav');
if (navToggle && siteNav) {
  const setOpen = (open: boolean) => {
    siteNav.classList.toggle('is-open', open);
    navToggle.setAttribute('aria-expanded', String(open));
  };
  navToggle.addEventListener('click', () => setOpen(!siteNav.classList.contains('is-open')));
  siteNav.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('a')) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });
}

// ---------------------------------------------------------------- hero: idea composer
// The studio keeps its drafts in localStorage under this prefix (see src/hooks/useDraft.ts), so
// an idea typed here is waiting in the studio's brief when the visitor arrives.
const DRAFT_PREFIX = 'tell-them-draft-v1:';

function handIdeaToStudio(idea: string): void {
  try {
    localStorage.setItem(`${DRAFT_PREFIX}prompt`, JSON.stringify(idea));
    localStorage.setItem(`${DRAFT_PREFIX}isPromptManual`, 'true');
    localStorage.setItem(`${DRAFT_PREFIX}isHelperOpen`, 'false');
  } catch {
    /* Storage unavailable (private mode): the studio simply opens with its default brief. */
  }
}

const composer = document.querySelector<HTMLFormElement>('#composer');
const ideaField = document.querySelector<HTMLTextAreaElement>('#idea');
if (composer && ideaField) {
  composer.addEventListener('submit', (event) => {
    event.preventDefault();
    const idea = ideaField.value.trim();
    if (idea) handIdeaToStudio(idea);
    window.location.assign('/studio#bands');
  });

  composer.querySelectorAll<HTMLButtonElement>('[data-idea]').forEach((chip) => {
    chip.addEventListener('click', () => {
      ideaField.value = chip.dataset.idea ?? '';
      ideaField.focus();
    });
  });

  // Rotate the example in the empty field so visitors see the range of things to ask for.
  const examples = [
    'A birthday song for Mom, who never missed a single recital',
    'A 60-second podcast-style pitch for our SaaS launch video',
    'An anthem for our hometown, the river and Friday night lights',
    'A 30-second jingle for our Saturday farmers’ market',
  ];
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let index = 0;
    window.setInterval(() => {
      if (ideaField.value || document.activeElement === ideaField) return;
      index = (index + 1) % examples.length;
      ideaField.placeholder = examples[index];
    }, 4000);
  }
}

// ------------------------------------------------------- pricing: monthly / yearly view & Stripe checkout

const billingButtons = document.querySelectorAll<HTMLButtonElement>('.billing-toggle button');
const planCheckoutBtn = document.querySelector<HTMLButtonElement>('[data-checkout-plan]');
const planCheckoutStatus = document.querySelector<HTMLElement>('[data-checkout-status="plan"]');
const topupCheckoutBtn = document.querySelector<HTMLButtonElement>('[data-checkout-topup]');
const topupCheckoutStatus = document.querySelector<HTMLElement>('[data-checkout-status="topup"]');
const renewalCalloutEl = document.querySelector<HTMLElement>('[data-annual-renewal-callout]');
const annualCapacityEl = document.querySelector<HTMLElement>('[data-annual-capacity-note]');

let activeBillingMode: 'monthly' | 'annual' = 'monthly';

function applyDynamicAnnualCopy(): void {
  const now = new Date();
  const dynamicNotice = formatAnnualRenewalNotice(now);
  const perMo = formatUsd(annualPerMonth(ALL_ACCESS_PRO_PLAN) ?? 28.5);
  const dynamicCapacity = `${ANNUAL_FIRST_TERM_CAPACITY} generations across ${ANNUAL_RENEWAL_MONTHS} months (${ALL_ACCESS_PRO_PLAN.credits}/mo resetting every billing cycle · ~${perMo}/mo)`;

  if (renewalCalloutEl) {
    renewalCalloutEl.dataset.annual = dynamicNotice;
    if (activeBillingMode === 'annual') {
      renewalCalloutEl.textContent = dynamicNotice;
    }
  }
  if (annualCapacityEl) {
    annualCapacityEl.dataset.annual = dynamicCapacity;
    if (activeBillingMode === 'annual') {
      annualCapacityEl.textContent = dynamicCapacity;
    }
  }
}

function setPricingMode(mode: 'monthly' | 'annual'): void {
  activeBillingMode = mode;
  billingButtons.forEach((btn) =>
    btn.setAttribute('aria-pressed', String((btn.dataset.billing === 'annual' ? 'annual' : 'monthly') === mode))
  );
  applyDynamicAnnualCopy();
  document.querySelectorAll<HTMLElement>('[data-monthly][data-annual]').forEach((el) => {
    el.textContent = (mode === 'annual' ? el.dataset.annual : el.dataset.monthly) ?? '';
  });
  if (renewalCalloutEl) {
    renewalCalloutEl.classList.toggle('is-annual', mode === 'annual');
  }
  if (planCheckoutBtn) {
    planCheckoutBtn.dataset.interval = mode;
  }
}

if (billingButtons.length > 0) {
  applyDynamicAnnualCopy();
  billingButtons.forEach((button) => {
    button.addEventListener('click', () => {
      setPricingMode(button.dataset.billing === 'annual' ? 'annual' : 'monthly');
    });
  });
}

function renderStatusMessage(
  container: HTMLElement | null,
  tone: 'success' | 'info' | 'error',
  text: string,
  studioLinkLabel?: string
): void {
  if (!container) return;
  container.hidden = false;
  container.dataset.tone = tone;
  container.replaceChildren();
  const span = document.createElement('span');
  span.textContent = text;
  container.append(span);
  if (studioLinkLabel) {
    container.append(' ');
    const a = document.createElement('a');
    a.href = '/studio';
    a.textContent = studioLinkLabel;
    container.append(a);
  }
}

if (planCheckoutBtn) {
  planCheckoutBtn.addEventListener('click', async () => {
    const interval = activeBillingMode;
    planCheckoutBtn.disabled = true;
    const prevLabel = planCheckoutBtn.textContent;
    planCheckoutBtn.textContent = 'Opening Checkout…';
    try {
      const res = await fetch('/api/create-checkout-session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ interval, returnPath: '/pricing' }),
      });
      const data = (await res.json().catch(() => null)) as {
        mode?: string;
        url?: string;
        message?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        renderStatusMessage(
          planCheckoutStatus,
          'error',
          data?.error || 'Could not start Stripe Checkout right now. Please try again.'
        );
      } else if (data?.mode === 'live' && data.url) {
        window.location.assign(data.url);
        return;
      } else {
        renderStatusMessage(
          planCheckoutStatus,
          'success',
          data?.message || 'Preview Checkout ready.',
          'Open Studio →'
        );
      }
    } catch {
      renderStatusMessage(planCheckoutStatus, 'error', 'Could not reach the billing server right now.');
    } finally {
      planCheckoutBtn.disabled = false;
      if (prevLabel) planCheckoutBtn.textContent = prevLabel;
    }
  });
}

if (topupCheckoutBtn) {
  topupCheckoutBtn.addEventListener('click', async () => {
    topupCheckoutBtn.disabled = true;
    const prevLabel = topupCheckoutBtn.textContent;
    topupCheckoutBtn.textContent = 'Opening Top-Up Checkout…';
    try {
      const res = await fetch('/api/create-topup-session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ packs: 1, returnPath: '/pricing' }),
      });
      const data = (await res.json().catch(() => null)) as {
        mode?: string;
        url?: string;
        message?: string;
        error?: string;
      } | null;

      if (!res.ok) {
        renderStatusMessage(
          topupCheckoutStatus,
          'error',
          data?.error || 'Could not start Top-Up Checkout right now.'
        );
      } else if (data?.mode === 'live' && data.url) {
        window.location.assign(data.url);
        return;
      } else {
        renderStatusMessage(
          topupCheckoutStatus,
          'success',
          data?.message || 'Preview Top-Up Pack ready (+20 rollover generations).',
          'Open Studio →'
        );
      }
    } catch {
      renderStatusMessage(topupCheckoutStatus, 'error', 'Could not reach the billing server right now.');
    } finally {
      topupCheckoutBtn.disabled = false;
      if (prevLabel) topupCheckoutBtn.textContent = prevLabel;
    }
  });
}

// Show return banner after returning from Stripe Checkout (?checkout=success | canceled | topup-success)
const searchParams = new URLSearchParams(window.location.search);
const checkoutState = searchParams.get('checkout');
if (checkoutState === 'success') {
  const intervalParam = searchParams.get('interval') === 'annual' ? 'Annual (14 months included)' : 'Monthly';
  renderStatusMessage(
    planCheckoutStatus,
    'success',
    `All-Access Pro ${intervalParam} checkout completed! Your studio generations are ready.`,
    'Open Studio →'
  );
} else if (checkoutState === 'topup-success') {
  renderStatusMessage(
    topupCheckoutStatus,
    'success',
    'Top-Up Pack payment completed! Your non-expiring rollover generations have been credited.',
    'Open Studio →'
  );
} else if (checkoutState === 'canceled') {
  renderStatusMessage(
    planCheckoutStatus,
    'info',
    'Checkout was canceled — nothing was charged. You can still start with 3 free trial generations anytime.'
  );
}

export {};
