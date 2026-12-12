/**
 * Resolves the Express `trust proxy` setting from `TRUST_PROXY`.
 *
 * Defaults to `1` (a single reverse-proxy hop such as Cloud Run, AI Studio preview,
 * Render, Railway, or Fly) in both development and production so `express-rate-limit`
 * resolves visitor IPs accurately without throwing `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR`
 * and never enables permissive boolean `true` (`ERR_ERL_PERMISSIVE_TRUST_PROXY`).
 *
 * Set `TRUST_PROXY=false` or `TRUST_PROXY=0` to disable proxy trust explicitly, or a
 * higher positive integer (e.g. `2`) when an additional CDN sits in front of the proxy.
 */
export function resolveTrustProxy(rawValue: string | undefined = process.env.TRUST_PROXY): number | boolean | string {
  const raw = rawValue?.trim().toLowerCase();
  if (!raw) return 1;
  if (raw === 'false' || raw === '0') return false;
  if (raw === 'true') return 1;
  if (/^-?\d+$/.test(raw)) {
    const hops = Number(raw);
    return hops > 0 ? hops : false;
  }
  return raw;
}
