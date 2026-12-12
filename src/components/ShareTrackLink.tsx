import React, { useEffect, useRef, useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import {
  buildSharePath,
  isPlainPrimaryClick,
  shareFeedbackLabel,
  shareTrack,
  type ShareOutcome,
  type ShareTrackInput,
} from '../utils/shareUtils';

export interface ShareTrackLinkProps {
  track: ShareTrackInput;
  label?: string;
  compact?: boolean;
  variant?: 'auto' | 'dark' | 'light';
  className?: string;
  testId?: string;
  ariaLabel?: string;
}

/**
 * Semantic `<a href="/s/<track-id>">` share control:
 * - Middle-click / Cmd+click / Ctrl+click / right-click open `/s/<track-id>` natively in a new tab.
 * - Unmodified primary click invokes `navigator.share` when supported, ignores `AbortError`
 *   cancellations silently, and falls back to clipboard / textarea copy with clear checkmark feedback.
 */
export const ShareTrackLink: React.FC<ShareTrackLinkProps> = ({
  track,
  label = 'Share',
  compact = false,
  variant = 'auto',
  className = '',
  testId,
  ariaLabel,
}) => {
  const [state, setState] = useState<'idle' | 'shared' | 'copied'>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const href = buildSharePath(track.id);
  const confirmed = state === 'shared' || state === 'copied';
  const feedbackText = confirmed ? shareFeedbackLabel(state as ShareOutcome) : label;

  const handleClick = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainPrimaryClick(event)) {
      // Preserve native browser behavior for middle-click, Cmd+click, Ctrl+click, Shift+click.
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const outcome = await shareTrack(track);
    if (outcome === 'shared' || outcome === 'copied') {
      setState(outcome);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setState('idle');
        timerRef.current = null;
      }, 2600);
    }
    // AbortError ('cancelled') intentionally leaves state idle without touching clipboard or showing errors.
  };

  const baseClass = compact
    ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors'
    : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors';

  const toneClass = confirmed
    ? variant === 'light'
      ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
      : variant === 'dark'
        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
        : 'bg-emerald-50 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-400/50'
    : variant === 'light'
      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
      : variant === 'dark'
        ? 'bg-white/10 hover:bg-white/20 text-slate-100 border border-white/15'
        : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 dark:bg-white/10 dark:hover:bg-white/20 dark:text-slate-100 dark:border-white/15';

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      data-testid={testId}
      data-share-state={state}
      aria-label={ariaLabel ?? (confirmed ? `${feedbackText} for ${track.title}` : `Share ${track.title}`)}
      title={confirmed ? `${feedbackText}` : `Share ${track.title} (middle-click to open share page)`}
      className={`${baseClass} ${toneClass} ${className}`.trim()}
    >
      {confirmed ? (
        <Check
          className={`w-3.5 h-3.5 shrink-0 ${
            variant === 'light'
              ? 'text-emerald-700'
              : variant === 'dark'
                ? 'text-emerald-300'
                : 'text-emerald-700 dark:text-emerald-300'
          }`}
          aria-hidden="true"
        />
      ) : (
        <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{feedbackText}</span>
    </a>
  );
};
