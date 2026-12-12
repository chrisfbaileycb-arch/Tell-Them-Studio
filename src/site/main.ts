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
    'A thank-you for the neighbors who shoveled our walk all winter',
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

// ----------------------------------------------------------- landing: community feed
interface FeedItem {
  id: string;
  title: string;
  creatorHandle: string;
  genre: string;
  provenance?: string;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function glyph(className: string, pathData: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', pathData);
  svg.append(path);
  return svg;
}

/** Stable colour per track, so the tiles differ without loading artwork. */
function hueFor(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % 360;
}

function feedMessage(root: HTMLElement, state: string, text: string, linkText: string, href: string): void {
  root.dataset.state = state;
  const message = document.createElement('p');
  message.className = 'feed-status';
  message.append(`${text} `);
  const link = document.createElement('a');
  link.href = href;
  link.textContent = linkText;
  message.append(link);
  root.replaceChildren(message);
}

async function loadCommunityFeed(): Promise<void> {
  const root = document.getElementById('community-feed');
  const audio = document.getElementById('community-audio') as HTMLAudioElement | null;
  if (!root || !audio) return;

  let items: FeedItem[];
  try {
    const response = await fetch('/api/creations?limit=6', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as { items?: FeedItem[] };
    items = Array.isArray(body.items) ? body.items : [];
  } catch {
    feedMessage(root, 'error', 'The community catalog is not reachable right now. You can still make something of your own.', 'Open the studio', '/studio');
    return;
  }

  if (items.length === 0) {
    feedMessage(root, 'empty', 'Nothing has been published yet. Be the first: make something and publish it to the showcase.', 'Open the studio', '/studio');
    return;
  }

  let playingId: string | null = null;
  const cards = new Map<string, HTMLElement>();
  const mark = (id: string | null) => {
    playingId = id;
    cards.forEach((card, cardId) => {
      const active = cardId === id;
      card.dataset.playing = String(active);
      const button = card.querySelector('button');
      const title = card.dataset.title ?? 'track';
      button?.setAttribute('aria-label', `${active ? 'Pause' : 'Play'} ${title}`);
    });
  };

  audio.addEventListener('ended', () => mark(null));
  audio.addEventListener('pause', () => {
    if (audio.ended || audio.paused) mark(null);
  });

  root.replaceChildren(
    ...items.map((item) => {
      const card = document.createElement('article');
      card.className = 'track';
      card.dataset.title = item.title;
      card.dataset.playing = 'false';

      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'track-play';
      play.style.setProperty('--hue', String(hueFor(item.id)));
      play.setAttribute('aria-label', `Play ${item.title}`);
      play.append(glyph('play', 'M7 4.5v15l13-7.5z'), glyph('pause', 'M7 5h4v14H7zM13 5h4v14h-4z'));
      play.addEventListener('click', () => {
        if (playingId === item.id) {
          audio.pause();
          return;
        }
        audio.src = `/api/creations/${encodeURIComponent(item.id)}/audio`;
        mark(item.id);
        audio.play().catch(() => mark(null));
      });

      const body = document.createElement('div');
      body.className = 'track-body';
      const heading = document.createElement('h3');
      const link = document.createElement('a');
      link.href = `/s/${encodeURIComponent(item.id)}`;
      link.textContent = item.title;
      heading.append(link);
      const meta = document.createElement('p');
      meta.className = 'track-meta';
      meta.textContent = `${item.creatorHandle} · ${item.genre}`;
      body.append(heading, meta);
      if (item.provenance) {
        const label = document.createElement('p');
        label.className = 'track-label';
        label.textContent = item.provenance;
        body.append(label);
      }

      card.append(play, body);
      cards.set(item.id, card);
      return card;
    })
  );
  root.dataset.state = 'ready';
}
void loadCommunityFeed();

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
