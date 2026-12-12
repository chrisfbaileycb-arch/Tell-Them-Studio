import React, { useEffect, useMemo, useState } from 'react';
import {
  AudioLines,
  Loader2,
  Mic,
  Monitor,
  Music2,
  Play,
  Sliders,
  Smartphone,
  Sparkles,
  Square,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { BandArchetype, SongResult, SpotDuration } from '../../../types';
import { durationCreditCost } from '../../config/plans';
import {
  ELEVENLABS_VOICE_PROFILES,
  PITCH_STUDIO_PRESETS,
  composeLocalPitchPromoScript,
  estimatePitchPromoSeconds,
  getPitchStudioPreset,
  pitchPromoWordBudget,
  type ElevenLabsVoiceKey,
  type PitchStudioPresetId,
  type VideoAudioBlendMode,
} from '../../utils/pitchStudio';
import {
  SPOT_DURATIONS,
  countSpokenWords,
  formatSpotClock,
  formatSpotDurationLabel,
  normalizeSpotDurationSeconds,
} from '../../utils/pitchWriter';
import { StudioPlayer } from '../StudioPlayer';
import { VideoAudioMuxer, type MuxableAudioTrack } from '../VideoAudioMuxer';

const BED_GENRES: { value: BandArchetype; label: string }[] = [
  { value: 'Pop Band', label: 'Upbeat Pop' },
  { value: 'Indie', label: 'Warm Indie' },
  { value: 'Electronic', label: 'Modern Tech' },
  { value: 'Jazz', label: 'Lounge Jazz' },
  { value: 'Serenity', label: 'Calm Ambient' },
  { value: 'Country Band', label: 'Acoustic Folk' },
];

export interface RenderedPitchTrack {
  id: string;
  title: string;
  audioUrl: string;
  mimeType: string;
  script: string;
  preset: PitchStudioPresetId;
  durationLabel: SpotDuration;
  voiceLabel: string;
  provider: 'elevenlabs' | 'demo-fallback';
  useBrowserSpeechPreview?: boolean;
  blendMusicBed: boolean;
  bedGenre?: string;
  coverImageUrl: string;
  fallbackNotice?: string | null;
}

interface PitchStudioWorkspaceProps {
  creatorHandle: string;
  duration: SpotDuration;
  onDurationChange: (next: SpotDuration) => void;
  preset: PitchStudioPresetId;
  onPresetChange: (next: PitchStudioPresetId) => void;
  projectTitle: string;
  onProjectTitleChange: (val: string) => void;
  roughNotes: string;
  onRoughNotesChange: (val: string) => void;
  callToAction: string;
  onCallToActionChange: (val: string) => void;
  script: string;
  onScriptChange: (val: string) => void;
  hostAName: string;
  onHostANameChange: (val: string) => void;
  hostBName: string;
  onHostBNameChange: (val: string) => void;
  voiceKey: ElevenLabsVoiceKey;
  onVoiceKeyChange: (val: ElevenLabsVoiceKey) => void;
  secondVoiceKey: ElevenLabsVoiceKey;
  onSecondVoiceKeyChange: (val: ElevenLabsVoiceKey) => void;
  blendMusicBed: boolean;
  onBlendMusicBedChange: (val: boolean) => void;
  bedGenre: BandArchetype;
  onBedGenreChange: (val: BandArchetype) => void;
  isPolishingScript: boolean;
  isRenderingPitch: boolean;
  statusNotice: string | null;
  renderedPitch: RenderedPitchTrack | null;
  latestStudioResult?: SongResult;
  onAiPolishScript: () => void;
  onRenderPitch: () => void;
  // Shared Video + Audio Muxer state
  videoFile: File | null;
  onVideoFileChange: (file: File | null) => void;
  videoDurationSec: number | null;
  onVideoDurationChange: (sec: number | null) => void;
  videoBlendMode: VideoAudioBlendMode;
  onVideoBlendModeChange: (mode: VideoAudioBlendMode) => void;
}

export const PitchStudioWorkspace: React.FC<PitchStudioWorkspaceProps> = ({
  creatorHandle,
  duration,
  onDurationChange,
  preset,
  onPresetChange,
  projectTitle,
  onProjectTitleChange,
  roughNotes,
  onRoughNotesChange,
  callToAction,
  onCallToActionChange,
  script,
  onScriptChange,
  hostAName,
  onHostANameChange,
  hostBName,
  onHostBNameChange,
  voiceKey,
  onVoiceKeyChange,
  secondVoiceKey,
  onSecondVoiceKeyChange,
  blendMusicBed,
  onBlendMusicBedChange,
  bedGenre,
  onBedGenreChange,
  isPolishingScript,
  isRenderingPitch,
  statusNotice,
  renderedPitch,
  latestStudioResult,
  onAiPolishScript,
  onRenderPitch,
  videoFile,
  onVideoFileChange,
  videoDurationSec,
  onVideoDurationChange,
  videoBlendMode,
  onVideoBlendModeChange,
}) => {
  const [isSpeakingPreview, setIsSpeakingPreview] = useState(false);
  const [previewAspect, setPreviewAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!videoFile) {
      setVideoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(videoFile);
    setVideoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);

  const activePreset = getPitchStudioPreset(preset);
  const durationSeconds = normalizeSpotDurationSeconds(duration);
  const creditMode = blendMusicBed ? 'voiceover-jingle-bed' : 'voiceover-only';
  const renderCredits = durationCreditCost(durationSeconds, creditMode);
  const budget = pitchPromoWordBudget(durationSeconds, preset, blendMusicBed);
  const wordCount = countSpokenWords(script.replace(/^[A-Za-z][A-Za-z0-9 _-]{0,20}:\s*/gm, ''));
  const estSeconds = estimatePitchPromoSeconds(script, preset);

  const voiceBars = useMemo(
    () => [22, 30, 56, 74, 88, 64, 92, 78, 52, 86, 94, 68, 82, 74, 90, 62, 84, 72, 88, 66, 76, 48, 34, 24],
    [],
  );
  const duckedBedBars = useMemo(
    () => [82, 90, 74, 26, 22, 24, 20, 25, 22, 24, 21, 26, 22, 20, 24, 23, 21, 25, 22, 24, 34, 68, 88, 94],
    [],
  );

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleSelectPreset = (nextId: PitchStudioPresetId) => {
    const nextPreset = getPitchStudioPreset(nextId);
    onPresetChange(nextId);
    onVoiceKeyChange(nextPreset.defaultVoiceKey);
    if (nextPreset.defaultSecondVoiceKey) {
      onSecondVoiceKeyChange(nextPreset.defaultSecondVoiceKey);
    }
  };

  const handleLoadPresetExample = () => {
    onProjectTitleChange(activePreset.sampleTitle);
    onRoughNotesChange(activePreset.sampleNotes);
    onCallToActionChange(activePreset.sampleCta);
    const localDraft = composeLocalPitchPromoScript({
      projectTitle: activePreset.sampleTitle,
      roughNotes: activePreset.sampleNotes,
      presetId: preset,
      durationSeconds,
      blendMusicBed,
      callToAction: activePreset.sampleCta,
      hostAName,
      hostBName,
    });
    onScriptChange(localDraft);
  };

  const handleAssembleFreeDraft = () => {
    const localDraft = composeLocalPitchPromoScript({
      projectTitle,
      roughNotes,
      presetId: preset,
      durationSeconds,
      blendMusicBed,
      callToAction,
      hostAName,
      hostBName,
    });
    onScriptChange(localDraft);
  };

  const toggleBrowserSpeechPreview = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (isSpeakingPreview) {
      window.speechSynthesis.cancel();
      setIsSpeakingPreview(false);
      return;
    }
    const spoken = (renderedPitch?.script || script).replace(/^[A-Za-z][A-Za-z0-9 _-]{0,22}:\s*/gm, '').trim();
    if (!spoken) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.rate = 1.03;
    utterance.onend = () => setIsSpeakingPreview(false);
    utterance.onerror = () => setIsSpeakingPreview(false);
    setIsSpeakingPreview(true);
    window.speechSynthesis.speak(utterance);
  };

  const activeMuxAudio: MuxableAudioTrack | null = renderedPitch
    ? {
        id: renderedPitch.id,
        title: renderedPitch.title,
        audioUrl: renderedPitch.audioUrl,
        subtitle: `${renderedPitch.voiceLabel} · ${renderedPitch.durationLabel}`,
        creatorHandle,
        durationLabel: renderedPitch.durationLabel,
        coverImageUrl: renderedPitch.coverImageUrl || '/images/commercial-pitch-studio.jpg',
        scriptOrPrompt: renderedPitch.script || script || roughNotes,
        genreOrPreset: activePreset.label,
        workspace: 'pitch',
      }
    : latestStudioResult?.audioUrl
      ? {
          id: `pitch-draft-${preset}-${projectTitle || 'default'}`,
          title: projectTitle.trim() || activePreset.sampleTitle,
          audioUrl: latestStudioResult.audioUrl,
          subtitle: `${activePreset.shortLabel} · ${duration}`,
          creatorHandle: latestStudioResult.creatorHandle,
          durationLabel: duration,
          coverImageUrl: latestStudioResult.coverImageUrl || '/images/commercial-pitch-studio.jpg',
          scriptOrPrompt: script || roughNotes || latestStudioResult.lyrics || latestStudioResult.originalPrompt || '',
          genreOrPreset: activePreset.label,
          workspace: 'pitch',
        }
      : null;

  const fallbackStageImage =
    previewAspect === '9:16' ? '/images/local-business-promo.jpg' : '/images/commercial-pitch-studio.jpg';

  return (
    <div className="pitch-studio-shell" data-testid="pitch-studio-workspace">
      <div className="pitch-studio-grid">
        {/* Left Main Column: Two-Step Single-Screen Flow */}
        <section className="pitch-studio-main" aria-label="Marketing and Video Pitch Studio">
          <span className="studio-eyebrow">MARKETING &amp; VIDEO PITCH STUDIO · ELEVENLABS MP3 + BROWSER MUXER</span>
          <h1>Marketing &amp; Video Pitch Studio</h1>
          <p className="studio-intro">
            30s–90s podcast-style single-narrator and 2-host audio pitches, commercial walkthrough voiceovers, and
            browser <code>.mp4</code> video polishing via ElevenLabs.
          </p>

          {/* Locked 30s / 45s / 60s / 90s Duration Selector */}
          <fieldset className="music-section">
            <div className="studio-label-row">
              <legend>Locked Duration (30s–90s)</legend>
              <span className="studio-duration-note">
                1 generation per MP3 render · Active: <strong>{duration}</strong> ({renderCredits}{' '}
                {renderCredits === 1 ? 'generation' : 'generations'})
              </span>
            </div>
            <div className="studio-lengths" role="group" aria-label="Pitch studio locked duration">
              {SPOT_DURATIONS.map((sec) => {
                const label = formatSpotDurationLabel(sec);
                const cost = durationCreditCost(sec, creditMode);
                return (
                  <button
                    key={sec}
                    type="button"
                    data-testid={`pitch-duration-${sec}`}
                    aria-pressed={durationSeconds === sec}
                    onClick={() => onDurationChange(label)}
                  >
                    <span className="studio-length-time">{label}</span>
                    <small>
                      {formatSpotClock(sec)} · {cost} gen
                    </small>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* STEP 1 — Script Polish & Timing */}
          <div className="pitch-step-card" data-testid="pitch-step-1">
            <div className="pitch-step-head">
              <span className="pitch-step-num">STEP 1</span>
              <div>
                <h2>Script Polish &amp; Timing</h2>
                <p>
                  Enter rough notes, pick your format preset, and generate a script calibrated to{' '}
                  <strong>
                    {budget.minWords}–{budget.maxWords} spoken words
                  </strong>{' '}
                  for a crisp {duration} read.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadPresetExample}
                className="studio-btn-secondary"
              >
                <Sparkles size={14} aria-hidden="true" />
                Load Preset Example
              </button>
            </div>

            {/* 4 Pitch & Promo Presets */}
            <div className="pitch-preset-grid" role="group" aria-label="Pitch and promo preset">
              {PITCH_STUDIO_PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`pitch-preset-${item.id}`}
                  aria-pressed={preset === item.id}
                  onClick={() => handleSelectPreset(item.id)}
                  className="pitch-tone-btn"
                >
                  <div className="pitch-preset-title">
                    {item.isTwoHost ? <Users size={14} aria-hidden="true" /> : <Mic size={14} aria-hidden="true" />}
                    <strong>{item.label}</strong>
                  </div>
                  <small>{item.description}</small>
                </button>
              ))}
            </div>

            <div className="pitch-grid-two">
              <label className="pitch-field">
                <span>Product, App, or Business Name</span>
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => onProjectTitleChange(e.target.value)}
                  placeholder="e.g., PulseDeck AI Ops or Ember & Olive Bakery"
                />
              </label>
              <label className="pitch-field">
                <span>Closing Call to Action</span>
                <input
                  type="text"
                  value={callToAction}
                  onChange={(e) => onCallToActionChange(e.target.value)}
                  placeholder="e.g., Book a demo or visit us on Penn Ave!"
                />
              </label>
            </div>

            {activePreset.isTwoHost && (
              <div className="pitch-grid-two">
                <label className="pitch-field">
                  <span>Host A Name</span>
                  <input
                    type="text"
                    value={hostAName}
                    onChange={(e) => onHostANameChange(e.target.value)}
                    placeholder="Adam"
                  />
                </label>
                <label className="pitch-field">
                  <span>Host B Name</span>
                  <input
                    type="text"
                    value={hostBName}
                    onChange={(e) => onHostBNameChange(e.target.value)}
                    placeholder="Bella"
                  />
                </label>
              </div>
            )}

            <label className="pitch-field">
              <span>Rough Notes (app concept, pitch deck summary, features, or walkthrough notes)</span>
              <textarea
                rows={4}
                value={roughNotes}
                onChange={(e) => onRoughNotesChange(e.target.value)}
                placeholder={'- Main problem you solve\n- Proof point or standout feature\n- Why listeners should act today'}
              />
            </label>

            <div className="pitch-writer-actions">
              <button
                type="button"
                data-testid="pitch-assemble-free"
                onClick={handleAssembleFreeDraft}
                className="studio-btn-secondary"
              >
                <Wand2 size={15} aria-hidden="true" />
                Assemble Timed Script (Free)
              </button>
              <button
                type="button"
                data-testid="pitch-ai-polish"
                onClick={onAiPolishScript}
                disabled={isPolishingScript}
                className="studio-btn-publish"
              >
                {isPolishingScript ? (
                  <>
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    Polishing {duration} script…
                  </>
                ) : (
                  <>
                    <Sparkles size={15} aria-hidden="true" />
                    AI Polish &amp; Time Script · Free (0 gens)
                  </>
                )}
              </button>
            </div>

            {/* Full Inline Script Editor + Live Word/Time Pacing */}
            <label className="pitch-field">
              <div className="studio-label-row">
                <span>Editable Timed Script ({duration} lock)</span>
                <span className="studio-duration-note" data-testid="pitch-word-telemetry">
                  {wordCount > 0
                    ? `${wordCount} words · ~${estSeconds}s read (target ${budget.minWords}–${budget.maxWords} words)`
                    : `Target ${budget.minWords}–${budget.maxWords} spoken words`}
                </span>
              </div>
              <textarea
                rows={6}
                data-testid="pitch-script-editor"
                value={script}
                onChange={(e) => onScriptChange(e.target.value)}
                placeholder={
                  activePreset.isTwoHost
                    ? `${hostAName}: Hook line...\n${hostBName}: Product breakdown...`
                    : `Click "Assemble Timed Script (Free)" or edit your exact ${duration} spoken script here.`
                }
              />
            </label>
          </div>

          {/* STEP 2 — Studio MP3 Rendering (ElevenLabs API) */}
          <div className="pitch-step-card" data-testid="pitch-step-2">
            <div className="pitch-step-head">
              <span className="pitch-step-num">STEP 2</span>
              <div>
                <h2>Studio MP3 Rendering (ElevenLabs)</h2>
                <p>
                  {activePreset.isTwoHost
                    ? 'Routes through ElevenLabs /v1/text-to-dialogue for natural 2-host MP3 banter (with instant local preview fallback if API key is unset).'
                    : 'Routes through ElevenLabs /v1/text-to-speech for crisp broadcast MP3 narration (with instant local preview fallback if API key is unset).'}
                </p>
              </div>
            </div>

            <div className="pitch-grid-two">
              <label className="pitch-field">
                <span>{activePreset.isTwoHost ? `Host A Voice (${hostAName})` : 'Narrator Voice'}</span>
                <select
                  value={voiceKey}
                  onChange={(e) => onVoiceKeyChange(e.target.value as ElevenLabsVoiceKey)}
                >
                  {ELEVENLABS_VOICE_PROFILES.map((voice) => (
                    <option key={voice.key} value={voice.key}>
                      {voice.name} — {voice.style}
                    </option>
                  ))}
                </select>
              </label>

              {activePreset.isTwoHost ? (
                <label className="pitch-field">
                  <span>Host B Voice ({hostBName})</span>
                  <select
                    value={secondVoiceKey}
                    onChange={(e) => onSecondVoiceKeyChange(e.target.value as ElevenLabsVoiceKey)}
                  >
                    {ELEVENLABS_VOICE_PROFILES.map((voice) => (
                      <option key={voice.key} value={voice.key}>
                        {voice.name} — {voice.style}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="pitch-voice-note">
                  <AudioLines size={16} aria-hidden="true" />
                  <span>Outputs clean 44.1kHz MP3 ready for decks, sites, CapCut, or video muxing below.</span>
                </div>
              )}
            </div>

            {/* Optional Auto-Ducked Instrumental Bed Toggle */}
            <div className="ducking-bed-panel">
              <label className="studio-check">
                <input
                  type="checkbox"
                  data-testid="pitch-bed-toggle"
                  checked={blendMusicBed}
                  onChange={(e) => onBlendMusicBedChange(e.target.checked)}
                />
                <span>
                  <strong>Blend Auto-Ducked {duration} Instrumental Bed</strong> — swells ~2s on intro, ducks under
                  voiceover, and swells on the final 3-second CTA.
                </span>
              </label>

              {blendMusicBed && (
                <div className="studio-chips bed-genre-chips" role="group" aria-label="Pitch music bed genre">
                  {BED_GENRES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={bedGenre === item.value}
                      onClick={() => onBedGenreChange(item.value)}
                    >
                      <Music2 size={14} aria-hidden="true" />
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {statusNotice && (
              <p role="status" data-testid="pitch-studio-notice" className="splicer-notice">
                {statusNotice}
              </p>
            )}

            <button
              type="button"
              data-testid="render-pitch-mp3-btn"
              disabled={isRenderingPitch || !script.trim()}
              onClick={onRenderPitch}
              className="studio-generate"
            >
              {isRenderingPitch ? (
                <>
                  <Loader2 size={20} className="animate-spin" aria-hidden="true" />
                  <span>Rendering {duration} Studio MP3…</span>
                </>
              ) : (
                <>
                  <Sliders size={20} aria-hidden="true" />
                  <span>
                    Render {duration} Studio MP3 · {renderCredits} {renderCredits === 1 ? 'generation' : 'generations'}
                  </span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Right Preview Column: Interactive Commercial Video Frame & Multi-Track Waveform Preview */}
        <aside className="studio-featured pitch-studio-aside" aria-label="Commercial Video Frame and Multi-Track Audio Preview">
          <div className="pitch-video-stage" data-testid="pitch-video-stage">
            <div className="pitch-stage-toolbar">
              <span className="studio-eyebrow" style={{ margin: 0 }}>
                {renderedPitch ? 'RENDERED STUDIO MP3' : 'COMMERCIAL VIDEO PREVIEW'}
              </span>
              <div className="pitch-aspect-group" role="group" aria-label="Preview video frame ratio">
                <button
                  type="button"
                  data-testid="pitch-aspect-16-9"
                  aria-pressed={previewAspect === '16:9'}
                  onClick={() => setPreviewAspect('16:9')}
                  className="pitch-aspect-btn"
                >
                  <Monitor size={13} aria-hidden="true" />
                  <span>16:9</span>
                </button>
                <button
                  type="button"
                  data-testid="pitch-aspect-9-16"
                  aria-pressed={previewAspect === '9:16'}
                  onClick={() => setPreviewAspect('9:16')}
                  className="pitch-aspect-btn"
                >
                  <Smartphone size={13} aria-hidden="true" />
                  <span>9:16</span>
                </button>
              </div>
            </div>

            <div
              className={`pitch-frame-viewport ${previewAspect === '9:16' ? 'is-vertical' : 'is-widescreen'}`}
            >
              {videoPreviewUrl ? (
                <video src={videoPreviewUrl} muted playsInline loop controls />
              ) : (
                <img
                  src={fallbackStageImage}
                  alt={
                    previewAspect === '9:16'
                      ? 'Vertical 9:16 commercial promo video frame preview'
                      : 'Widescreen 16:9 commercial broadcast studio video preview'
                  }
                />
              )}
              {!videoPreviewUrl && (
                <div className="pitch-frame-scrim">
                  <div className="pitch-frame-top">
                    <span>{activePreset.shortLabel.toUpperCase()}</span>
                    <span>{duration} LOCK</span>
                  </div>
                  <div className="pitch-frame-bottom">
                    <strong>{renderedPitch?.title || projectTitle || activePreset.sampleTitle}</strong>
                    <span>{callToAction || activePreset.sampleCta}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Multi-Track Waveform Visualization: Voiceover + Auto-Ducked Music Bed */}
            <div className="pitch-multitrack" aria-label="Multi-track voiceover and auto-ducked music bed timeline">
              <div className="pitch-track-row">
                <div className="pitch-track-head">
                  <strong>{activePreset.isTwoHost ? `Track 1 · ${hostAName} & ${hostBName} Dialogue` : 'Track 1 · ElevenLabs Voiceover'}</strong>
                  <span>{wordCount > 0 ? `~${estSeconds}s spoken` : `Locked ${duration}`}</span>
                </div>
                <div className="pitch-track-bars is-voice" aria-hidden="true">
                  {voiceBars.map((h, i) => (
                    <i key={i} style={{ height: `${h}%` }} />
                  ))}
                </div>
              </div>

              <div className="pitch-track-row">
                <div className="pitch-track-head">
                  <strong>
                    {blendMusicBed ? `Track 2 · Auto-Ducked ${bedGenre} Bed` : 'Track 2 · Pure Speech (Bed Off)'}
                  </strong>
                  <span>{blendMusicBed ? 'Intro swell → -14dB duck → 3s CTA' : 'Clean vocal stem'}</span>
                </div>
                <div
                  className={`pitch-track-bars ${blendMusicBed ? 'is-bed' : 'is-muted'}`}
                  aria-hidden="true"
                >
                  {duckedBedBars.map((h, i) => (
                    <i key={i} style={{ height: `${blendMusicBed ? h : 18}%` }} />
                  ))}
                </div>
              </div>
            </div>
          </div>

          <h2>{renderedPitch?.title || `${projectTitle || activePreset.sampleTitle} · ${duration}`}</h2>
          <p className="studio-track-meta">
            {renderedPitch
              ? `${renderedPitch.voiceLabel} · ${renderedPitch.provider === 'elevenlabs' ? 'ElevenLabs MP3' : 'Local Studio Preview'}${
                  renderedPitch.blendMusicBed ? ` + Auto-Ducked ${renderedPitch.bedGenre} Bed` : ' · Pure Speech'
                }`
              : `${activePreset.label} · Locked ${duration}`}
          </p>

          {renderedPitch ? (
            <>
              <StudioPlayer
                src={renderedPitch.audioUrl}
                title={renderedPitch.title}
                shareTrack={{
                  id: renderedPitch.id,
                  creatorHandle,
                  genre: activePreset.shortLabel,
                  kind: 'commercial',
                }}
              />
              {renderedPitch.useBrowserSpeechPreview && (
                <div className="pitch-speech-fallback">
                  <button
                    type="button"
                    onClick={toggleBrowserSpeechPreview}
                    className="studio-btn-secondary w-full"
                  >
                    {isSpeakingPreview ? (
                      <>
                        <Square size={14} aria-hidden="true" />
                        Stop Browser Voice Read-Aloud
                      </>
                    ) : (
                      <>
                        <Play size={14} aria-hidden="true" />
                        Preview Spoken Script in Browser
                      </>
                    )}
                  </button>
                  {renderedPitch.fallbackNotice && (
                    <p className="pitch-speech-note">{renderedPitch.fallbackNotice}</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="studio-featured-note">
              <Volume2 size={18} aria-hidden="true" />
              <span>
                Step 1 polishes and times your notes; Step 2 renders a downloadable MP3 you can merge straight onto
                your video below—and saves privately to your Library.
              </span>
            </div>
          )}
        </aside>
      </div>

      {/* Shared Client-Side Video + Audio Muxer + 5-Tag SEO & Flow-Through OAuth */}
      <VideoAudioMuxer
        workspaceLabel="Marketing & Video Pitch Studio"
        activeAudio={activeMuxAudio}
        lockedDuration={duration}
        onLockDuration={onDurationChange}
        videoFile={videoFile}
        onVideoFileChange={onVideoFileChange}
        videoDurationSec={videoDurationSec}
        onVideoDurationChange={onVideoDurationChange}
        blendMode={videoBlendMode}
        onBlendModeChange={onVideoBlendModeChange}
      />
    </div>
  );
};
