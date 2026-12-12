import { StudioPlayer } from './StudioPlayer';
import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  ChevronDown,
  Download,
  Guitar,
  Headphones,
  Mic,
  Music2,
  Plus,
  Radio,
  Share2,
  Shuffle,
  Sliders,
  Sparkles,
  Users,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  BandArchetype,
  Duration,
  LyricsOption,
  PitchToneId,
  SongResult,
  SpotDuration,
  StudioAudioMode,
  VocalArrangement,
} from '../../types';
import {
  BAND_ARCHETYPES,
  VOCAL_ARRANGEMENTS,
  createUniqueSongArtworkSvg,
  describeSongPictureTheme,
} from '../../constants';
import { describeGenerationFallback } from '../utils/generationFallback';
import { LyricOwnershipNotice } from './LyricOwnershipNotice';
import { durationCreditCost } from '../config/plans';
import {
  PITCH_TONES,
  SPOT_DURATIONS,
  STUDIO_AUDIO_MODES,
  countSpokenWords,
  estimateSpeechSeconds,
  formatSpotClock,
  formatSpotDurationLabel,
  normalizeSpotDurationSeconds,
  targetWordRangeForDuration,
} from '../utils/pitchWriter';

type ImageReference = { data: string; mimeType: string; previewUrl: string };

type Props = {
  audioMode: StudioAudioMode;
  onAudioMode: (mode: StudioAudioMode) => void;
  genre: BandArchetype;
  onGenre: (genre: BandArchetype) => void;
  vocals: VocalArrangement;
  onVocals: (value: VocalArrangement) => void;
  brief: string;
  onBrief: (value: string) => void;
  duration: Duration;
  onDuration: (value: SpotDuration) => void;
  lyricsMode: LyricsOption;
  onLyricsMode: (value: LyricsOption) => void;
  lyrics: string;
  onLyrics: (value: string) => void;
  customGenre: string;
  onCustomGenre: (value: string) => void;
  images: ImageReference[];
  onImages: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveImage: (index: number) => void;
  generate: () => void;
  disabled: boolean;
  generating: boolean;
  confirmed: boolean;
  onConfirmed: (value: boolean) => void;
  featured?: SongResult;
  helper: React.ReactNode;
  helperOpen: boolean;
  onHelperOpen: (value: boolean) => void;
  onDownloadFeatured?: (result: SongResult) => void;
  onPublishFeatured?: (result: SongResult) => void;
  isFeaturedPublished?: boolean;
  /** Opens the 3-option lyric studio (mix and match). */
  onOpenSplicer?: () => void;
  splicerOpen?: boolean;
  // Mode 1 & Mode 2 Script-to-Pitch + Auto-Ducked Bed controls
  adBrandName: string;
  onAdBrandName: (value: string) => void;
  pitchBullets: string;
  onPitchBullets: (value: string) => void;
  pitchTone: PitchToneId;
  onPitchTone: (tone: PitchToneId) => void;
  pitchScript: string;
  onPitchScript: (script: string) => void;
  adCta: string;
  onAdCta: (value: string) => void;
  adVoice: string;
  onAdVoice: (value: string) => void;
  adBedGenre: BandArchetype;
  onAdBedGenre: (genre: BandArchetype) => void;
  isDraftingPitch: boolean;
  pitchNotice: string | null;
  onAssembleLocalPitch: (mode: 'voiceover-only' | 'voiceover-jingle-bed') => void;
  onAiWritePitch: (mode: 'voiceover-only' | 'voiceover-jingle-bed') => void;
  isGeneratingCommercial: boolean;
  onGenerateCommercial: (mode: 'voiceover-only' | 'voiceover-jingle-bed') => void;
  adStandardsPledge: boolean;
  onAdStandardsPledge: (val: boolean) => void;
};

const genres: { value: BandArchetype; label: string; icon: typeof Guitar }[] = [
  { value: 'Rock Band', label: 'Rock', icon: Guitar },
  { value: 'Pop Band', label: 'Pop', icon: Music2 },
  { value: 'Country Band', label: 'Country', icon: Guitar },
  { value: 'Hip-Hop', label: 'Hip-Hop', icon: AudioLines },
  { value: 'Electronic', label: 'Electronic', icon: Radio },
  { value: 'Jazz', label: 'Jazz', icon: Music2 },
];

const bedGenres: { value: BandArchetype; label: string }[] = [
  { value: 'Pop Band', label: 'Bright Pop' },
  { value: 'Indie', label: 'Warm Acoustic Indie' },
  { value: 'Rock Band', label: 'Driving Rock' },
  { value: 'Jazz', label: 'Cafe Jazz' },
  { value: 'Electronic', label: 'Modern Tech Synth' },
  { value: 'Hip-Hop', label: 'Crisp Groove Beat' },
  { value: 'Country Band', label: 'Porchlight Country' },
  { value: 'Disco Band', label: 'Upbeat Disco' },
  { value: 'Serenity', label: 'Calm Ambient' },
];

const rockChoices: { value: BandArchetype; label: string }[] = [
  { value: 'Rock Band', label: 'Classic / Stadium Rock' },
  { value: 'Hair Metal Band', label: 'Hair Metal Band' },
];

const vocalStyles: { label: string; value: VocalArrangement; icon: typeof Guitar }[] = [
  { label: 'Solo', value: 'Lead Female + Band Backing', icon: Mic },
  { label: 'Duet', value: 'Multi-Singer Trade-Off (Male & Female)', icon: Users },
  { label: 'Harmonies', value: '3-Part Band Harmonies', icon: Users },
  { label: 'Instrumental', value: 'Singer-Free (Record Your Own Voice)', icon: Guitar },
];

const MODE_ICONS: Record<StudioAudioMode, typeof Mic> = {
  'voiceover-only': Mic,
  'voiceover-jingle-bed': Sliders,
  'custom-song': Music2,
};

export function MusicStudio(p: Props) {
  const [more, setMore] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const details = useRef<HTMLDetailsElement>(null);

  const durationSeconds = normalizeSpotDurationSeconds(p.duration);
  const spotLabel = formatSpotDurationLabel(durationSeconds);
  const activeModeCreditCost = durationCreditCost(durationSeconds, p.audioMode);

  const instrumental =
    p.vocals === 'Singer-Free (Record Your Own Voice)' || p.lyricsMode === 'Instrumental';
  const selectedVocal = instrumental
    ? 'Instrumental'
    : p.vocals.includes('3-Part') || p.vocals.includes('Harmony') || p.vocals.includes('Dual')
      ? 'Harmonies'
      : p.vocals.includes('Trade-Off')
        ? 'Duet'
        : 'Solo';
  const isRock = p.genre === 'Rock Band' || p.genre === 'Hair Metal Band';
  const isDemo = p.featured?.id.startsWith('seed-');
  const featuredGenre = p.featured
    ? p.featured.bandType === 'Custom Genre' && p.featured.customGenreName
      ? p.featured.customGenreName
      : p.featured.bandType
    : '';
  const featuredPictureUrl =
    p.featured && !isDemo
      ? p.featured.coverImageUrl ||
        createUniqueSongArtworkSvg({
          title: p.featured.title,
          genre: featuredGenre,
          prompt: p.featured.originalPrompt || p.featured.fullPrompt || '',
          lyrics: p.featured.lyrics,
          creatorHandle: p.featured.creatorHandle,
          seed: p.featured.id,
          motif: p.featured.itemType === 'commercial' ? 'commercial' : 'band',
        })
      : '/images/electric-afterglow.webp';
  const featuredPictureTheme =
    p.featured && !isDemo
      ? describeSongPictureTheme({
          title: p.featured.title,
          genre: featuredGenre,
          prompt: p.featured.originalPrompt || p.featured.fullPrompt || '',
          lyrics: p.featured.lyrics,
          creatorHandle: p.featured.creatorHandle,
          seed: p.featured.id,
          motif: p.featured.itemType === 'commercial' ? 'commercial' : 'band',
        }).trim()
      : '';

  const isPitchMode = p.audioMode === 'voiceover-only' || p.audioMode === 'voiceover-jingle-bed';
  const pitchWordBudget = targetWordRangeForDuration(
    durationSeconds,
    p.audioMode === 'voiceover-jingle-bed' ? 'voiceover-jingle-bed' : 'voiceover-only',
    p.pitchTone
  );
  const spokenWordCount = countSpokenWords(p.pitchScript);
  const estimatedSpeechSec = estimateSpeechSeconds(p.pitchScript, p.pitchTone);

  return (
    <div className="music-workbench">
      <section className="music-compose" aria-labelledby="music-title">
        <div className="studio-eyebrow">SOCIAL MUSIC &amp; JINGLE STUDIO</div>
        <h1 id="music-title">Social Music &amp; Jingle Studio</h1>
        <p className="studio-intro">
          30s–90s original songs (rock, hip-hop, pop, country, acoustic), custom sung jingles, lyric splicing, and social audio beds.
        </p>

        {/* 3 Commercial Audio Modes */}
        <fieldset className="music-section" data-testid="studio-mode-selector">
          <legend>Audio Mode</legend>
          <div className="studio-mode-grid" role="group" aria-label="Commercial audio mode">
            {STUDIO_AUDIO_MODES.map((mode) => {
              const Icon = MODE_ICONS[mode.id];
              const active = p.audioMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  data-testid={`studio-mode-${mode.id}`}
                  aria-pressed={active}
                  onClick={() => p.onAudioMode(mode.id)}
                  className="studio-mode-card"
                >
                  <div className="studio-mode-card-head">
                    <span className="studio-mode-num">{mode.number}</span>
                    <Icon size={16} aria-hidden="true" />
                  </div>
                  <strong>{mode.title}</strong>
                  <span className="studio-mode-sub">{mode.subtitle}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* High-Visibility 30s / 45s / 60s / 90s Duration Lock */}
        <fieldset className="music-section length-section" data-testid="duration-lock-selector">
          <div className="studio-label-row">
            <legend>Locked Duration (30s–90s)</legend>
            <span className="studio-duration-note">
              1 generation per audio render · Active: {spotLabel} ({activeModeCreditCost}{' '}
              {activeModeCreditCost === 1 ? 'generation' : 'generations'})
            </span>
          </div>
          <div className="studio-lengths" role="group" aria-label="Locked spot duration">
            {SPOT_DURATIONS.map((sec) => {
              const label = formatSpotDurationLabel(sec);
              const clock = formatSpotClock(sec);
              const cost = durationCreditCost(sec, p.audioMode);
              const active = durationSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  data-testid={`duration-lock-${label}`}
                  aria-label={`${label} (${clock}) · ${cost} ${cost === 1 ? 'generation' : 'generations'}`}
                  aria-pressed={active}
                  onClick={() => p.onDuration(label)}
                >
                  <span className="studio-length-time">{label}</span>
                  <small>
                    {clock} · {cost} gen
                  </small>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* MODE 1 & MODE 2: Script-to-Pitch Writer & Optional Auto-Ducked Jingle Bed */}
        {isPitchMode ? (
          <div className="pitch-writer-panel" data-testid="script-to-pitch-writer">
            <div className="pitch-mode-banner">
              {p.audioMode === 'voiceover-only' ? (
                <span>
                  <strong>Mode 1 · Pure Speech</strong> — Crisp faceless voiceover with zero background music.
                </span>
              ) : (
                <span>
                  <strong>Mode 2 · Voiceover + Auto-Ducked Jingle Bed</strong> — Bed ducks beneath narration and swells on the intro &amp; final 3s CTA.
                </span>
              )}
            </div>

            <div className="pitch-grid-two">
              <label className="pitch-field">
                <span>Product, App, or Restaurant Name</span>
                <input
                  type="text"
                  value={p.adBrandName}
                  onChange={(e) => p.onAdBrandName(e.target.value)}
                  placeholder="e.g. Harbor Roast Coffee, SplitFast App"
                />
              </label>
              <label className="pitch-field">
                <span>Narrator Voice</span>
                <select value={p.adVoice} onChange={(e) => p.onAdVoice(e.target.value)}>
                  <option value="Kore">Kore (Crisp Modern Pitch)</option>
                  <option value="Fenrir">Fenrir (Warm Radio Host)</option>
                  <option value="Puck">Puck (Upbeat Direct Response)</option>
                  <option value="Zephyr">Zephyr (Calm Walkthrough)</option>
                </select>
              </label>
            </div>

            <fieldset className="music-section">
              <legend>Pitch Tone</legend>
              <div className="pitch-tone-grid" role="group" aria-label="Pitch tone">
                {PITCH_TONES.map((tone) => {
                  const active = p.pitchTone === tone.id;
                  return (
                    <button
                      key={tone.id}
                      type="button"
                      data-testid={`pitch-tone-${tone.id}`}
                      aria-pressed={active}
                      onClick={() => {
                        p.onPitchTone(tone.id);
                        p.onAdVoice(tone.defaultVoice);
                      }}
                      className="pitch-tone-btn"
                    >
                      <strong>{tone.label}</strong>
                      <small>{tone.description}</small>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <label className="pitch-field">
              <span>Key Bullet Points (product, app, or restaurant highlights)</span>
              <textarea
                aria-label="Pitch bullet points"
                value={p.pitchBullets}
                onChange={(e) => p.onPitchBullets(e.target.value)}
                rows={4}
                placeholder={'- What problem it solves or what makes the food unforgettable\n- Standout proof point or detail\n- Special offer or reason to act today'}
              />
            </label>

            <label className="pitch-field">
              <span>Call to Action (final 3 seconds)</span>
              <input
                type="text"
                value={p.adCta}
                onChange={(e) => p.onAdCta(e.target.value)}
                placeholder="Download free today or reserve your table tonight!"
              />
            </label>

            <div className="pitch-writer-actions">
              <button
                type="button"
                className="studio-btn-secondary"
                onClick={() => p.onAssembleLocalPitch(p.audioMode as 'voiceover-only' | 'voiceover-jingle-bed')}
              >
                <Wand2 size={15} />
                <span>Assemble Timed Pitch (Free)</span>
              </button>
              <button
                type="button"
                className="studio-btn-publish"
                disabled={p.isDraftingPitch}
                onClick={() => p.onAiWritePitch(p.audioMode as 'voiceover-only' | 'voiceover-jingle-bed')}
              >
                <Sparkles size={15} />
                <span>{p.isDraftingPitch ? 'Writing timed pitch…' : 'AI Write Pitch · Free (0 gens)'}</span>
              </button>
            </div>

            {p.pitchNotice && (
              <p role="status" className="splicer-notice">
                {p.pitchNotice}
              </p>
            )}

            <label className="pitch-field">
              <div className="studio-label-row">
                <span>Timed Spoken Script ({spotLabel} target)</span>
                <span className="studio-duration-note">
                  {spokenWordCount > 0
                    ? `${spokenWordCount} words · ~${estimatedSpeechSec}s read (target ${pitchWordBudget.minWords}–${pitchWordBudget.maxWords} words)`
                    : `Target ${pitchWordBudget.minWords}–${pitchWordBudget.maxWords} spoken words`}
                </span>
              </div>
              <textarea
                aria-label="Timed spoken pitch script"
                value={p.pitchScript}
                onChange={(e) => p.onPitchScript(e.target.value)}
                rows={5}
                placeholder={`Click "Assemble Timed Pitch (Free)" or write your own ${spotLabel} spoken script here. Leave blank to auto-write on generation.`}
              />
            </label>

            {p.audioMode === 'voiceover-jingle-bed' && (
              <div className="ducking-bed-panel" data-testid="auto-ducking-panel">
                <div className="studio-label-row">
                  <label htmlFor="studio-bed-genre">Auto-Ducked Jingle Bed Style</label>
                  <span className="studio-duration-note">
                    <Volume2 size={13} className="inline mr-1" aria-hidden="true" />
                    Matched to {spotLabel}
                  </span>
                </div>
                <div className="studio-chips bed-genre-chips">
                  {bedGenres.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={p.adBedGenre === item.value}
                      onClick={() => p.onAdBedGenre(item.value)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="ducking-envelope" aria-label="Auto-ducking volume curve">
                  <div className="ducking-stage ducking-intro">
                    <strong>Intro Swell</strong>
                    <span>0–2s · 78% bed</span>
                  </div>
                  <div className="ducking-stage ducking-speech">
                    <strong>Voiceover Ducking</strong>
                    <span>2s–{durationSeconds - 3}s · 16% bed (-16 dB)</span>
                  </div>
                  <div className="ducking-stage ducking-cta">
                    <strong>Final 3s CTA Swell</strong>
                    <span>
                      {durationSeconds - 3}s–{durationSeconds}s · 85% bed
                    </span>
                  </div>
                </div>
              </div>
            )}

            <label className="studio-check pitch-pledge">
              <input
                type="checkbox"
                checked={p.adStandardsPledge}
                onChange={(e) => p.onAdStandardsPledge(e.target.checked)}
              />
              <span>
                PG Family-Safe &amp; Authentic Ad Craft — no fake celebrity impersonation or deceptive claims.
              </span>
            </label>

            <button
              type="button"
              className="studio-generate"
              disabled={p.isGeneratingCommercial || !p.adStandardsPledge}
              onClick={() => p.onGenerateCommercial(p.audioMode as 'voiceover-only' | 'voiceover-jingle-bed')}
            >
              <Sparkles size={22} />
              <span>
                {p.isGeneratingCommercial
                  ? p.audioMode === 'voiceover-only'
                    ? `Recording ${spotLabel} Pure-Speech Pitch…`
                    : `Mixing ${spotLabel} Auto-Ducked Spot…`
                  : p.audioMode === 'voiceover-only'
                    ? `Generate ${spotLabel} Voiceover Pitch · ${activeModeCreditCost} ${activeModeCreditCost === 1 ? 'generation' : 'generations'}`
                    : `Generate ${spotLabel} Auto-Ducked Spot · ${activeModeCreditCost} ${activeModeCreditCost === 1 ? 'generation' : 'generations'}`}
              </span>
              <ArrowRight size={22} />
            </button>
          </div>
        ) : (
          /* MODE 3: Custom Song / Sung Jingle (30s–90s) — Preserves LyricSplicer & LyricOwnershipNotice */
          <>
            <div className="music-section music-brief">
              <div className="studio-label-row">
                <label htmlFor="creative-brief">1. Describe your sound</label>
                <button className="studio-text-button" onClick={() => p.onHelperOpen(!p.helperOpen)}>
                  <Sparkles size={14} />
                  {p.helperOpen ? 'Free text' : 'Guided builder'}
                </button>
              </div>
              {p.helperOpen ? (
                <div className="studio-guided">{p.helper}</div>
              ) : (
                <textarea
                  id="creative-brief"
                  aria-label="Creative brief"
                  value={p.brief}
                  onChange={(e) => p.onBrief(e.target.value)}
                  placeholder="A sound, a feeling, a catchy jingle hook—what do you want to create?"
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !p.disabled) p.generate();
                  }}
                />
              )}
            </div>

            <fieldset className="music-section">
              <legend>2. Choose a genre</legend>
              <div className="studio-chips genre-chips">
                {genres.map(({ value, label, icon: Icon }) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={value === 'Rock Band' ? isRock : p.genre === value}
                    onClick={() => p.onGenre(value)}
                  >
                    <Icon size={21} />
                    {label}
                  </button>
                ))}
                <button type="button" aria-expanded={more} onClick={() => setMore(!more)}>
                  <Plus size={18} />
                  More
                </button>
              </div>
              {isRock && (
                <div className="studio-rock-choices" role="group" aria-label="Rock band choices">
                  <span className="studio-rock-label">Rock band choices:</span>
                  {rockChoices.map(({ value, label }) => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={p.genre === value}
                      onClick={() => p.onGenre(value)}
                    >
                      <Guitar size={16} />
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {(more || (!isRock && !genres.some((g) => g.value === p.genre))) && (
                <div className="studio-more-genres">
                  <label htmlFor="all-genres">All genres &amp; blends</label>
                  <select
                    id="all-genres"
                    value={p.genre}
                    onChange={(e) => p.onGenre(e.target.value as BandArchetype)}
                  >
                    {BAND_ARCHETYPES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {p.genre === 'Custom Genre' && (
                <label className="studio-custom">
                  Describe your genre blend
                  <input
                    value={p.customGenre}
                    onChange={(e) => p.onCustomGenre(e.target.value)}
                    placeholder="Surf-rock guitars, jazz brass, and a disco groove"
                  />
                </label>
              )}
            </fieldset>

            <div className="studio-vocal-lyrics-row">
              <fieldset className="music-section">
                <legend>3. Choose a vocal style</legend>
                <div className="studio-chips vocal-chips">
                  {vocalStyles.map(({ label, value, icon: Icon }) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={selectedVocal === label}
                      onClick={() => {
                        p.onVocals(value);
                        p.onLyricsMode(
                          label === 'Instrumental'
                            ? 'Instrumental'
                            : p.lyricsMode === 'Instrumental'
                              ? 'Auto'
                              : p.lyricsMode
                        );
                      }}
                    >
                      <Icon size={21} />
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <fieldset className="music-section lyrics-section">
                <legend>4. Lyrics</legend>
                <div className="studio-chips lyrics-chips">
                  <button
                    type="button"
                    aria-pressed={p.lyricsMode === 'Auto'}
                    onClick={() => {
                      p.onLyricsMode('Auto');
                      if (instrumental) p.onVocals('Lead Female + Band Backing');
                    }}
                  >
                    <Sparkles size={18} />
                    AI creates lyrics
                  </button>
                  <button
                    type="button"
                    aria-pressed={p.lyricsMode === 'Custom'}
                    onClick={() => {
                      p.onLyricsMode('Custom');
                      if (instrumental) p.onVocals('Lead Female + Band Backing');
                    }}
                  >
                    <Mic size={18} />
                    Enter your own lyrics
                  </button>
                  {p.onOpenSplicer && (
                    <button
                      type="button"
                      aria-pressed={Boolean(p.splicerOpen)}
                      onClick={() => {
                        p.onLyricsMode('Custom');
                        if (instrumental) p.onVocals('Lead Female + Band Backing');
                        p.onOpenSplicer?.();
                      }}
                    >
                      <Shuffle size={18} />
                      Mix &amp; match 3 options
                    </button>
                  )}
                </div>
              </fieldset>
            </div>

            {p.lyricsMode === 'Custom' && (
              <div className="music-section studio-lyrics-editor">
                <label htmlFor="custom-lyrics-box">Your lyrics</label>
                <textarea
                  id="custom-lyrics-box"
                  aria-label="Custom lyrics"
                  value={p.lyrics}
                  onChange={(e) => p.onLyrics(e.target.value)}
                  placeholder={'[Hook]\nWrite or paste your own lyrics for this 30s–90s jingle or song…'}
                />
                <LyricOwnershipNotice />
              </div>
            )}

            <details className="studio-fine-tune" ref={details} open={p.lyricsMode === 'Custom' || undefined}>
              <summary>
                Fine-tune your sound <span>(optional)</span>
                <ChevronDown size={18} />
              </summary>
              <div className="studio-advanced">
                <label>
                  Vocal arrangement
                  <select
                    value={p.vocals}
                    onChange={(e) => {
                      const value = e.target.value as VocalArrangement;
                      p.onVocals(value);
                      if (value === 'Singer-Free (Record Your Own Voice)') p.onLyricsMode('Instrumental');
                      else if (p.lyricsMode === 'Instrumental') p.onLyricsMode('Auto');
                    }}
                  >
                    {VOCAL_ARRANGEMENTS.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Lyrics mode
                  <select
                    value={p.lyricsMode}
                    onChange={(e) => {
                      const mode = e.target.value as LyricsOption;
                      p.onLyricsMode(mode);
                      if (mode !== 'Instrumental' && instrumental) p.onVocals('Lead Female + Band Backing');
                    }}
                  >
                    {['Auto', 'Custom', 'Instrumental'].map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  ref={upload}
                  type="file"
                  accept="image/*"
                  multiple
                  aria-label="Attach visual references"
                  onChange={p.onImages}
                />
                <p>
                  Optional images can guide the mood. They are sent to the AI provider during generation and are not
                  restored after refresh.
                </p>
                <div className="studio-image-refs">
                  {p.images.map((img, i) => (
                    <div key={i}>
                      <img src={img.previewUrl} alt={`Visual reference ${i + 1}`} />
                      <button aria-label={`Remove visual reference ${i + 1}`} onClick={() => p.onRemoveImage(i)}>
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
                <label className="studio-check">
                  <input
                    type="checkbox"
                    checked={p.confirmed}
                    onChange={(e) => p.onConfirmed(e.target.checked)}
                  />
                  I’m creating original work and have permission to use my references.
                </label>
                <p>Locked durations (30s / 45s / 60s / 90s) use 1 generation per audio render; script polishing, video muxing &amp; SEO captions are 0 gens.</p>
              </div>
            </details>

            <button className="studio-generate" disabled={p.disabled || p.generating} onClick={p.generate}>
              <Sparkles size={24} />
              <span>
                {p.generating
                  ? `Creating your ${spotLabel} track…`
                  : `Create ${spotLabel} music · ${activeModeCreditCost} ${activeModeCreditCost === 1 ? 'generation' : 'generations'}`}
              </span>
              <ArrowRight size={24} />
            </button>
            {!p.confirmed && (
              <p role="status" className="studio-help">
                Confirm your reference permissions in Fine-tune your sound to continue.
              </p>
            )}
          </>
        )}
      </section>

      <aside className="studio-featured" aria-label="Featured studio track">
        <div className="studio-eyebrow">
          {p.featured && !isDemo
            ? p.featured.fallback?.audio
              ? 'PLACEHOLDER SKETCH'
              : p.featured.itemType === 'commercial'
                ? 'YOUR LATEST COMMERCIAL SPOT'
                : 'YOUR LATEST SONG POST'
            : 'STUDIO INSPIRATION'}
        </div>
        <img
          className="studio-cover"
          data-testid="featured-song-picture"
          src={featuredPictureUrl}
          alt={
            isDemo || !p.featured
              ? 'Electric guitar under violet and magenta stage lights'
              : `Cover art coinciding with ${p.featured.title || 'your creation'}: ${featuredPictureTheme}`
          }
        />
        <h2>{p.featured?.title || 'Your next sound starts here.'}</h2>
        <p className="studio-track-meta">
          {p.featured
            ? `${featuredGenre}${
                isDemo
                  ? ' · Synthesized instrumental preview'
                  : p.featured.commercialMeta?.audioMode === 'voiceover-only'
                    ? ` · ${p.featured.commercialMeta.spotLength} Pure Speech`
                    : p.featured.commercialMeta?.audioMode === 'voiceover-jingle-bed'
                      ? ` · ${p.featured.commercialMeta.spotLength} Auto-Ducked Bed`
                      : featuredPictureTheme
                        ? ` · Picture: ${featuredPictureTheme}`
                        : ''
              }`
            : 'Voiceover pitches, auto-ducked jingle beds, or sung jingles.'}
        </p>
        {p.featured?.fallback?.audio && (
          <p role="status" data-testid="featured-fallback-notice" className="studio-help studio-placeholder-note">
            {describeGenerationFallback(p.featured.itemType === 'commercial' ? 'commercial' : 'song', p.featured.fallback)}
          </p>
        )}
        {p.featured?.audioUrl && (
          <StudioPlayer
            src={p.featured.audioUrl}
            title={p.featured.title || 'Studio track'}
            shareTrack={{
              id: p.featured.id,
              creatorHandle: p.featured.creatorHandle,
              genre: featuredGenre,
              kind: p.featured.itemType === 'commercial' ? 'commercial' : 'music',
            }}
          />
        )}
        {p.featured && !isDemo && p.featured.audioUrl && (
          <div className="studio-featured-actions">
            {p.onDownloadFeatured && (
              <button
                type="button"
                onClick={() => p.onDownloadFeatured!(p.featured!)}
                className="studio-btn-secondary"
              >
                <Download size={15} />
                <span>Download WAV</span>
              </button>
            )}
            {p.onPublishFeatured && p.featured.itemType !== 'commercial' && (
              <button
                type="button"
                onClick={() => p.onPublishFeatured!(p.featured!)}
                disabled={p.isFeaturedPublished}
                className="studio-btn-publish"
              >
                <Share2 size={15} />
                <span>{p.isFeaturedPublished ? 'Published to Community ✓' : 'Publish to Community'}</span>
              </button>
            )}
          </div>
        )}
        <div className="studio-featured-note">
          <Headphones size={17} />
          <span>
            {isDemo
              ? 'An original studio sketch. Explore the sound, then make it yours.'
              : 'Listen closely. Refine your direction. Keep creating.'}
          </span>
        </div>
      </aside>
    </div>
  );
}
