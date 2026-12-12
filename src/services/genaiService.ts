/**
 * GenAI Client Service (Server-Side Proxy Client)
 *
 * Communicates with the Express backend (/api/*) so all @google/genai calls
 * happen strictly on the server.
 */
import { logFunctionCall } from '../utils/logger';
import { createUniqueSongArtworkSvg } from '../../constants';
import type { GenerationFallback } from '../../types';
import { creditErrorFrom, noteCredits } from '../utils/creditsClient';
import type { LyricOption } from '../utils/lyricSplicer';

/**
 * Reads a metered generation response. Credit refusals (no session, no credits left) become a
 * `CreditError` with the server's message; every response's balance updates the credit store.
 */
async function readMetered<T>(res: Response, failure: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw creditErrorFrom(res.status, data) ?? new Error(data?.error || failure);
  }
  noteCredits(data?.credits);
  return data as T;
}

export const parseModelOutput = (text: string): { lyrics: string; metadata: string } => {
  logFunctionCall('parseModelOutput', { textLength: text.length });
  const metaMarkers = /Caption:|Instruments:|Metadata:|Structure:|Description:|Mood:|mosic:|bpm:/i;
  const match = text.search(metaMarkers);
  if (match !== -1) {
    return {
      lyrics: text.substring(0, match).trim(),
      metadata: text.substring(match).trim(),
    };
  }
  return { lyrics: text, metadata: '' };
};

/**
 * `renderId` is the receipt a charged render returns: it covers one AI title and one AI cover at
 * no extra cost. Without one the server answers with a simple title and no cover art.
 */
export const generateSongTitle = async (
  musicPrompt: string,
  lyricContext: string,
  renderId?: string
): Promise<string> => {
  logFunctionCall('generateSongTitle', { musicPrompt, lyricContextLength: lyricContext.length });
  try {
    const res = await fetch('/api/generate-title', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ musicPrompt, lyricContext, renderId }),
    });
    if (!res.ok) throw new Error('Title API failed');
    const data = await res.json();
    return data.title || 'Untitled Band Track';
  } catch (err) {
    console.error('Failed to generate title:', err);
    return 'Studio Band Track';
  }
};

export const generateCoverArt = async (
  musicPrompt: string,
  lyricContext: string,
  title?: string,
  motif: 'band' | 'podcast' | 'commercial' | 'halloween' | 'christmas' | 'radio' = 'band',
  genre?: string,
  creatorHandle?: string,
  seed?: string | number,
  renderId?: string
): Promise<string> => {
  logFunctionCall('generateCoverArt', { musicPrompt, lyricContextLength: lyricContext.length, title });
  try {
    const res = await fetch('/api/generate-cover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ musicPrompt, lyricContext, title, genre, renderId }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.coverImageUrl) return data.coverImageUrl;
    }
  } catch (imgErr) {
    console.warn('Falling back to unique song vector artwork:', imgErr);
  }
  // Unique song-coinciding vector artwork tailored to title, genre, prompt, and lyrics
  return createUniqueSongArtworkSvg({
    title: title || 'Original Studio Track',
    genre: genre || (motif === 'podcast' ? 'Podcast' : motif === 'commercial' ? 'Broadcast Spot' : 'Studio Band'),
    prompt: musicPrompt,
    lyrics: lyricContext,
    creatorHandle: creatorHandle || '@studio_voyager',
    seed: seed ?? `${title || ''}-${musicPrompt}`,
    motif,
  });
};

export const requestMusicGeneration = async (params: {
  promptText: string;
  isClip: boolean;
  durationSeconds?: 30 | 45 | 60 | 90;
  images: { data: string; mimeType: string }[];
}): Promise<{
  audioBase64: string;
  mimeType: string;
  rawText: string;
  durationSeconds?: 30 | 45 | 60 | 90;
  fallback?: GenerationFallback;
  renderId?: string;
}> => {
  const res = await fetch('/api/generate-music', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return readMetered(res, 'Music generation failed');
};

export const requestPodcastGeneration = async (params: {
  showTitle: string;
  episodeTopic: string;
  targetMinutes: number;
  hostAName: string;
  hostAVoice: string;
  hostBName: string;
  hostBVoice: string;
  scheduleDay: string;
  scheduleTime: string;
}) => {
  const res = await fetch('/api/generate-podcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return readMetered<any>(res, 'Podcast generation failed');
};

export const requestCommercialGeneration = async (params: {
  brandName: string;
  productOrService: string;
  targetAudience: string;
  adTone: string;
  callToAction: string;
  spotLength: '30s' | '45s' | '60s' | '90s';
  durationSeconds?: 30 | 45 | 60 | 90;
  voiceName: string;
  audioMode?: 'voiceover-only' | 'voiceover-jingle-bed';
  pitchTone?: 'punchy-app-pitch' | 'warm-food-review' | 'direct-response-ad' | 'calm-walkthrough';
  bulletPoints?: string | string[];
  customScript?: string;
  bedGenre?: string;
}) => {
  const res = await fetch('/api/generate-commercial', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return readMetered<any>(res, 'Commercial generation failed');
};

/** One metered request (1 credit) for a timed 30s/45s/60s/90s Script-to-Pitch or Pitch & Promo script draft. */
export const requestPitchScript = async (params: {
  brandName: string;
  bulletPoints: string | string[];
  tone?: 'punchy-app-pitch' | 'warm-food-review' | 'direct-response-ad' | 'calm-walkthrough';
  preset?: 'founder-investor-pitch' | 'two-host-breakdown' | 'restaurant-walkthrough' | 'app-store-description';
  durationSeconds: 30 | 45 | 60 | 90;
  audioMode: 'voiceover-only' | 'voiceover-jingle-bed';
  callToAction?: string;
  targetAudience?: string;
  hostAName?: string;
  hostBName?: string;
}): Promise<{
  headline: string;
  script: string;
  ctaLine: string;
  durationSeconds: 30 | 45 | 60 | 90;
  tone: string;
  preset?: string;
  audioMode: string;
}> => {
  const res = await fetch('/api/pitch-script', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return readMetered(res, 'Script-to-Pitch generation failed');
};

/** Renders a timed 30s/45s/60s/90s Pitch & Promo MP3 via ElevenLabs (or clean demo fallback when unconfigured). */
export const requestRenderPitch = async (params: {
  projectTitle: string;
  script: string;
  preset: 'founder-investor-pitch' | 'two-host-breakdown' | 'restaurant-walkthrough' | 'app-store-description';
  durationSeconds: 30 | 45 | 60 | 90;
  voiceKey: string;
  secondVoiceKey?: string;
  hostAName?: string;
  hostBName?: string;
  blendMusicBed: boolean;
  bedGenre?: string;
}): Promise<{
  title: string;
  script: string;
  preset: string;
  durationSeconds: 30 | 45 | 60 | 90;
  spotLength: '30s' | '45s' | '60s' | '90s';
  voiceLabel: string;
  provider: 'elevenlabs' | 'demo-fallback';
  endpoint?: string;
  useBrowserSpeechPreview?: boolean;
  audioBase64: string;
  mimeType: string;
  blendMusicBed: boolean;
  bedGenre?: string;
  bedAudioBase64?: string;
  bedMimeType?: string;
  duckingProfile?: { introSwellSeconds: number; duckLevel: number; ctaSwellSeconds: number };
  fallback?: GenerationFallback;
  renderId?: string;
}> => {
  const res = await fetch('/api/render-pitch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return readMetered(res, 'Pitch MP3 rendering failed');
};

/** One metered request (1 credit) for three spliceable lyric options. */
export const requestLyricOptions = async (params: {
  premise: string;
  genre: string;
  vocals: string;
}): Promise<{ options: LyricOption[] }> => {
  const res = await fetch('/api/lyric-options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return readMetered(res, 'Lyric writing failed');
};
