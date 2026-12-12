import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSharePath,
  buildShareUrl,
  buildSharePayload,
  copyTextWithFallback,
  shareTrack,
  shareFeedbackLabel,
  isPlainPrimaryClick,
  type ShareEnvironment,
} from './shareUtils';

test('buildSharePath and buildShareUrl construct clean /s/<track-id> routes', () => {
  assert.equal(buildSharePath('track-42'), '/s/track-42');
  assert.equal(buildSharePath(' id with space '), '/s/id%20with%20space');
  assert.equal(buildShareUrl('track-42', 'https://tellthemstudio.com/'), 'https://tellthemstudio.com/s/track-42');
  assert.equal(buildShareUrl('track-42', ''), '/s/track-42');
});

test('buildSharePayload includes track title, creator handle, genre, and /s/<id> URL', () => {
  const payload = buildSharePayload(
    {
      id: 'trk-abc',
      title: 'Morning Coffee Jingle',
      creatorHandle: '@roaster_co',
      genre: 'Pop Band',
      kind: 'commercial',
    },
    'https://studio.example'
  );
  assert.equal(payload.url, 'https://studio.example/s/trk-abc');
  assert.match(payload.title, /Morning Coffee Jingle/);
  assert.match(payload.title, /@roaster_co/);
  assert.match(payload.text, /Pop Band commercial spot/);
  assert.match(payload.text, /@roaster_co/);
});

test('shareTrack uses navigator.share when supported and returns shared', async () => {
  let sharedData: ShareData | null = null;
  let clipboardCalled = false;
  const env: ShareEnvironment = {
    origin: 'https://studio.example',
    navigator: {
      canShare: () => true,
      share: async (data) => {
        sharedData = data;
      },
      clipboard: {
        writeText: async () => {
          clipboardCalled = true;
        },
      },
    },
  };

  const outcome = await shareTrack({ id: 'abc', title: 'Neon Runner', creatorHandle: '@maya' }, env);
  assert.equal(outcome, 'shared');
  assert.equal(clipboardCalled, false);
  assert.equal(sharedData?.url, 'https://studio.example/s/abc');
  assert.equal(shareFeedbackLabel(outcome), 'Shared!');
});

test('shareTrack ignores AbortError without touching clipboard or returning failure', async () => {
  let clipboardTouched = false;
  let execCommandCalled = false;
  const env: ShareEnvironment = {
    origin: 'https://studio.example',
    navigator: {
      share: async () => {
        const err = new Error('User cancelled share sheet');
        err.name = 'AbortError';
        throw err;
      },
      clipboard: {
        writeText: async () => {
          clipboardTouched = true;
        },
      },
    },
    document: {
      createElement: () => ({} as HTMLTextAreaElement),
      body: {
        appendChild: (n) => n,
        removeChild: (n) => n,
      },
      execCommand: () => {
        execCommandCalled = true;
        return true;
      },
    },
  };

  const outcome = await shareTrack({ id: 'abc', title: 'Cancelled Track' }, env);
  assert.equal(outcome, 'cancelled');
  assert.equal(clipboardTouched, false);
  assert.equal(execCommandCalled, false);
  assert.equal(shareFeedbackLabel(outcome), null);
});

test('shareTrack falls back to navigator.clipboard.writeText when navigator.share is blocked or absent', async () => {
  let copiedText = '';
  const env: ShareEnvironment = {
    origin: 'https://studio.example',
    navigator: {
      share: async () => {
        const err = new Error('Share blocked by permissions policy');
        err.name = 'NotAllowedError';
        throw err;
      },
      clipboard: {
        writeText: async (text) => {
          copiedText = text;
        },
      },
    },
  };

  const outcome = await shareTrack({ id: 'spot-90', title: 'Bakery Pitch' }, env);
  assert.equal(outcome, 'copied');
  assert.equal(copiedText, 'https://studio.example/s/spot-90');
  assert.equal(shareFeedbackLabel(outcome), 'Link copied!');
});

test('copyTextWithFallback falls back to hidden textarea and document.execCommand(copy)', async () => {
  let appended = false;
  let removed = false;
  let selected = false;
  let copiedCommand = '';
  const fakeTextarea = {
    value: '',
    style: {} as CSSStyleDeclaration,
    setAttribute: () => {},
    focus: () => {},
    select: () => {
      selected = true;
    },
    setSelectionRange: () => {},
  } as unknown as HTMLTextAreaElement;

  const env: ShareEnvironment = {
    origin: 'https://studio.example',
    navigator: {
      clipboard: {
        writeText: async () => {
          throw new Error('Clipboard denied');
        },
      },
    },
    document: {
      createElement: () => fakeTextarea,
      body: {
        appendChild: (node) => {
          appended = true;
          return node;
        },
        removeChild: (node) => {
          removed = true;
          return node;
        },
      },
      execCommand: (cmd) => {
        copiedCommand = cmd;
        return true;
      },
    },
  };

  const ok = await copyTextWithFallback('https://studio.example/s/legacy-1', env);
  assert.equal(ok, true);
  assert.equal(fakeTextarea.value, 'https://studio.example/s/legacy-1');
  assert.equal(appended, true);
  assert.equal(selected, true);
  assert.equal(copiedCommand, 'copy');
  assert.equal(removed, true);
});

test('isPlainPrimaryClick allows unmodified primary clicks and skips middle/cmd/ctrl clicks', () => {
  assert.equal(isPlainPrimaryClick({ button: 0 }), true);
  assert.equal(isPlainPrimaryClick({ button: 1 }), false);
  assert.equal(isPlainPrimaryClick({ button: 0, metaKey: true }), false);
  assert.equal(isPlainPrimaryClick({ button: 0, ctrlKey: true }), false);
  assert.equal(isPlainPrimaryClick({ button: 0, shiftKey: true }), false);
});
