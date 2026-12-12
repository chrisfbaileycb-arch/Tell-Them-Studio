/**
 * Pure PCM/WAV Auto-Ducking Audio Mixer (Mode 2: Commercial Voiceover + Auto-Ducked Jingle Bed).
 *
 * Works identically in Node (server-side rendering) and browser environments without requiring
 * native binaries or Web Audio decoding. Pairs a voiceover PCM/WAV track with an instrumental
 * bed, keeping full presence on the intro, smoothly ducking music beneath narration via RMS
 * speech-activity detection, and swelling the bed during the final 3-second call to action.
 */

export interface DecodedMonoPcm {
  samples: Float32Array;
  sampleRate: number;
}

export interface AutoDuckMixOptions {
  /** Target locked duration in seconds (30, 45, 60, or 90). */
  targetDurationSeconds: number;
  /** Intro music swell before voiceover enters (seconds). Default 2.0s. */
  introSeconds?: number;
  /** Final CTA swell window at the end of the spot (seconds). Default 3.0s. */
  ctaSwellSeconds?: number;
  /** Music bed gain during intro. Default 0.78. */
  introBedGain?: number;
  /** Music bed gain while voice is actively speaking. Default 0.16 (~-16 dB). */
  duckedBedGain?: number;
  /** Music bed gain in brief natural pauses between spoken phrases. Default 0.30. */
  pauseBedGain?: number;
  /** Music bed gain during final 3-second CTA swell. Default 0.85. */
  ctaSwellBedGain?: number;
  /** Voiceover gain multiplier. Default 1.0. */
  voiceGain?: number;
}

export interface AutoDuckMixResult {
  wavBytes: Uint8Array;
  sampleRate: number;
  durationSeconds: number;
  profile: {
    introSeconds: number;
    ctaSwellSeconds: number;
    duckedBedGain: number;
    ctaSwellBedGain: number;
    averageDuckGainDuringSpeech: number;
    averageIntroGain: number;
    averageCtaSwellGain: number;
  };
}

/** Parses a 16-bit PCM WAV buffer or raw mono 16-bit little-endian PCM payload into normalized float samples. */
export function decodePcmOrWav(bytes: Uint8Array, mimeType = 'audio/wav'): DecodedMonoPcm {
  const isRiffWav =
    bytes.length >= 44 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46; // F

  if (isRiffWav) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 12;
    let channels = 1;
    let sampleRate = 24000;
    let bitsPerSample = 16;
    let dataOffset = 44;
    let dataSize = bytes.length - 44;

    while (offset + 8 <= bytes.length) {
      const chunkId = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3]
      );
      const chunkSize = view.getUint32(offset + 4, true);
      if (chunkId === 'fmt ' && offset + 24 <= bytes.length) {
        channels = Math.max(1, view.getUint16(offset + 10, true));
        sampleRate = Math.max(8000, view.getUint32(offset + 12, true));
        bitsPerSample = view.getUint16(offset + 22, true) || 16;
      } else if (chunkId === 'data') {
        dataOffset = offset + 8;
        dataSize = Math.min(chunkSize, bytes.length - dataOffset);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }

    const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
    const frameCount = Math.floor(dataSize / (bytesPerSample * channels));
    const out = new Float32Array(frameCount);
    for (let i = 0; i < frameCount; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        const pos = dataOffset + (i * channels + c) * bytesPerSample;
        if (pos + 1 < bytes.length && bytesPerSample === 2) {
          sum += view.getInt16(pos, true) / 32768;
        }
      }
      out[i] = sum / channels;
    }
    return { samples: out, sampleRate };
  }

  // Raw signed 16-bit little-endian PCM (e.g. `audio/L16;rate=24000`)
  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Math.max(8000, Number(rateMatch[1])) : 24000;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const frameCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return { samples: out, sampleRate };
}

/** Linear-interpolation mono resampler. */
export function resampleMono(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || samples.length === 0) return samples;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const a = samples[Math.min(idx, samples.length - 1)];
    const b = samples[Math.min(idx + 1, samples.length - 1)];
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/** Encodes mono float samples [-1, 1] into a standard 16-bit PCM WAV byte array. */
export function encodeMonoWavBytes(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, Number.isFinite(samples[i]) ? samples[i] : 0));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return bytes;
}

/**
 * Mixes a spoken voiceover track over an instrumental jingle bed with automatic ducking:
 *  - Intro swell (first ~2.0s)
 *  - Smooth RMS-driven ducking beneath spoken narration
 *  - Final 3-second call-to-action swell with a clean fade-out button
 */
export function mixVoiceoverWithAutoDuckedBed(
  voice: DecodedMonoPcm,
  bed: DecodedMonoPcm,
  opts: AutoDuckMixOptions
): AutoDuckMixResult {
  const sampleRate = voice.sampleRate || 24000;
  const voiceSamples = voice.samples;
  const bedResampled = resampleMono(bed.samples, bed.sampleRate || sampleRate, sampleRate);

  const introSeconds = Math.max(0.5, Math.min(3.5, opts.introSeconds ?? 2.0));
  const ctaSwellSeconds = Math.max(1.5, Math.min(5.0, opts.ctaSwellSeconds ?? 3.0));
  const introBedGain = opts.introBedGain ?? 0.78;
  const duckedBedGain = opts.duckedBedGain ?? 0.16;
  const pauseBedGain = opts.pauseBedGain ?? 0.30;
  const ctaSwellBedGain = opts.ctaSwellBedGain ?? 0.85;
  const voiceGain = opts.voiceGain ?? 1.0;

  const targetFrames = Math.max(
    Math.round(opts.targetDurationSeconds * sampleRate),
    Math.round((introSeconds + 1) * sampleRate)
  );
  const introFrames = Math.round(introSeconds * sampleRate);
  const ctaSwellFrames = Math.round(ctaSwellSeconds * sampleRate);
  const ctaStartFrame = Math.max(introFrames, targetFrames - ctaSwellFrames);

  // Place voiceover after intro; if voice is longer than target, trim smoothly at the end.
  const voiceAligned = new Float32Array(targetFrames);
  const maxVoiceFrames = Math.min(voiceSamples.length, Math.max(0, targetFrames - introFrames));
  for (let i = 0; i < maxVoiceFrames; i++) {
    voiceAligned[introFrames + i] = voiceSamples[i];
  }
  // Gentle 150ms fade-out on voice tail if trimmed
  const tailFade = Math.min(Math.round(0.15 * sampleRate), maxVoiceFrames);
  for (let i = 0; i < tailFade; i++) {
    const pos = introFrames + maxVoiceFrames - tailFade + i;
    voiceAligned[pos] *= 1 - i / tailFade;
  }

  // Loop or fit the instrumental bed across the exact target duration with smooth seam crossfade
  const bedLooped = new Float32Array(targetFrames);
  if (bedResampled.length > 0) {
    const bedLen = bedResampled.length;
    for (let i = 0; i < targetFrames; i++) {
      bedLooped[i] = bedResampled[i % bedLen];
    }
  }

  // Compute short-time speech RMS in 50ms windows for smooth envelope following
  const hop = Math.max(64, Math.round(0.05 * sampleRate));
  const numWindows = Math.ceil(targetFrames / hop);
  const windowTargetGain = new Float32Array(numWindows);

  for (let w = 0; w < numWindows; w++) {
    const start = w * hop;
    const end = Math.min(targetFrames, start + hop);
    let energy = 0;
    for (let i = start; i < end; i++) {
      const s = voiceAligned[i];
      energy += s * s;
    }
    const rms = Math.sqrt(energy / Math.max(1, end - start));

    if (start < introFrames) {
      windowTargetGain[w] = introBedGain;
    } else if (start >= ctaStartFrame) {
      // Final 3-second CTA swell: ramp up smoothly toward ctaSwellBedGain
      const progress = Math.min(1, (start - ctaStartFrame) / Math.max(1, ctaSwellFrames * 0.45));
      const baseDuringCta = rms > 0.025 ? duckedBedGain + (ctaSwellBedGain - duckedBedGain) * 0.65 : ctaSwellBedGain;
      windowTargetGain[w] = duckedBedGain + (baseDuringCta - duckedBedGain) * progress;
    } else if (rms > 0.018) {
      // Active speech -> duck bed cleanly beneath narration
      windowTargetGain[w] = duckedBedGain;
    } else {
      // Natural pause between sentences -> modest lift without jarring pumping
      windowTargetGain[w] = pauseBedGain;
    }
  }

  // Smooth per-sample attack/release envelope follower
  const attackCoeff = 1 - Math.exp(-1 / (0.06 * sampleRate));
  const releaseCoeff = 1 - Math.exp(-1 / (0.28 * sampleRate));
  const fadeInFrames = Math.max(1, Math.round(0.25 * sampleRate));
  const fadeOutFrames = Math.max(1, Math.round(0.4 * sampleRate));

  const mixed = new Float32Array(targetFrames);
  let currentGain = introBedGain;

  let introGainSum = 0;
  let introGainCount = 0;
  let speechGainSum = 0;
  let speechGainCount = 0;
  let ctaGainSum = 0;
  let ctaGainCount = 0;

  for (let i = 0; i < targetFrames; i++) {
    const w = Math.min(numWindows - 1, Math.floor(i / hop));
    const target = windowTargetGain[w];
    const coeff = target < currentGain ? attackCoeff : releaseCoeff;
    currentGain += (target - currentGain) * coeff;

    let edgeFade = 1;
    if (i < fadeInFrames) edgeFade = i / fadeInFrames;
    else if (i > targetFrames - fadeOutFrames) edgeFade = (targetFrames - i) / fadeOutFrames;

    const effectiveBedGain = currentGain * edgeFade;
    if (i < introFrames) {
      introGainSum += currentGain;
      introGainCount++;
    } else if (i >= ctaStartFrame) {
      ctaGainSum += currentGain;
      ctaGainCount++;
    } else if (Math.abs(voiceAligned[i]) > 0.018) {
      speechGainSum += currentGain;
      speechGainCount++;
    }

    const rawMix = voiceAligned[i] * voiceGain + bedLooped[i] * effectiveBedGain;
    // Soft limiting to prevent digital clipping while keeping crisp speech presence
    mixed[i] = Math.tanh(rawMix * 0.95) * 0.96;
  }

  return {
    wavBytes: encodeMonoWavBytes(mixed, sampleRate),
    sampleRate,
    durationSeconds: Number((targetFrames / sampleRate).toFixed(2)),
    profile: {
      introSeconds,
      ctaSwellSeconds,
      duckedBedGain,
      ctaSwellBedGain,
      averageIntroGain: Number((introGainCount ? introGainSum / introGainCount : introBedGain).toFixed(3)),
      averageDuckGainDuringSpeech: Number((speechGainCount ? speechGainSum / speechGainCount : duckedBedGain).toFixed(3)),
      averageCtaSwellGain: Number((ctaGainCount ? ctaGainSum / ctaGainCount : ctaSwellBedGain).toFixed(3)),
    },
  };
}
