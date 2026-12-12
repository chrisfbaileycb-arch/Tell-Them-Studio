/**
 * Shared HTML fragments for the marketing and legal pages.
 *
 * The pages are plain static HTML (fast, indexable, readable without JavaScript). Anything that
 * repeats across them is written once here and stamped in by the Vite plugin in vite.config.ts,
 * which replaces `<!--@name-->` markers at dev and build time.
 *
 * This module runs in Node only (build and dev server); never import it from browser code.
 */
import {
  ALL_ACCESS_PRO_PLAN,
  ANNUAL_FIRST_TERM_CAPACITY,
  ANNUAL_FREE_MONTHS,
  ANNUAL_RENEWAL_MONTHS,
  CREDIT_COSTS,
  FREE_TRIAL_GENERATIONS,
  PRICING_STATUS,
  TOP_UP,
  annualPerMonth,
  formatAnnualRenewalNotice,
  formatUsd,
} from '../config/plans';
import { SITE } from '../config/site';
import { THEME_INIT_INLINE_SCRIPT } from '../utils/theme';

const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const svg = (paths: string, cls = 'icon'): string =>
  `<svg class="${cls}" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

/** Line icons (24px grid, stroke only) so the pages need no icon library. */
export const ICONS = {
  audioLines: '<path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
  megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
  film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
  tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
  undo: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
} as const;

export const icon = (name: keyof typeof ICONS, cls?: string): string => svg(ICONS[name], cls);

// ---------------------------------------------------------------------------------- head

/** Tags every marketing page needs. The `tt-head` marker is filled per request by the server. */
function siteHead(): string {
  return [
    '<meta name="theme-color" content="#0b1120">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    '<meta name="apple-mobile-web-app-title" content="Tell Them">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    '<link rel="preconnect" href="https://fonts.googleapis.com">',
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
    '<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap" rel="stylesheet">',
    `<script>${THEME_INIT_INLINE_SCRIPT}</script>`,
    '<link rel="stylesheet" href="/src/site/site.css">',
    "<script>document.documentElement.classList.add('js')</script>",
    '<meta name="tt-head" content="">',
  ].join('\n    ');
}

// -------------------------------------------------------------------------------- chrome

function siteHeader(page: string): string {
  const link = (href: string, label: string, id?: string) =>
    `<a href="${href}"${id && id === page ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<a class="skip-link" href="#main">Skip to content</a>
    <header class="site-header">
      <div class="wrap site-header-inner">
        <a class="wordmark" href="/" aria-label="${esc(SITE.name)} home">${icon('audioLines', 'wordmark-icon')}<span>${esc(SITE.name)}</span></a>
        <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">${icon('menu')}<span>Menu</span></button>
        <nav id="site-nav" class="site-nav" aria-label="Site">
          ${link('/#formats', 'Two Studios')}
          ${link('/#how', 'How it works')}
          ${link('/pricing', 'Pricing', 'pricing')}
          ${link('/studio#library', 'Library')}
          <button type="button" class="theme-toggle-btn" data-theme-toggle data-testid="site-theme-toggle" aria-label="Switch color theme" title="Switch Light or Dark mode">${icon('sun', 'icon icon-sun')}${icon('moon', 'icon icon-moon')}<span data-theme-label>Light</span></button>
          <a class="btn btn-primary btn-sm" href="/studio">Open the studio</a>
        </nav>
      </div>
    </header>`;
}

function siteFooter(): string {
  return `<footer class="site-footer">
      <div class="wrap site-footer-grid">
        <div class="site-footer-brand">
          <a class="wordmark" href="/">${icon('audioLines', 'wordmark-icon')}<span>${esc(SITE.name)}</span></a>
          <p>${esc(SITE.tagline)} Social Music &amp; Jingle Studio + Marketing &amp; Video Pitch Studio in one $39.95/month All-Access Pro membership.</p>
        </div>
        <nav aria-label="Product">
          <h2>Product</h2>
          <a href="/studio">Studio</a>
          <a href="/studio#library">My Library</a>
          <a href="/pricing">All-Access Pro Pricing</a>
        </nav>
        <nav aria-label="Studios">
          <h2>Two Studios</h2>
          <a href="/studio#bands">Social Music &amp; Jingle Studio</a>
          <a href="/studio#pitch">Marketing &amp; Video Pitch Studio</a>
        </nav>
        <nav aria-label="Legal">
          <h2>Legal</h2>
          <a href="/terms">Terms of use</a>
          <a href="/privacy">Privacy</a>
          <a href="/refunds">Refunds</a>
        </nav>
      </div>
      <div class="wrap site-footer-base">
        <p>&copy; ${new Date().getFullYear()} ${esc(SITE.legal.entityName || SITE.name)}. Music, voice pitches, and video muxing built for creators and local businesses.</p>
      </div>
    </footer>`;
}

// ------------------------------------------------------------------------------- pricing

function pricingCards(): string {
  const plan = ALL_ACCESS_PRO_PLAN;
  const perMonthEq = annualPerMonth(plan) ?? 28.5;
  const monthlyPrice = formatUsd(plan.monthly);
  const annualPrice = `$${plan.annual ?? 399}`;
  const monthlyBilling = `Billed monthly · ${plan.credits} audio generations per billing cycle · Cancel anytime`;
  const annualBilling = formatAnnualRenewalNotice();
  const monthlyCapacity = `${plan.credits} audio generations/month · Unlimited scripts, .mp4 muxing & 5-tag SEO`;
  const annualCapacity = `${ANNUAL_FIRST_TERM_CAPACITY} generations across ${ANNUAL_RENEWAL_MONTHS} months (${plan.credits}/mo resetting every billing cycle · ~${formatUsd(perMonthEq)}/mo)`;
  const entityName = SITE.legal.entityName || SITE.name;

  return `<div class="plans plans-single" data-testid="all-access-pro-grid">
        <article class="plan plan-recommended plan-hero" data-plan="pro" data-testid="all-access-pro-card">
          <div class="plan-hero-head">
            <div>
              <p class="plan-flag">Everybody is a Pro · Single All-Access Plan</p>
              <h3>${esc(plan.name)}</h3>
              <p class="plan-tagline">${esc(plan.tagline)}</p>
            </div>
            <div class="plan-hero-price">
              <p class="plan-price">
                <span class="plan-amount" data-monthly="${monthlyPrice}" data-annual="${annualPrice}">${monthlyPrice}</span>
                <span class="plan-per" data-monthly="/month" data-annual="/year">/month</span>
              </p>
              <p class="plan-billing" data-annual-renewal-callout data-testid="annual-renewal-callout" data-monthly="${esc(monthlyBilling)}" data-annual="${esc(annualBilling)}">${esc(monthlyBilling)}</p>
              <p class="plan-capacity-note" data-annual-capacity-note data-monthly="${esc(monthlyCapacity)}" data-annual="${esc(annualCapacity)}">${esc(monthlyCapacity)}</p>
              <p class="plan-trial-pill">Includes <strong>${FREE_TRIAL_GENERATIONS} free trial generations</strong> for new visitors — no card needed</p>
            </div>
          </div>

          <div class="plan-pillars">
            <div class="plan-pillar">
              <h4>${icon('music')}<span>Social Music &amp; Jingle Studio</span></h4>
              <p>30s/45s/60s/90s original songs (rock, hip-hop, pop, country, acoustic), custom sung jingles, 3-option lyric splicing, and social audio beds.</p>
            </div>
            <div class="plan-pillar">
              <h4>${icon('mic')}<span>Marketing &amp; Video Pitch Studio</span></h4>
              <p>30s/45s/60s/90s podcast-style single-narrator &amp; 2-host audio pitches, commercial walkthrough voiceovers, and browser <code>.mp4</code> video polishing via ElevenLabs.</p>
            </div>
          </div>

          <p class="plan-credits">
            <strong>${plan.credits} audio generations</strong> per billing cycle (<strong>${ANNUAL_FIRST_TERM_CAPACITY} total</strong> across the ${ANNUAL_RENEWAL_MONTHS}-month annual first term) · <strong>Unlimited (0 generations)</strong> script polishing, duration detection, browser <code>.mp4</code> muxing &amp; 5-tag SEO captions
          </p>

          <ul class="plan-features plan-features-two">
            ${plan.features.map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('\n            ')}
          </ul>

          <div class="plan-hero-actions">
            <button
              type="button"
              class="btn btn-primary btn-lg"
              data-checkout-plan
              data-interval="monthly"
              data-testid="pricing-checkout-btn"
              data-monthly="Subscribe Monthly (${monthlyPrice}/mo)"
              data-annual="Subscribe Annual (${annualPrice} — ${ANNUAL_RENEWAL_MONTHS} Months)"
            >Subscribe Monthly (${monthlyPrice}/mo)</button>
            <a class="btn btn-secondary btn-lg" href="/studio">Start with ${FREE_TRIAL_GENERATIONS} Free Trial Generations</a>
          </div>
          <p class="plan-checkout-note">Promotion codes accepted at Stripe Checkout · Billed by ${esc(entityName)}.</p>
          <div class="checkout-status" data-checkout-status="plan" data-testid="pricing-checkout-status" role="status" hidden></div>
        </article>
      </div>`;
}

/** Short version for the landing page: unified All-Access Pro card + trial + top-up summary. */
function pricingCompact(): string {
  const plan = ALL_ACCESS_PRO_PLAN;
  return `<div class="plans-compact plans-compact-single">
        <a class="plan-mini plan-recommended" href="/pricing" data-plan="pro">
          <span class="plan-mini-name">Everybody is a Pro · ${esc(plan.name)}</span>
          <span class="plan-mini-price">${formatUsd(plan.monthly)}<small>/month or $${plan.annual ?? 399}/year (2 months free · 14 months total)</small></span>
          <span class="plan-mini-credits">${plan.credits} generations/month · ${FREE_TRIAL_GENERATIONS} free trial generations · ${formatUsd(TOP_UP.price)} Top-Up Pack (+${TOP_UP.credits} rollover generations)</span>
        </a>
      </div>`;
}

function creditTable(): string {
  return `<table class="credit-table">
        <caption>Generation metering</caption>
        <thead><tr><th scope="col">Studio action</th><th scope="col">Generations</th></tr></thead>
        <tbody>
          ${CREDIT_COSTS.map((c) => `<tr><th scope="row">${esc(c.label)}</th><td>${c.credits === 0 ? '0 (Unlimited)' : `${c.credits} generation`}</td></tr>`).join('\n          ')}
          <tr><th scope="row">Browser .mp4 video duration detection &amp; lossless -c:v copy muxing</th><td>0 (Unlimited)</td></tr>
          <tr><th scope="row">Editable 5-tag SEO caption pack (#TellThemStudio at #5) &amp; OAuth publishing</th><td>0 (Unlimited)</td></tr>
          <tr><th scope="row">Failed render or demo fallback</th><td>0 (Auto-refunded)</td></tr>
        </tbody>
      </table>`;
}

function topUp(): string {
  return `<div class="topup topup-card" data-testid="topup-pack-card">
        <div>
          <p class="eyebrow">Rollover Top-Up Pack · Never Expires</p>
          <h3>${formatUsd(TOP_UP.price)} Top-Up Pack (+${TOP_UP.credits} Generations)</h3>
          <p>Need extra renders during a launch week? Add <strong>+${TOP_UP.credits} generations for ${formatUsd(TOP_UP.price)}</strong> in one click. Purchased generations <strong>never expire</strong>, <strong>roll over across billing cycles</strong>, and are drawn down only after your monthly ${ALL_ACCESS_PRO_PLAN.credits}-generation allowance is used.</p>
        </div>
        <button type="button" class="btn btn-secondary" data-checkout-topup data-testid="pricing-topup-btn">Buy ${formatUsd(TOP_UP.price)} Top-Up (+${TOP_UP.credits} Gens)</button>
        <div class="checkout-status" data-checkout-status="topup" data-testid="pricing-topup-status" role="status" hidden></div>
      </div>`;
}

/** Monthly ($39.95/mo) vs Annual ($399/yr — 2 Months Free, 14 Months Total) toggle. */
function billingToggle(): string {
  return `<div class="billing-toggle" role="group" aria-label="Billing period" data-testid="pricing-billing-toggle">
        <button type="button" data-billing="monthly" aria-pressed="true">${formatUsd(ALL_ACCESS_PRO_PLAN.monthly)}/month</button>
        <button type="button" data-billing="annual" aria-pressed="false">$${ALL_ACCESS_PRO_PLAN.annual ?? 399}/year <small>${ANNUAL_FREE_MONTHS} Months Free, ${ANNUAL_RENEWAL_MONTHS} Months Total</small></button>
      </div>`;
}

const pricingNotice = (): string =>
  PRICING_STATUS.onSale ? '' : `<p class="notice" role="note">${esc(PRICING_STATUS.notice)}</p>`;

// --------------------------------------------------------------------------------- legal

function legalBanner(): string {
  return SITE.legal.reviewed
    ? ''
    : '<p class="notice notice-draft" role="note"><strong>Draft.</strong> This page is a working draft that has not had legal review and is not yet in force. It describes how the preview works today.</p>';
}

function legalContact(): string {
  const email = SITE.legal.contactEmail;
  return email
    ? `<a href="mailto:${esc(email)}">${esc(email)}</a>`
    : 'our contact address, which will be published here before paid plans open';
}

// -------------------------------------------------------------------------------- expand

/** Replaces every `<!--@name-->` marker in a page. `pagePath` is the page's file path. */
export function expandSitePartials(html: string, pagePath: string): string {
  const page = pagePath.replace(/^.*\//, '').replace(/\.html$/, '') || 'index';
  const partials: Record<string, string> = {
    head: siteHead(),
    header: siteHeader(page),
    footer: siteFooter(),
    'pricing-cards': pricingCards(),
    'pricing-compact': pricingCompact(),
    'pricing-notice': pricingNotice(),
    'billing-toggle': billingToggle(),
    'credit-table': creditTable(),
    topup: topUp(),
    'legal-banner': legalBanner(),
    'legal-contact': legalContact(),
    'legal-entity': esc(SITE.legal.entityName || SITE.name),
    'legal-updated': esc(SITE.legal.lastUpdated),
    'legal-law': esc(SITE.legal.governingLaw || 'the jurisdiction named here before launch'),
  };
  return html.replace(/<!--@([a-z-]+)-->/g, (marker, name: string) => (name in partials ? partials[name] : marker));
}
