import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodePcmOrWav,
  encodeMonoWavBytes,
  mixVoiceoverWithAutoDuckedBed,
} from './audioDucking';

function makeSine(sampleRate: number, seconds: number, freq: number, amplitude: number): Float32Array {
  const out = new Float32Array(Math.round(sampleRate * seconds));
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.sin((2 * Math.PI * freq * i) / sampleRate) * amplitude;
  }
  return out;
}

test('encodeMonoWavBytes and decodePcmOrWav round-trip mono PCM faithfully', () => {
  const sr = 16000;
  const original = makeSine(sr, 0.5, 440, 0.5);
  const wav = encodeMonoWavBytes(original, sr);
  const decoded = decodePcmOrWav(wav, 'audio/wav');

  assert.equal(decoded.sampleRate, sr);
  assert.equal(decoded.samples.length, original.length);
  let maxErr = 0;
  for (let i = 0; i < original.length; i++) {
    maxErr = Math.max(maxErr, Math.abs(original[i] - decoded.samples[i]));
  }
  assert.ok(maxErr < 0.001, `Expected negligible quantization error, got ${maxErr}`);
});

test('mixVoiceoverWithAutoDuckedBed ducks bed beneath speech and swells on intro and final 3s CTA', () => {
  const sr = 16000;
  // 24s voiceover (starts after 2s intro, ends 4s before 30s mark)
  const voiceSamples = makeSine(sr, 24, 300, 0.45);
  // 10s instrumental bed (mixer loops cleanly to 30s)
  const bedSamples = makeSine(sr, 10, 220, 0.4);

  const mixed = mixVoiceoverWithAutoDuckedBed(
    { samples: voiceSamples, sampleRate: sr },
    { samples: bedSamples, sampleRate: sr },
    { targetDurationSeconds: 30, introSeconds: 2.0, ctaSwellSeconds: 3.0 }
  );

  assert.equal(mixed.durationSeconds, 30);
  assert.equal(mixed.sampleRate, sr);
  assert.ok(mixed.wavBytes.length > 44);
  assert.ok(
    mixed.profile.averageDuckGainDuringSpeech < mixed.profile.averageIntroGain,
    `Expected speech duck gain (${mixed.profile.averageDuckGainDuringSpeech}) < intro gain (${mixed.profile.averageIntroGain})`
  );
  assert.ok(
    mixed.profile.averageDuckGainDuringSpeech < mixed.profile.averageCtaSwellGain,
    `Expected speech duck gain (${mixed.profile.averageDuckGainDuringSpeech}) < CTA swell gain (${mixed.profile.averageCtaSwellGain})`
  );

  // Verify decoded output has exact length and no NaN or clipping artifacts
  const decoded = decodePcmOrWav(mixed.wavBytes, 'audio/wav');
  assert.equal(decoded.samples.length, sr * 30);
  for (let i = 0; i < decoded.samples.length; i += 257) {
    assert.ok(Number.isFinite(decoded.samples[i]));
    assert.ok(Math.abs(decoded.samples[i]) <= 1.0);
  }
});
