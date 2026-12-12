import React from 'react';

/**
 * Short, plain statement of who owns lyrics made in the studio. The full wording is in the
 * terms of use (section 4, "Your lyrics"); keep the two in step.
 */
export function LyricOwnershipNotice({ className = '' }: { className?: string }) {
  return (
    <p className={`lyric-ownership-notice ${className}`} data-testid="lyric-ownership-notice" role="note">
      <strong>Your lyrics are yours.</strong> Lyrics you write or assemble here, including AI-suggested sections you choose,
      edit or combine, belong to you, and you may use them commercially on any plan.{' '}
      <a href="/terms#lyrics-ownership" target="_blank" rel="noopener">
        Ownership terms
      </a>
    </p>
  );
}
