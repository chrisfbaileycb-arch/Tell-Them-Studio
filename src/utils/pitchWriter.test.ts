import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPOT_DURATIONS,
  PITCH_TONES,
  normalizeSpotDurationSeconds,
  parseBulletPoints,
  targetWordRangeForDuration,
  countSpokenWords,
  estimateSpeechSeconds,
  composeLocalPitchDraft,
  buildPitchScriptPrompt,
  promptTimestampsForDuration,
} from './pitchWriter';
import { durationCreditCost, DURATION_CREDIT_TABLE } from '../config/plans';

test('normalizeSpotDurationSeconds maps legacy and new values onto 30/45/60/90s lock', () => {
  assert.deepEqual([...SPOT_DURATIONS], [30, 45, 60, 90]);
  assert.equal(normalizeSpotDurationSeconds(30), 30);
  assert.equal(normalizeSpotDurationSeconds('45s'), 45);
  assert.equal(normalizeSpotDurationSeconds('1:00 Standard'), 60);
  assert.equal(normalizeSpotDurationSeconds('90s'), 90);
  assert.equal(normalizeSpotDurationSeconds('3:50 Radio Master (Max)'), 90);
  assert.equal(normalizeSpotDurationSeconds('0:30 Clip'), 30);
  assert.equal(normalizeSpotDurationSeconds(undefined), 30);
});

test('parseBulletPoints strips markers and ignores blank lines', () => {
  const bullets = parseBulletPoints(`
    - Handmade sourdough baked at 5am
    * Locally roasted espresso
    3. Patio seating with fast Wi-Fi

    • Ready in 2 minutes
  `);
  assert.deepEqual(bullets, [
    'Handmade sourdough baked at 5am',
    'Locally roasted espresso',
    'Patio seating with fast Wi-Fi',
    'Ready in 2 minutes',
  ]);
});

test('targetWordRangeForDuration scales upward with duration and leaves room for Mode 2 intro/CTA swell', () => {
  const pure30 = targetWordRangeForDuration(30, 'voiceover-only', 'punchy-app-pitch');
  const bed30 = targetWordRangeForDuration(30, 'voiceover-jingle-bed', 'punchy-app-pitch');
  const pure90 = targetWordRangeForDuration(90, 'voiceover-only', 'punchy-app-pitch');

  assert.ok(bed30.speechWindowSeconds < pure30.speechWindowSeconds);
  assert.ok(pure30.targetWords < pure90.targetWords);
  assert.ok(pure30.minWords < pure30.targetWords && pure30.targetWords < pure30.maxWords);
});

test('composeLocalPitchDraft covers all 4 required tones and scales detail for longer durations', () => {
  assert.equal(PITCH_TONES.length, 4);
  const labels = PITCH_TONES.map((t) => t.label);
  assert.ok(labels.includes('Punchy App Pitch'));
  assert.ok(labels.includes('Warm Food & Restaurant Review'));
  assert.ok(labels.includes('Direct-Response Product Ad'));
  assert.ok(labels.includes('Calm Walkthrough'));

  for (const tone of PITCH_TONES) {
    const shortDraft = composeLocalPitchDraft({
      brandName: 'Harbor Roast',
      bulletPoints: '- Small-batch beans\n- Order ahead in 10 seconds',
      toneId: tone.id,
      durationSeconds: 30,
      audioMode: 'voiceover-only',
      callToAction: 'Visit harborroast.example today.',
    });
    const longDraft = composeLocalPitchDraft({
      brandName: 'Harbor Roast',
      bulletPoints: '- Small-batch beans\n- Order ahead in 10 seconds',
      toneId: tone.id,
      durationSeconds: 90,
      audioMode: 'voiceover-jingle-bed',
      callToAction: 'Visit harborroast.example today.',
    });

    assert.match(shortDraft, /Harbor Roast/);
    assert.match(shortDraft, /Small-batch beans/);
    assert.match(shortDraft, /harborroast\.example/);
    assert.ok(countSpokenWords(longDraft) > countSpokenWords(shortDraft));
    assert.ok(estimateSpeechSeconds(shortDraft, tone.id) > 0);
  }
});

test('buildPitchScriptPrompt distinguishes pure speech from auto-ducked bed mode', () => {
  const purePrompt = buildPitchScriptPrompt({
    brandName: 'QuickSplit',
    bulletPoints: 'Split dinner bills in one tap',
    toneId: 'punchy-app-pitch',
    durationSeconds: 30,
    audioMode: 'voiceover-only',
  });
  const bedPrompt = buildPitchScriptPrompt({
    brandName: 'QuickSplit',
    bulletPoints: 'Split dinner bills in one tap',
    toneId: 'punchy-app-pitch',
    durationSeconds: 60,
    audioMode: 'voiceover-jingle-bed',
  });

  assert.match(purePrompt, /ZERO background music/i);
  assert.match(bedPrompt, /auto-ducked jingle bed/i);
  assert.match(bedPrompt, /final 3-second call to action/i);
});

test('promptTimestampsForDuration constrains timeline markers inside locked spot length', () => {
  assert.deepEqual(promptTimestampsForDuration(30), ['0:08', '0:15', '0:22']);
  assert.ok(promptTimestampsForDuration(45).includes('0:40'));
  assert.ok(!promptTimestampsForDuration(45).includes('0:45'));
  assert.ok(promptTimestampsForDuration(90).includes('1:20'));
});

test('durationCreditCost meters every 30s–90s audio render at 1 generation across all modes', () => {
  for (const sec of SPOT_DURATIONS) {
    assert.equal(durationCreditCost(sec, 'custom-song'), 1);
    assert.equal(durationCreditCost(sec, 'voiceover-only'), 1);
    assert.equal(durationCreditCost(sec, 'voiceover-jingle-bed'), 1);
    assert.equal(DURATION_CREDIT_TABLE['custom-song'][sec], 1);
  }
});
