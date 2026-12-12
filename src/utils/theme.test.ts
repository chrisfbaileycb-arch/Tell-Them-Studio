import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveInitialTheme, THEME_INIT_INLINE_SCRIPT, THEME_STORAGE_KEY } from './theme';

describe('theme preference resolution', () => {
  it('honors explicit stored light preference over OS dark mode', () => {
    assert.equal(resolveInitialTheme('light', false), 'light');
  });

  it('honors explicit stored dark preference over OS light mode', () => {
    assert.equal(resolveInitialTheme('dark', true), 'dark');
  });

  it('falls back to prefers-color-scheme: light when nothing is stored', () => {
    assert.equal(resolveInitialTheme(null, true), 'light');
    assert.equal(resolveInitialTheme(undefined, true), 'light');
  });

  it('defaults to obsidian dark mode when nothing is stored and OS prefers dark', () => {
    assert.equal(resolveInitialTheme(null, false), 'dark');
    assert.equal(resolveInitialTheme('invalid-value', false), 'dark');
  });

  it('embeds the shared storage key in the anti-FOUC inline script', () => {
    assert.ok(THEME_INIT_INLINE_SCRIPT.includes(THEME_STORAGE_KEY));
    assert.ok(THEME_INIT_INLINE_SCRIPT.includes('prefers-color-scheme: light'));
  });
});
