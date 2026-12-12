/**
 * Unified Web Share API + Clipboard Fallback utilities.
 *
 * Used across PublicCommunityShowcase, SongCard, StudioPlayer, PersistentCommunityPlayer,
 * and the standalone share page (/s/:id).
 */

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

export interface ShareTrackInput {
  id: string;
  title: string;
  creatorHandle?: string;
  genre?: string;
  kind?: 'music' | 'podcast' | 'commercial' | string;
  /** Optional explicit share URL override (defaults to `/s/<id>` on current origin). */
  url?: string;
}

export interface SharePayload {
  title: string;
  text: string;
  url: string;
}

export interface ShareEnvironment {
  origin?: string;
  navigator?: {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data?: ShareData) => boolean;
    clipboard?: {
      writeText?: (text: string) => Promise<void>;
    };
  };
  document?: {
    createElement: (tag: string) => HTMLTextAreaElement;
    body?: {
      appendChild: (node: Node) => Node;
      removeChild: (node: Node) => Node;
    } | null;
    execCommand?: (commandId: string) => boolean;
  };
}

/** Semantic relative share route preserved on `<a href>` elements for middle-click/new-tab navigation. */
export function buildSharePath(trackId: string): string {
  const cleaned = trackId.trim();
  return `/s/${encodeURIComponent(cleaned)}`;
}

/** Builds a full share URL (`/s/<track-id>`) using the provided origin or `window.location.origin`. */
export function buildShareUrl(trackId: string, origin?: string): string {
  const path = buildSharePath(trackId);
  const resolvedOrigin =
    origin ?? (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  if (!resolvedOrigin) return path;
  return `${resolvedOrigin.replace(/\/+$/, '')}${path}`;
}

/** Builds Web Share metadata containing the full `/s/<id>` URL, title, and creator context. */
export function buildSharePayload(input: ShareTrackInput, origin?: string): SharePayload {
  const titleText = input.title?.trim() || 'Untitled Studio Track';
  const creator = input.creatorHandle?.trim();
  const kindLabel =
    input.kind === 'podcast'
      ? 'podcast episode'
      : input.kind === 'commercial'
        ? 'commercial spot'
        : 'track';
  const genrePart = input.genre?.trim() ? `${input.genre.trim()} ` : '';
  const url = input.url?.trim() || buildShareUrl(input.id, origin);
  const title = creator ? `${titleText} by ${creator} · Tell Them Studio` : `${titleText} · Tell Them Studio`;
  const text = creator
    ? `Listen to "${titleText}" (${genrePart}${kindLabel}) by ${creator} on Tell Them Studio.`
    : `Listen to "${titleText}" (${genrePart}${kindLabel}) on Tell Them Studio.`;
  return { title, text, url };
}

/**
 * Copies text using `navigator.clipboard.writeText`, falling back to a hidden `<textarea>`
 * and `document.execCommand('copy')` when Clipboard API is unavailable or restricted.
 */
export async function copyTextWithFallback(text: string, env?: ShareEnvironment): Promise<boolean> {
  const nav = env?.navigator ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  const doc = env?.document ?? (typeof document !== 'undefined' ? document : undefined);
  if (doc && doc.body) {
    let textarea: HTMLTextAreaElement | null = null;
    try {
      textarea = doc.createElement('textarea') as HTMLTextAreaElement;
      textarea.value = text;
      textarea.setAttribute('readonly', 'true');
      textarea.setAttribute('aria-hidden', 'true');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      textarea.style.pointerEvents = 'none';
      doc.body.appendChild(textarea);
      textarea.focus?.();
      textarea.select();
      textarea.setSelectionRange?.(0, text.length);
      const copied = typeof doc.execCommand === 'function' ? Boolean(doc.execCommand('copy')) : false;
      return copied;
    } catch {
      return false;
    } finally {
      if (textarea && doc.body) {
        try {
          doc.body.removeChild(textarea);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }

  return false;
}

/**
 * Invokes `navigator.share` when supported and permitted, ignores user cancellations (`AbortError`)
 * without touching the clipboard, and automatically falls back to clipboard copy otherwise.
 */
export async function shareTrack(input: ShareTrackInput, env?: ShareEnvironment): Promise<ShareOutcome> {
  const payload = buildSharePayload(input, env?.origin);
  const nav = env?.navigator ?? (typeof navigator !== 'undefined' ? navigator : undefined);

  if (nav && typeof nav.share === 'function') {
    let canShare = true;
    if (typeof nav.canShare === 'function') {
      try {
        canShare = nav.canShare(payload);
      } catch {
        canShare = false;
      }
    }
    if (canShare) {
      try {
        await nav.share(payload);
        return 'shared';
      } catch (err: unknown) {
        const errName =
          err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
        if (errName === 'AbortError') {
          return 'cancelled';
        }
        // Any other error (e.g. NotAllowedError in iframe or unsupported desktop context) falls back to clipboard.
      }
    }
  }

  const copied = await copyTextWithFallback(payload.url, env);
  return copied ? 'copied' : 'failed';
}

/** Human-friendly confirmation feedback for UI buttons and status regions. */
export function shareFeedbackLabel(outcome: ShareOutcome): string | null {
  if (outcome === 'shared') return 'Shared!';
  if (outcome === 'copied') return 'Link copied!';
  if (outcome === 'failed') return 'Copy link';
  return null;
}

/** True when a click event is an unmodified primary click (preserving middle-click / Cmd+click / Ctrl+click). */
export function isPlainPrimaryClick(event: {
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}): boolean {
  return (
    (event.button === undefined || event.button === 0) &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
