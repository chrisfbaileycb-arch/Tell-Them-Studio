/**
 * Membership plans, unified All-Access Pro pricing, and generation metering.
 *
 * Single source of truth for the pricing page, studio UI, and server-side metering.
 * Keep this file free of imports and browser/server APIs so it can be loaded from
 * vite.config.ts, the browser, and the server alike.
 */

export type PlanId = 'trial' | 'pro';
/** Legacy plan IDs stored in earlier preview sessions. */
export type LegacyPlanId = 'free' | 'creator' | 'business';
export type BillingInterval = 'monthly' | 'annual';

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  /** USD per month when billed monthly. */
  monthly: number;
  /** USD per year when billed annually; null when the plan has no annual option. */
  annual: number | null;
  /** Months covered on an annual renewal cycle (14 months = 12 + 2 months free). */
  annualMonthsCovered?: number;
  /** Generations granted per billing cycle (or trial allowance). */
  credits: number;
  features: string[];
  /** Visually emphasised on the pricing page. */
  recommended?: boolean;
}

/**
 * Unified generation metering:
 * - 1 generation per audio render attempt (30s / 45s / 60s / 90s across both studios).
 * - 0 generations (unlimited) for script polishing, lyric drafting, duration detection,
 *   browser .mp4 video muxing, and editable 5-tag SEO caption generation.
 */
export const CREDIT_COSTS = [
  { id: 'song', label: 'Social Music & Jingle Studio render (30s / 45s / 60s / 90s)', credits: 1 },
  { id: 'clip', label: 'Custom sung jingle or 30s social hook render', credits: 1 },
  { id: 'commercial', label: 'Marketing & Video Pitch Studio MP3 render (ElevenLabs)', credits: 1 },
  { id: 'podcast', label: '2-Host podcast-style pitch breakdown MP3 render', credits: 1 },
  { id: 'lyrics', label: 'Script polishing, lyric studio & 5-tag SEO captions', credits: 0 },
] as const;

export type CreditAction = (typeof CREDIT_COSTS)[number]['id'];

export type DurationLockSeconds = 30 | 45 | 60 | 90;
export type DurationAudioMode = 'voiceover-only' | 'voiceover-jingle-bed' | 'custom-song';

/** Every audio render attempt consumes exactly 1 generation across all 30s–90s formats and modes. */
export const DURATION_CREDIT_TABLE: Record<DurationAudioMode, Record<DurationLockSeconds, number>> = {
  'voiceover-only': { 30: 1, 45: 1, 60: 1, 90: 1 },
  'voiceover-jingle-bed': { 30: 1, 45: 1, 60: 1, 90: 1 },
  'custom-song': { 30: 1, 45: 1, 60: 1, 90: 1 },
};

/** Generations one request of `action` uses (1 per audio render, 0 for unlimited tools). */
export const creditCost = (action: CreditAction): number =>
  CREDIT_COSTS.find((c) => c.id === action)?.credits ?? 1;

/** Audio render cost for a locked 30s / 45s / 60s / 90s format (always 1 generation). */
export const durationCreditCost = (
  durationSeconds: DurationLockSeconds,
  mode: DurationAudioMode = 'custom-song'
): number => DURATION_CREDIT_TABLE[mode][durationSeconds];

export const SONG_CREDITS = 1;
export const FREE_TRIAL_GENERATIONS = 3;
export const ANNUAL_FREE_MONTHS = 2;
export const ANNUAL_RENEWAL_MONTHS = 14;

/** Single-tier "Everybody is a Pro" membership. */
export const ALL_ACCESS_PRO_PLAN: Plan = {
  id: 'pro',
  name: 'All-Access Pro',
  tagline:
    'Everybody is a Pro — full access to both studios, client-side .mp4 video muxing, the editable 5-tag SEO generator, and flow-through OAuth publishing.',
  monthly: 39.95,
  annual: 399,
  annualMonthsCovered: ANNUAL_RENEWAL_MONTHS,
  credits: 60,
  recommended: true,
  features: [
    'Social Music & Jingle Studio — 30s–90s rock, hip-hop, pop, country, acoustic songs & sung jingles',
    'Marketing & Video Pitch Studio — single-narrator & 2-host ElevenLabs MP3 pitches and walkthrough voiceovers',
    '60 audio generations per billing cycle (840 total across the 14-month annual first term)',
    'Unlimited script polishing, duration detection, browser .mp4 video muxing (-c:v copy) & 5-tag SEO captions (#TellThemStudio at #5)',
    'Flow-through OAuth publishing to YouTube Shorts, TikTok & Instagram Reels with zero stored passwords',
    'Commercial-use rights, zero forced promotional video watermarks & clean website embed exports',
  ],
};

/** Total generation capacity across the 14-month annual first term (60/mo × 14 months = 840). */
export const ANNUAL_FIRST_TERM_CAPACITY = ALL_ACCESS_PRO_PLAN.credits * ANNUAL_RENEWAL_MONTHS;

/** New visitor trial allowance before subscribing to All-Access Pro. */
export const FREE_TRIAL_PLAN: Plan = {
  id: 'trial',
  name: 'Free Trial',
  tagline: 'Try both studios with 3 free audio generations before subscribing — no card needed.',
  monthly: 0,
  annual: null,
  credits: FREE_TRIAL_GENERATIONS,
  features: [
    '3 free trial audio generations across both studios',
    'Unlimited script polishing, browser .mp4 video muxing & 5-tag SEO captions',
    'Direct MP3, merged MP4 & Audio Cover Video exports with zero forced watermarks',
  ],
};

/** All membership definitions (single paid tier + built-in 3-generation visitor trial). */
export const PLANS: Plan[] = [FREE_TRIAL_PLAN, ALL_ACCESS_PRO_PLAN];

/** One-click $10.00 Top-Up Pack (+20 rollover generations that never expire). */
export const TOP_UP = {
  price: 10,
  credits: 20,
  expires: false,
  validMonths: null as number | null,
  label: '$10.00 Top-Up Pack (+20 Generations)',
} as const;

export const PRICING_STATUS = {
  onSale: false,
  notice:
    'Everybody is a Pro: one unified $39.95/month plan (or $399/year — 2 months free, 14 months total). New visitors start with 3 free trial generations; promo codes are supported directly at Stripe Checkout.',
};

/** Formats a USD amount cleanly (e.g., 39.95 -> "$39.95", 399 -> "$399.00", 10 -> "$10.00"). */
export const formatUsd = (amount: number): string => `$${amount.toFixed(2)}`;

/**
 * Computes the exact 14-month renewal date for the annual plan (12 paid months + 2 months free).
 * Clamps end-of-month dates cleanly (e.g., Dec 31 + 14 months -> Feb 28/29 rather than rolling into March).
 */
export function computeAnnualRenewalDate(from: Date = new Date()): Date {
  const totalMonths = from.getUTCMonth() + ANNUAL_RENEWAL_MONTHS;
  const targetYear = from.getUTCFullYear() + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(from.getUTCDate(), maxDayInTargetMonth);
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      from.getUTCHours(),
      from.getUTCMinutes(),
      from.getUTCSeconds()
    )
  );
}

/** Unix timestamp (seconds) for the 14-month annual first-term renewal date (used by Stripe Checkout). */
export function computeAnnualRenewalUnix(from: Date = new Date()): number {
  return Math.floor(computeAnnualRenewalDate(from).getTime() / 1000);
}

/** Formats a 14-month renewal date with short month (e.g., "Feb 11, 2028"). */
export function formatAnnualRenewalDate(from: Date = new Date()): string {
  return computeAnnualRenewalDate(from).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Formats a 14-month renewal date with full month name (e.g., "February 11, 2028"). */
export function formatAnnualRenewalDateLong(from: Date = new Date()): string {
  return computeAnnualRenewalDate(from).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Formats the customer-facing 14-month annual renewal callout. */
export function formatAnnualRenewalNotice(from: Date = new Date()): string {
  return `Pay $${ALL_ACCESS_PRO_PLAN.annual ?? 399} today — renews on ${formatAnnualRenewalDateLong(from)} (${ANNUAL_RENEWAL_MONTHS} months included)`;
}

/** Effective monthly equivalent across the 14-month annual renewal window ($399 / 14 = $28.50/mo). */
export const annualPerMonth = (plan: Plan): number | null => {
  if (plan.annual === null) return null;
  const months = plan.annualMonthsCovered ?? 12;
  return Math.round((plan.annual / months) * 100) / 100;
};

/** Percentage saved over paying monthly across the annual renewal window. */
export const annualSaving = (plan: Plan): number => {
  if (plan.annual === null || plan.monthly === 0) return 0;
  const months = plan.annualMonthsCovered ?? 12;
  return Math.round((1 - plan.annual / (plan.monthly * months)) * 100);
};

/** Maps legacy plan IDs ('free', 'creator', 'business') cleanly onto 'trial' or 'pro'. */
export function normalizePlanId(id: string | null | undefined): PlanId {
  if (id === 'pro' || id === 'creator' || id === 'business') return 'pro';
  return 'trial';
}

export const planById = (id: string | null | undefined): Plan =>
  normalizePlanId(id) === 'pro' ? ALL_ACCESS_PRO_PLAN : FREE_TRIAL_PLAN;

export const songsPerMonth = (plan: Plan): number => Math.floor(plan.credits / SONG_CREDITS);
