import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ELEVENLABS_VOICE_PROFILES,
  PITCH_STUDIO_PRESETS,
  buildFfmpegCoverVideoArgs,
  buildFfmpegMuxArgs,
  buildPitchPromoPrompt,
  checkVideoFileSize,
  composeLocalPitchPromoScript,
  estimatePitchPromoSeconds,
  matchVideoDurationToSpotLock,
  parseDialogueTurns,
  pitchPromoWordBudget,
  resolveElevenLabsVoice,
} from './pitchStudio';

test('PITCH_STUDIO_PRESETS includes all 4 required presets with 2-host flag only on breakdown', () => {
  assert.equal(PITCH_STUDIO_PRESETS.length, 4);
  const twoHost = PITCH_STUDIO_PRESETS.filter((p) => p.isTwoHost);
  assert.equal(twoHost.length, 1);
  assert.equal(twoHost[0].id, 'two-host-breakdown');
});

test('resolveElevenLabsVoice strictly allowlists server-side voice IDs', () => {
  const known = resolveElevenLabsVoice('adam');
  assert.equal(known.key, 'adam');
  assert.ok(known.elevenLabsVoiceId.length > 10);

  // Path traversal / untrusted input falls back safely to an allowlisted voice
  const untrusted = resolveElevenLabsVoice('../../etc/passwd?foo=bar', 'rachel');
  assert.equal(untrusted.key, 'rachel');
  assert.ok(ELEVENLABS_VOICE_PROFILES.some((v) => v.elevenLabsVoiceId === untrusted.elevenLabsVoiceId));
});

test('parseDialogueTurns splits 2-host podcast script into alternating speaker turns', () => {
  const script = [
    'Adam: Welcome back—have you tried SnapMenu?',
    'Bella: Just tested it! Zero app download for guests.',
    'Adam: And tickets route straight to the kitchen.',
  ].join('\n');

  const turns = parseDialogueTurns(script, 'Adam', 'Bella');
  assert.equal(turns.length, 3);
  assert.deepEqual(
    turns.map((t) => [t.speaker, t.hostIndex]),
    [
      ['Adam', 0],
      ['Bella', 1],
      ['Adam', 0],
    ]
  );
});

test('composeLocalPitchPromoScript generates timed single-narrator and 2-host scripts across 30s-90s', () => {
  const twoHost = composeLocalPitchPromoScript({
    projectTitle: 'SnapMenu',
    roughNotes: '- Instant QR ordering\n- Higher ticket averages\n- Syncs with kitchen screens',
    presetId: 'two-host-breakdown',
    durationSeconds: 60,
    blendMusicBed: true,
    callToAction: 'Try snapmenu.io today.',
    hostAName: 'Adam',
    hostBName: 'Bella',
  });
  assert.ok(twoHost.includes('Adam:'));
  assert.ok(twoHost.includes('Bella:'));
  assert.ok(estimatePitchPromoSeconds(twoHost, 'two-host-breakdown') > 20);

  const founder30 = composeLocalPitchPromoScript({
    projectTitle: 'PulseDeck',
    roughNotes: '- Cuts reporting from 6 hours to 90 seconds\n- 140 active beta teams',
    presetId: 'founder-investor-pitch',
    durationSeconds: 30,
    blendMusicBed: false,
  });
  const founder90 = composeLocalPitchPromoScript({
    projectTitle: 'PulseDeck',
    roughNotes: '- Cuts reporting from 6 hours to 90 seconds\n- 140 active beta teams',
    presetId: 'founder-investor-pitch',
    durationSeconds: 90,
    blendMusicBed: false,
  });
  assert.ok(founder90.length > founder30.length);

  const budget30 = pitchPromoWordBudget(30, 'founder-investor-pitch', false);
  const budget90 = pitchPromoWordBudget(90, 'founder-investor-pitch', true);
  assert.ok(budget90.targetWords > budget30.targetWords);

  const prompt = buildPitchPromoPrompt({
    projectTitle: 'SnapMenu',
    roughNotes: '- QR ordering',
    presetId: 'two-host-breakdown',
    durationSeconds: 45,
    blendMusicBed: true,
  });
  assert.ok(prompt.includes('45-second'));
  assert.ok(prompt.includes('2-host podcast-style dialogue'));
});

test('matchVideoDurationToSpotLock snaps detected MP4 runtimes to 30s/45s/60s/90s', () => {
  assert.equal(matchVideoDurationToSpotLock(18), 30);
  assert.equal(matchVideoDurationToSpotLock(31), 30);
  assert.equal(matchVideoDurationToSpotLock(43.2), 45);
  assert.equal(matchVideoDurationToSpotLock(58.5), 60);
  assert.equal(matchVideoDurationToSpotLock(86), 90);
  assert.equal(matchVideoDurationToSpotLock(125), 90);
});

test('checkVideoFileSize warns gracefully above 150 MB', () => {
  const ok = checkVideoFileSize(42 * 1024 * 1024);
  assert.equal(ok.oversized, false);
  assert.equal(ok.notice, null);

  const huge = checkVideoFileSize(172 * 1024 * 1024);
  assert.equal(huge.oversized, true);
  assert.ok(huge.notice && huge.notice.includes('150 MB'));
});

test('buildFfmpegMuxArgs preserves -c:v copy for both replace and 22% auto-duck modes', () => {
  const replaceArgs = buildFfmpegMuxArgs({
    videoInputName: 'input.mp4',
    audioInputName: 'audio.mp3',
    outputName: 'out.mp4',
    blendMode: 'replace',
  });
  assert.ok(replaceArgs.includes('-c:v') && replaceArgs[replaceArgs.indexOf('-c:v') + 1] === 'copy');
  assert.ok(replaceArgs.includes('1:a:0'));

  const duckArgs = buildFfmpegMuxArgs({
    videoInputName: 'input.mp4',
    audioInputName: 'audio.mp3',
    outputName: 'out.mp4',
    blendMode: 'auto-duck',
  });
  assert.ok(duckArgs.includes('-c:v') && duckArgs[duckArgs.indexOf('-c:v') + 1] === 'copy');
  assert.ok(duckArgs.some((a) => a.includes('volume=0.22') && a.includes('amix=')));

  const coverArgs = buildFfmpegCoverVideoArgs({
    imageInputName: 'cover.png',
    audioInputName: 'audio.mp3',
    outputName: 'seeder.mp4',
  });
  assert.ok(coverArgs.includes('-tune') && coverArgs.includes('stillimage'));
  assert.ok(coverArgs.includes('libx264'));
});
