/**
 * Shared AI SEO Caption & Editable 5-Tag Pack generator for both
 * Social Music & Jingle Studio and Marketing & Video Pitch Studio.
 *
 * Slot contract:
 *   #1 Niche / Industry tag (e.g., #LocalRestaurant, #SaaSLaunch, #WorshipMusic)
 *   #2 Audio / Style tag (e.g., #BrandStory, #AppDemo, #OriginalSound)
 *   #3 High-intent searchable long-tail tag
 *   #4 Platform format tag (e.g., #Shorts, #TikTokAudio, #InstagramReels)
 *   #5 #TellThemStudio (always placed in the 5th and final slot)
 */

export type SocialPublishPlatform = 'youtube' | 'tiktok' | 'instagram' | 'embed';
export type StudioSourceKind = 'music' | 'pitch';

export const TELL_THEM_STUDIO_TAG = '#TellThemStudio';

export const SEO_TAG_SLOT_LABELS = [
  'Niche / Industry',
  'Audio / Style',
  'High-Intent Search',
  'Platform Format',
  'Studio Tag',
] as const;

export interface SeoPackInput {
  title: string;
  scriptOrPrompt: string;
  genreOrPreset?: string;
  workspace: StudioSourceKind;
  platform: SocialPublishPlatform;
  durationLabel?: string;
  hasMergedVideo?: boolean;
  creatorHandle?: string;
}

export interface SeoPackResult {
  title: string;
  caption: string;
  tags: string[];
  platform: SocialPublishPlatform;
  watermarkFree: true;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'your', 'our', 'that', 'this', 'from', 'into', 'about',
  'have', 'just', 'like', 'more', 'make', 'made', 'over', 'under', 'then', 'than',
  'very', 'here', 'there', 'when', 'what', 'where', 'they', 'them', 'their', 'will',
  'been', 'were', 'also', 'only', 'every', 'today', 'ready', 'studio', 'track', 'audio',
  'adam', 'bella', 'host', 'narrator', 'verse', 'chorus', 'bridge', 'outro', 'intro',
  'spot', 'pitch', 'promo', 'clip', 'song', 'demo', 'music', 'video', 'seconds',
]);

/** Normalizes user or AI hashtag text into a clean `#CamelTag` (returns null if invalid/empty). */
export function normalizeHashtag(raw: string): string | null {
  const stripped = raw.replace(/^#+/, '').trim();
  if (!stripped) return null;
  const cleaned = stripped
    .split(/[\s\-_/]+/)
    .filter(Boolean)
    .map((part, idx) => {
      const alnum = part.replace(/[^a-zA-Z0-9]/g, '');
      if (!alnum) return '';
      if (idx === 0 && /^[A-Z]/.test(alnum)) return alnum;
      return alnum.charAt(0).toUpperCase() + alnum.slice(1);
    })
    .join('')
    .slice(0, 34);
  if (cleaned.length < 2) return null;
  return `#${cleaned}`;
}

export function addHashtag(existing: string[], raw: string, maxTags = 8): string[] {
  const normalized = normalizeHashtag(raw);
  if (!normalized) return existing;
  const lower = normalized.toLowerCase();
  if (existing.some((tag) => tag.toLowerCase() === lower)) return existing;
  if (existing.length >= maxTags) return existing;
  return [...existing, normalized];
}

export function removeHashtag(existing: string[], index: number): string[] {
  if (index < 0 || index >= existing.length) return existing;
  return existing.filter((_, i) => i !== index);
}

export function clearAllHashtags(): string[] {
  return [];
}

function detectNicheTag(corpus: string, workspace: StudioSourceKind): string {
  const text = corpus.toLowerCase();
  if (/\b(restaurant|pizza|bakery|cafe|coffee|bistro|menu|chef|diner|taco|sushi|brunch|kitchen|food)\b/.test(text)) {
    return '#LocalRestaurant';
  }
  if (/\b(saas|app|software|startup|founder|investor|workflow|dashboard|ai ops|launch|product|ios|android)\b/.test(text)) {
    return '#SaaSLaunch';
  }
  if (/\b(worship|gospel|church|faith|praise|hymn|grace|sunday service)\b/.test(text)) {
    return '#WorshipMusic';
  }
  if (/\b(fitness|gym|workout|wellness|yoga|pilates|nutrition|trainer)\b/.test(text)) {
    return '#FitnessBrand';
  }
  if (/\b(real estate|realtor|listing|open house|property|mortgage)\b/.test(text)) {
    return '#RealEstateMarketing';
  }
  if (/\b(salon|barber|spa|skincare|beauty|boutique|retail|shop)\b/.test(text)) {
    return '#LocalBusiness';
  }
  if (/\b(rock|guitar|metal|stadium|punk|band)\b/.test(text)) {
    return '#IndieRock';
  }
  if (/\b(hip-hop|hiphop|rap|trap|boom bap|beat)\b/.test(text)) {
    return '#HipHopMusic';
  }
  if (/\b(country|acoustic|folk|nashville|porchlight|americana)\b/.test(text)) {
    return '#CountryMusic';
  }
  if (/\b(pop|disco|synth|electronic|edm|dance)\b/.test(text)) {
    return '#PopMusic';
  }
  if (/\b(jazz|lounge|soul|r&b)\b/.test(text)) {
    return '#SoulAndJazz';
  }
  return workspace === 'pitch' ? '#SmallBusiness' : '#IndependentMusic';
}

function detectAudioStyleTag(corpus: string, genreOrPreset: string, workspace: StudioSourceKind): string {
  const text = `${genreOrPreset} ${corpus}`.toLowerCase();
  if (/\b(2-host|two-host|podcast|breakdown|dialogue)\b/.test(text)) {
    return '#PodcastBreakdown';
  }
  if (/\b(app store|app demo|screen recording|saas|software|product audio description)\b/.test(text)) {
    return '#AppDemo';
  }
  if (/\b(restaurant|bakery|cafe|local business|founder|investor|story|brand|walkthrough)\b/.test(text)) {
    return '#BrandStory';
  }
  if (/\b(jingle|commercial|promo|ad|spot)\b/.test(text)) {
    return '#SungJingle';
  }
  if (workspace === 'pitch') {
    return '#VoiceoverPitch';
  }
  return '#OriginalSound';
}

function buildLongTailTag(title: string, scriptOrPrompt: string, usedLower: Set<string>, workspace: StudioSourceKind): string {
  const cleanSource = `${title} ${scriptOrPrompt}`
    .replace(/^[A-Za-z][A-Za-z0-9 _-]{0,20}:\s*/gm, '')
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ');

  const words = cleanSource
    .split(/[^a-zA-Z0-9]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !STOP_WORDS.has(w.toLowerCase()));

  const picked: string[] = [];
  for (const word of words) {
    const lower = word.toLowerCase();
    if (!picked.some((p) => p.toLowerCase() === lower)) {
      picked.push(word);
    }
    if (picked.length === 2) break;
  }

  if (picked.length >= 2) {
    const suffix = workspace === 'pitch' ? 'Promo' : 'Sound';
    const candidate = normalizeHashtag(`${picked[0]} ${picked[1]} ${suffix}`);
    if (candidate && candidate.length <= 28 && !usedLower.has(candidate.toLowerCase())) {
      return candidate;
    }
    const twoWord = normalizeHashtag(`${picked[0]} ${picked[1]}`);
    if (twoWord && !usedLower.has(twoWord.toLowerCase())) {
      return twoWord;
    }
  } else if (picked.length === 1) {
    const candidate = normalizeHashtag(`${picked[0]} ${workspace === 'pitch' ? 'VideoPitch' : 'OriginalTrack'}`);
    if (candidate && !usedLower.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  return workspace === 'pitch' ? '#ShortFormVideoPitch' : '#CustomSocialAudio';
}

export function platformFormatTag(platform: SocialPublishPlatform, workspace: StudioSourceKind): string {
  switch (platform) {
    case 'youtube':
      return '#Shorts';
    case 'tiktok':
      return workspace === 'pitch' ? '#TikTokMarketing' : '#TikTokSound';
    case 'instagram':
      return '#InstagramReels';
    case 'embed':
      return '#WebsiteAudio';
  }
}

/** Ensures an array of tags obeys the 5-tag structure with `#TellThemStudio` at slot #5 (index 4). */
export function finalizeFiveTagPack(
  candidateTags: string[],
  fallbackFour: [string, string, string, string]
): [string, string, string, string, string] {
  const unique: string[] = [];
  const seen = new Set<string>([TELL_THEM_STUDIO_TAG.toLowerCase()]);

  for (const raw of [...candidateTags, ...fallbackFour]) {
    const norm = normalizeHashtag(raw);
    if (!norm) continue;
    const lower = norm.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    unique.push(norm);
    if (unique.length === 4) break;
  }

  while (unique.length < 4) {
    const backup = `#StudioAudio${unique.length + 1}`;
    if (!seen.has(backup.toLowerCase())) {
      seen.add(backup.toLowerCase());
      unique.push(backup);
    }
  }

  return [unique[0], unique[1], unique[2], unique[3], TELL_THEM_STUDIO_TAG];
}

function cleanHookSentence(scriptOrPrompt: string, title: string): string {
  const cleaned = scriptOrPrompt
    .replace(/^[A-Za-z][A-Za-z0-9 _-]{0,20}:\s*/gm, '')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return 'Crisp, studio-finished audio ready to share or embed anywhere.';
  }

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16);

  const lead = sentences[0] || cleaned;
  return lead.length > 155 ? `${lead.slice(0, 152).trimEnd()}…` : lead;
}

/** Generates a tailored platform-ready caption and 5-tag SEO pack (`#TellThemStudio` at slot #5). */
export function generateSeoCaptionPack(input: SeoPackInput): SeoPackResult {
  const safeTitle = input.title.trim() || (input.workspace === 'pitch' ? 'Studio Video Pitch' : 'Original Studio Track');
  const duration = input.durationLabel ? `${input.durationLabel} ` : '';
  const corpus = `${safeTitle} ${input.genreOrPreset ?? ''} ${input.scriptOrPrompt}`;

  const tag1 = detectNicheTag(corpus, input.workspace);
  const tag2 = detectAudioStyleTag(corpus, input.genreOrPreset ?? '', input.workspace);
  const used = new Set<string>([tag1.toLowerCase(), tag2.toLowerCase(), TELL_THEM_STUDIO_TAG.toLowerCase()]);
  const tag3 = buildLongTailTag(safeTitle, input.scriptOrPrompt, used, input.workspace);
  const tag4 = platformFormatTag(input.platform, input.workspace);
  const tags = finalizeFiveTagPack([tag1, tag2, tag3, tag4], [tag1, tag2, tag3, tag4]);

  const hook = cleanHookSentence(input.scriptOrPrompt, safeTitle);
  const formatLine = input.hasMergedVideo
    ? `${duration}video cut with studio-finished audio`
    : input.workspace === 'pitch'
      ? `${duration}studio voiceover pitch`
      : `${duration}original track & social sound`;

  let caption: string;
  if (input.platform === 'youtube') {
    caption = `${safeTitle} — ${hook}\n\n${formatLine}. Watch, listen, or embed directly on your site.`;
  } else if (input.platform === 'tiktok') {
    caption = `${hook}\n\nTap the sound to use "${safeTitle}" (${formatLine}).`;
  } else if (input.platform === 'instagram') {
    caption = `${safeTitle}: ${hook}\n\nSave this ${formatLine} for your next reel or story.`;
  } else {
    caption = `${safeTitle} — ${hook}`;
  }

  return {
    title: safeTitle.slice(0, 95),
    caption,
    tags: [...tags],
    platform: input.platform,
    watermarkFree: true,
  };
}

/** Formats editable caption + active hashtags for 1-click clipboard copy (clean when tags are cleared). */
export function formatCaptionAndTags(caption: string, tags: string[]): string {
  const trimmedCaption = caption.trim();
  const cleanTags = tags.map((t) => normalizeHashtag(t)).filter((t): t is string => Boolean(t));
  if (cleanTags.length === 0) return trimmedCaption;
  if (!trimmedCaption) return cleanTags.join(' ');
  return `${trimmedCaption}\n\n${cleanTags.join(' ')}`;
}
