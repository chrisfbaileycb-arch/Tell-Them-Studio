import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterVaultItems,
  formatVaultBytes,
  inferVaultCategory,
  type VaultItem,
} from './libraryVault';

const SAMPLE_ITEMS: VaultItem[] = [
  {
    id: 'v-1',
    owner: '@studio_guest',
    title: 'Saturday Bakery Jingle',
    category: 'song',
    workspace: 'music',
    genreOrPreset: 'Acoustic Pop',
    durationLabel: '30s',
    scriptOrPrompt: 'Warm sourdough bread and espresso on Penn Ave',
    createdAt: '2026-12-10T10:00:00Z',
    mimeType: 'audio/mpeg',
    filename: 'Saturday_Bakery_Jingle.mp3',
    sizeBytes: 512000,
    source: 'vault',
  },
  {
    id: 'v-2',
    owner: '@studio_guest',
    title: 'PulseDeck AI Ops Founder Pitch',
    category: 'voiceover',
    workspace: 'pitch',
    genreOrPreset: 'Single-Narrator Founder Pitch',
    durationLabel: '60s',
    scriptOrPrompt: 'Cut incident triage by 70 percent with live runbooks',
    createdAt: '2026-12-11T10:00:00Z',
    mimeType: 'audio/mpeg',
    filename: 'PulseDeck_Pitch.mp3',
    sizeBytes: 980000,
    source: 'vault',
  },
  {
    id: 'v-3',
    owner: '@studio_guest',
    title: 'Ember & Olive Walkthrough Cut',
    category: 'video',
    workspace: 'pitch',
    genreOrPreset: 'Restaurant Walkthrough',
    durationLabel: '45s',
    scriptOrPrompt: 'Morning espresso pour and croissants vertical video',
    createdAt: '2026-12-11T14:00:00Z',
    mimeType: 'video/mp4',
    filename: 'Ember_Olive_Walkthrough.mp4',
    sizeBytes: 4200000,
    source: 'vault',
  },
];

describe('private library vault helpers', () => {
  it('infers categories from mimeType and workspace context', () => {
    assert.equal(inferVaultCategory({ mimeType: 'video/mp4', workspace: 'music' }), 'video');
    assert.equal(inferVaultCategory({ mimeType: 'audio/mpeg', workspace: 'pitch' }), 'voiceover');
    assert.equal(inferVaultCategory({ mimeType: 'audio/wav', workspace: 'music', genreOrPreset: 'Pop Band' }), 'song');
  });

  it('filters items by category and search query across title, script, and filename', () => {
    assert.equal(filterVaultItems(SAMPLE_ITEMS, { category: 'all', query: '' }).length, 3);
    assert.equal(filterVaultItems(SAMPLE_ITEMS, { category: 'video', query: '' }).length, 1);
    assert.equal(filterVaultItems(SAMPLE_ITEMS, { category: 'voiceover', query: 'triage' }).length, 1);
    assert.equal(filterVaultItems(SAMPLE_ITEMS, { category: 'song', query: 'sourdough' })[0]?.id, 'v-1');
    assert.equal(filterVaultItems(SAMPLE_ITEMS, { category: 'all', query: 'mp4' })[0]?.id, 'v-3');
  });

  it('formats file sizes cleanly', () => {
    assert.equal(formatVaultBytes(0), '');
    assert.equal(formatVaultBytes(750), '750 B');
    assert.equal(formatVaultBytes(512 * 1024), '512 KB');
    assert.equal(formatVaultBytes(2.5 * 1024 * 1024), '2.5 MB');
  });
});
