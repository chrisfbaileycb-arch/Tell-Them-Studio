/**
 * Share page (/s/:id) enhancements: Web Share API + clipboard fallback, and report a track.
 * The page itself is rendered by the server, so listening and reading work without this script.
 */
import './main';
import { isPlainPrimaryClick, shareFeedbackLabel, shareTrack } from '../utils/shareUtils';

const status = document.querySelector<HTMLElement>('[data-share-status]');
const say = (text: string) => {
  if (status) status.textContent = text;
};

const article = document.querySelector<HTMLElement>('article.share[data-creation]');
const shareControl = document.querySelector<HTMLElement>('[data-copy-link]');
if (shareControl) {
  const defaultLabel = shareControl.textContent?.trim() || 'Share';
  let resetTimer: number | null = null;

  shareControl.addEventListener('click', async (event) => {
    if (shareControl.tagName === 'A' && !isPlainPrimaryClick(event as MouseEvent)) {
      return;
    }
    event.preventDefault();

    const url = window.location.href.split('#')[0];
    const outcome = await shareTrack({
      id: article?.dataset.creation || '',
      title: article?.dataset.title || document.title,
      creatorHandle: article?.dataset.creator || undefined,
      genre: article?.dataset.genre || undefined,
      kind: article?.dataset.kind || undefined,
      url,
    });

    if (outcome === 'cancelled') {
      return;
    }
    const label = shareFeedbackLabel(outcome);
    if (outcome === 'shared' || outcome === 'copied') {
      shareControl.dataset.shareState = outcome;
      shareControl.textContent = `✓ ${label}`;
      say(outcome === 'shared' ? 'Shared!' : 'Link copied! Paste it anywhere to share this.');
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        shareControl.dataset.shareState = 'idle';
        shareControl.textContent = defaultLabel;
        resetTimer = null;
      }, 2600);
    } else {
      say(`Copy this link: ${url}`);
    }
  });
}

const reportForm = document.querySelector<HTMLFormElement>('[data-report]');
if (reportForm) {
  const result = reportForm.querySelector<HTMLElement>('[data-report-status]');
  reportForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = reportForm.dataset.report ?? '';
    const data = new FormData(reportForm);
    const submit = reportForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      const response = await fetch(`/api/creations/${encodeURIComponent(id)}/reports`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: String(data.get('reason') ?? 'other'),
          details: String(data.get('details') ?? '').trim() || undefined,
        }),
      });
      if (response.ok) {
        if (result) result.textContent = 'Thanks. Your report was received and will be reviewed.';
        reportForm.querySelectorAll<HTMLElement>('label, button').forEach((el) => (el.hidden = true));
        return;
      }
      if (result) {
        result.textContent =
          response.status === 429
            ? 'Too many reports from this device. Please try again later.'
            : 'The report could not be sent. Please try again.';
      }
    } catch {
      if (result) result.textContent = 'The report could not be sent. Check your connection and try again.';
    }
    if (submit) submit.disabled = false;
  });
}
