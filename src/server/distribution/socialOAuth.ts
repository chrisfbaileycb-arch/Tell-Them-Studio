import crypto from 'node:crypto';

/**
 * Session-scoped, flow-through OAuth 2.0 helper for direct social publishing.
 *
 * Security invariants:
 * - Tokens live ONLY in bounded, short-lived in-memory server session maps (2-hour TTL).
 *   Never persisted to disk, never written to a database, and never stores third-party passwords.
 * - `redirect_uri` is ALWAYS derived from `process.env['APP_URL']` (never `req.headers.host`).
 * - Single-use CSRF `state` is bound to SHA-256 of an `HttpOnly; Secure; SameSite=None`
 *   (unpartitioned) `social_oauth_state_nonce` cookie, verified in constant time.
 * - Access tokens are NEVER passed in `postMessage` payloads or returned to client JavaScript.
 */

export type SocialOAuthPlatform = 'youtube' | 'tiktok' | 'instagram';

export const SOCIAL_OAUTH_PLATFORMS: readonly SocialOAuthPlatform[] = ['youtube', 'tiktok', 'instagram'] as const;

export const SOCIAL_STATE_COOKIE = 'social_oauth_state_nonce';
export const SOCIAL_SESSION_COOKIE = 'social_oauth_session';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // Short-lived 2-hour session-only memory TTL
const MAX_SESSIONS = 2000;

export interface SocialPlatformSpec {
  id: SocialOAuthPlatform;
  name: string;
  shortLabel: string;
  apiLabel: string;
  scope: string;
  authorizeUrl: string;
  tokenUrl: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  dashboardUrl: string;
  eligibilityNote: string;
  usesPkce?: boolean;
  clientIdParam?: 'client_id' | 'client_key';
}

export const SOCIAL_PLATFORM_SPECS: Record<SocialOAuthPlatform, SocialPlatformSpec> = {
  youtube: {
    id: 'youtube',
    name: 'YouTube / YouTube Shorts',
    shortLabel: 'YouTube Shorts',
    apiLabel: 'YouTube Data API v3',
    scope: 'https://www.googleapis.com/auth/youtube.upload',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    clientIdEnv: 'YOUTUBE_CLIENT_ID',
    clientSecretEnv: 'YOUTUBE_CLIENT_SECRET',
    dashboardUrl: 'https://console.cloud.google.com/apis/credentials',
    eligibilityNote:
      'Ideal for creators and businesses hosting videos on YouTube to embed cleanly on their own websites. Requires an active YouTube channel on the signed-in Google account.',
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    shortLabel: 'TikTok',
    apiLabel: 'Login Kit + Content Posting API',
    scope: 'user.info.basic,video.publish,video.upload',
    authorizeUrl: 'https://www.tiktok.com/v2/auth/authorize/',
    tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
    clientIdEnv: 'TIKTOK_CLIENT_KEY',
    clientSecretEnv: 'TIKTOK_CLIENT_SECRET',
    dashboardUrl: 'https://developers.tiktok.com/apps/',
    eligibilityNote:
      'Direct publishing requires an approved TikTok Content Posting API app; unaudited apps default to Inbox Drafts or instant Download MP4 + Copy Caption handoff.',
    usesPkce: true,
    clientIdParam: 'client_key',
  },
  instagram: {
    id: 'instagram',
    name: 'Instagram Reels',
    shortLabel: 'Instagram Reels',
    apiLabel: 'Instagram Graph API',
    scope: 'instagram_basic,instagram_content_publish,pages_show_list',
    authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    clientIdEnv: 'INSTAGRAM_CLIENT_ID',
    clientSecretEnv: 'INSTAGRAM_CLIENT_SECRET',
    dashboardUrl: 'https://developers.facebook.com/apps/',
    eligibilityNote:
      'Instagram Graph API direct Reels publishing requires an Instagram Creator or Business account linked to a Facebook Page. Personal accounts fall back cleanly to Download MP4 + Copy Caption.',
  },
};

export interface PendingSocialState {
  platform: SocialOAuthPlatform;
  nonceHash: string;
  codeVerifier?: string;
  expiresAt: number;
}

export interface StoredSocialToken {
  accessToken: string;
  scope: string;
  accountLabel?: string;
  connectedAt: string;
  expiresAt: number;
}

type SessionBucket = Partial<Record<SocialOAuthPlatform, StoredSocialToken>>;

const globalStore = globalThis as typeof globalThis & {
  __ttSocialOAuthStates?: Map<string, PendingSocialState>;
  __ttSocialOAuthSessions?: Map<string, SessionBucket>;
};

const pendingStates = (globalStore.__ttSocialOAuthStates ??= new Map());
const sessions = (globalStore.__ttSocialOAuthSessions ??= new Map());

export function isSocialOAuthPlatform(value: unknown): value is SocialOAuthPlatform {
  return value === 'youtube' || value === 'tiktok' || value === 'instagram';
}

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedSocialOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin()) return true;
  if (process.env['NODE_ENV'] !== 'production' && originHeader === 'http://localhost:3000') return true;
  return false;
}

export function getSocialRedirectUri(platform: SocialOAuthPlatform): string {
  return `${getAppUrl()}/auth/social/${platform}/callback`;
}

export function getSocialClientCredentials(platform: SocialOAuthPlatform): { clientId: string; clientSecret: string } {
  const spec = SOCIAL_PLATFORM_SPECS[platform];
  return {
    clientId: (process.env[spec.clientIdEnv] || '').trim(),
    clientSecret: (process.env[spec.clientSecretEnv] || '').trim(),
  };
}

export function isSocialPlatformConfigured(platform: SocialOAuthPlatform): boolean {
  const { clientId, clientSecret } = getSocialClientCredentials(platform);
  return Boolean(clientId && clientSecret);
}

/** Zero-dependency RFC 6265 cookie parser for Express requests. */
export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createPkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function createSocialOAuthState(platform: SocialOAuthPlatform): {
  state: string;
  nonce: string;
  codeChallenge?: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const spec = SOCIAL_PLATFORM_SPECS[platform];
  const pkce = spec.usesPkce ? createPkcePair() : undefined;

  pendingStates.set(state, {
    platform,
    nonceHash: sha256Hex(nonce),
    codeVerifier: pkce?.codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge: pkce?.codeChallenge };
}

export function consumeSocialOAuthState(
  platform: SocialOAuthPlatform,
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { ok: true; codeVerifier?: string } | { ok: false } {
  if (!incomingState || !cookieNonce) return { ok: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { ok: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.platform !== platform || entry.expiresAt <= Date.now()) return { ok: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return { ok: false };
  }
  return { ok: true, codeVerifier: entry.codeVerifier };
}

export function buildSocialAuthorizeUrl(platform: SocialOAuthPlatform, state: string, codeChallenge?: string): string | null {
  const spec = SOCIAL_PLATFORM_SPECS[platform];
  const { clientId } = getSocialClientCredentials(platform);
  if (!clientId) return null;

  const params = new URLSearchParams();
  params.set(spec.clientIdParam ?? 'client_id', clientId);
  params.set('redirect_uri', getSocialRedirectUri(platform));
  params.set('response_type', 'code');
  params.set('scope', spec.scope);
  params.set('state', state);

  if (platform === 'youtube') {
    params.set('access_type', 'online'); // Session-scoped short-lived access only (no offline refresh tokens)
    params.set('prompt', 'consent');
  } else if (platform === 'tiktok' && codeChallenge) {
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  }
  return `${spec.authorizeUrl}?${params.toString()}`;
}

export function saveSocialSessionToken(
  sessionId: string,
  platform: SocialOAuthPlatform,
  token: { accessToken: string; expiresInSeconds?: number; scope?: string; accountLabel?: string }
): void {
  const now = Date.now();
  // Prune fully expired session buckets
  for (const [sid, bucket] of sessions.entries()) {
    const alive = SOCIAL_OAUTH_PLATFORMS.some((p) => {
      const entry = bucket[p];
      return Boolean(entry && entry.expiresAt > now);
    });
    if (!alive) sessions.delete(sid);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (!oldest) break;
    sessions.delete(oldest);
  }

  const ttlMs = token.expiresInSeconds
    ? Math.min(SESSION_TTL_MS, Math.max(60_000, token.expiresInSeconds * 1000))
    : SESSION_TTL_MS;

  const existing = sessions.get(sessionId) ?? {};
  existing[platform] = {
    accessToken: token.accessToken,
    scope: token.scope || SOCIAL_PLATFORM_SPECS[platform].scope,
    accountLabel: token.accountLabel,
    connectedAt: new Date(now).toISOString(),
    expiresAt: now + ttlMs,
  };
  sessions.set(sessionId, existing);
}

export function getSocialSessionToken(
  sessionId: string | undefined,
  platform: SocialOAuthPlatform
): StoredSocialToken | null {
  if (!sessionId) return null;
  const bucket = sessions.get(sessionId);
  if (!bucket) return null;
  const entry = bucket[platform];
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    delete bucket[platform];
    return null;
  }
  return entry;
}

export function deleteSocialSessionToken(sessionId: string | undefined, platform?: SocialOAuthPlatform): void {
  if (!sessionId) return;
  if (!platform) {
    sessions.delete(sessionId);
    return;
  }
  const bucket = sessions.get(sessionId);
  if (!bucket) return;
  delete bucket[platform];
  if (!SOCIAL_OAUTH_PLATFORMS.some((p) => Boolean(bucket[p]))) {
    sessions.delete(sessionId);
  }
}

export function getSocialSessionStatus(sessionId: string | undefined) {
  return SOCIAL_OAUTH_PLATFORMS.map((platform) => {
    const spec = SOCIAL_PLATFORM_SPECS[platform];
    const token = getSocialSessionToken(sessionId, platform);
    return {
      platform,
      name: spec.name,
      shortLabel: spec.shortLabel,
      apiLabel: spec.apiLabel,
      scope: spec.scope,
      configured: isSocialPlatformConfigured(platform),
      connected: Boolean(token),
      accountLabel: token?.accountLabel ?? null,
      expiresAt: token ? new Date(token.expiresAt).toISOString() : null,
      redirectUri: getSocialRedirectUri(platform),
      eligibilityNote: spec.eligibilityNote,
      dashboardUrl: spec.dashboardUrl,
    };
  });
}

export function renderSocialOAuthCallbackHtml(
  platform: SocialOAuthPlatform,
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', platform }
    : { type: 'OAUTH_AUTH_ERROR', platform, error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? `${SOCIAL_PLATFORM_SPECS[platform].name} connected for this browser session. This window will close automatically.`
    : `${SOCIAL_PLATFORM_SPECS[platform].name} sign-in was not completed. You can close this window and try again.`;

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Social OAuth Callback</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#0d1422;color:#f6f1ed;padding:32px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/studio';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
