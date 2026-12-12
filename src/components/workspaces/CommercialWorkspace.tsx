import React from 'react';
import { Mic, Music2, Sliders, Sparkles, Wand2 } from 'lucide-react';
import { Icons } from '../../../constants';
import type { BandArchetype, PitchToneId, SpotDuration, StudioAudioMode } from '../../../types';
import { durationCreditCost } from '../../config/plans';
import {
  PITCH_TONES,
  SPOT_DURATIONS,
  countSpokenWords,
  estimateSpeechSeconds,
  formatSpotClock,
  formatSpotDurationLabel,
  normalizeSpotDurationSeconds,
  targetWordRangeForDuration,
} from '../../utils/pitchWriter';

interface CommercialWorkspaceProps {
  audioMode: StudioAudioMode;
  setAudioMode: (mode: StudioAudioMode) => void;
  adBrandName: string;
  setAdBrandName: (val: string) => void;
  adOffering: string;
  setAdOffering: (val: string) => void;
  pitchBullets: string;
  setPitchBullets: (val: string) => void;
  pitchTone: PitchToneId;
  setPitchTone: (val: PitchToneId) => void;
  pitchScript: string;
  setPitchScript: (val: string) => void;
  adBedGenre: BandArchetype;
  setAdBedGenre: (val: BandArchetype) => void;
  isDraftingPitch: boolean;
  pitchNotice: string | null;
  onAssembleLocalPitch: (mode: 'voiceover-only' | 'voiceover-jingle-bed') => void;
  onAiWritePitch: (mode: 'voiceover-only' | 'voiceover-jingle-bed') => void;
  adAudience: string;
  setAdAudience: (val: string) => void;
  adTone: string;
  setAdTone: (val: string) => void;
  adCta: string;
  setAdCta: (val: string) => void;
  adSpotLength: SpotDuration;
  setAdSpotLength: (val: SpotDuration) => void;
  adVoice: string;
  setAdVoice: (val: string) => void;
  adStandardsPledge: boolean;
  setAdStandardsPledge: (val: boolean) => void;
  isGeneratingCommercial: boolean;
  onGenerateCommercial: (mode: 'voiceover-only' | 'voiceover-jingle-bed') => void;
  onSwitchToSungJingle: () => void;
}

const BED_GENRES: { value: BandArchetype; label: string }[] = [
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

export const CommercialWorkspace: React.FC<CommercialWorkspaceProps> = ({
  audioMode,
  setAudioMode,
  adBrandName,
  setAdBrandName,
  adOffering,
  setAdOffering,
  pitchBullets,
  setPitchBullets,
  pitchTone,
  setPitchTone,
  pitchScript,
  setPitchScript,
  adBedGenre,
  setAdBedGenre,
  isDraftingPitch,
  pitchNotice,
  onAssembleLocalPitch,
  onAiWritePitch,
  adAudience,
  setAdAudience,
  adCta,
  setAdCta,
  adSpotLength,
  setAdSpotLength,
  adVoice,
  setAdVoice,
  adStandardsPledge,
  setAdStandardsPledge,
  isGeneratingCommercial,
  onGenerateCommercial,
  onSwitchToSungJingle,
}) => {
  const activeCommercialMode: 'voiceover-only' | 'voiceover-jingle-bed' =
    audioMode === 'voiceover-only' ? 'voiceover-only' : 'voiceover-jingle-bed';
  const durationSeconds = normalizeSpotDurationSeconds(adSpotLength);
  const spotLabel = formatSpotDurationLabel(durationSeconds);
  const creditTotal = durationCreditCost(durationSeconds, activeCommercialMode);
  const wordBudget = targetWordRangeForDuration(durationSeconds, activeCommercialMode, pitchTone);
  const wordCount = countSpokenWords(pitchScript);
  const estSeconds = estimateSpeechSeconds(pitchScript, pitchTone);

  return (
    <section
      className="bg-white rounded-[36px] p-8 md:p-10 card-shadow border border-gray-200/80 mb-12 space-y-7"
      data-testid="commercial-workspace"
    >
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-500">
          Commercial Audio Studio · Locked 30s–90s · PG Broadcast Standards
        </p>
        <h1 className="text-3xl md:text-5xl font-bold tracking-tight text-gray-900">
          Commercial Voiceover &amp; Jingle Studio
        </h1>
        <p className="text-sm md:text-base text-gray-600 max-w-3xl leading-relaxed">
          Turn product, app, or restaurant bullet points into crisp faceless voiceovers or auto-ducked commercial spots with simple 1-generation audio metering (script polishing is unlimited).
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="group" aria-label="Commercial production mode">
        <button
          type="button"
          aria-pressed={activeCommercialMode === 'voiceover-only'}
          onClick={() => setAudioMode('voiceover-only')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            activeCommercialMode === 'voiceover-only'
              ? 'border-purple-500 bg-purple-950/30 ring-1 ring-purple-500'
              : 'border-gray-200 bg-gray-50 hover:border-gray-400'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-purple-300 mb-1">
            <span>Mode 1</span>
            <Mic size={15} />
          </div>
          <div className="text-sm font-bold text-gray-900">Faceless Voiceover Pitch</div>
          <div className="text-xs text-gray-500 mt-0.5">Pure speech · Zero background music</div>
        </button>

        <button
          type="button"
          aria-pressed={activeCommercialMode === 'voiceover-jingle-bed'}
          onClick={() => setAudioMode('voiceover-jingle-bed')}
          className={`text-left p-4 rounded-2xl border transition-all ${
            activeCommercialMode === 'voiceover-jingle-bed'
              ? 'border-purple-500 bg-purple-950/30 ring-1 ring-purple-500'
              : 'border-gray-200 bg-gray-50 hover:border-gray-400'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-purple-300 mb-1">
            <span>Mode 2</span>
            <Sliders size={15} />
          </div>
          <div className="text-sm font-bold text-gray-900">Voiceover + Auto-Ducked Bed</div>
          <div className="text-xs text-gray-500 mt-0.5">Ducks under voice · Swells on final 3s CTA</div>
        </button>

        <button
          type="button"
          onClick={onSwitchToSungJingle}
          className="text-left p-4 rounded-2xl border border-gray-200 bg-gray-50 hover:border-purple-400 transition-all"
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-purple-300 mb-1">
            <span>Mode 3</span>
            <Music2 size={15} />
          </div>
          <div className="text-sm font-bold text-gray-900">Custom Song / Sung Jingle ↗</div>
          <div className="text-xs text-gray-500 mt-0.5">Open 30s–90s sung jingle &amp; 3-option lyric studio</div>
        </button>
      </div>

      {/* High-Visibility 30s / 45s / 60s / 90s Duration Lock */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-bold uppercase tracking-wider text-gray-700">
            Locked Duration (30s / 45s / 60s / 90s)
          </label>
          <span className="text-xs text-gray-500 font-mono tabular-nums">
            Selected: {spotLabel} · {creditTotal} {creditTotal === 1 ? 'generation' : 'generations'}
          </span>
        </div>
        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
          role="group"
          aria-label="Commercial duration lock"
          data-testid="commercial-duration-lock"
        >
          {SPOT_DURATIONS.map((sec) => {
            const label = formatSpotDurationLabel(sec);
            const cost = durationCreditCost(sec, activeCommercialMode);
            const active = durationSeconds === sec;
            return (
              <button
                key={sec}
                type="button"
                aria-pressed={active}
                onClick={() => setAdSpotLength(label)}
                className={`py-3 px-3 rounded-2xl border text-center transition-all ${
                  active
                    ? 'border-purple-500 bg-gray-900 text-white shadow-sm'
                    : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-400'
                }`}
              >
                <div className="text-base font-bold font-mono tabular-nums">{label}</div>
                <div className="text-[11px] opacity-80">
                  {formatSpotClock(sec)} · {cost} gen
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Product, App, or Restaurant Name
            </label>
            <input
              type="text"
              value={adBrandName}
              onChange={(e) => setAdBrandName(e.target.value)}
              className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              Script-to-Pitch Tone
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="Commercial pitch tone">
              {PITCH_TONES.map((tone) => {
                const active = pitchTone === tone.id;
                return (
                  <button
                    key={tone.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPitchTone(tone.id);
                      setAdVoice(tone.defaultVoice);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      active
                        ? 'border-purple-500 bg-gray-900 text-white'
                        : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-400'
                    }`}
                  >
                    <div className="text-xs font-bold">{tone.label}</div>
                    <div className="text-[11px] opacity-75 mt-0.5 leading-snug">{tone.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              Bullet Points (one per line)
            </label>
            <textarea
              value={pitchBullets}
              onChange={(e) => {
                setPitchBullets(e.target.value);
                setAdOffering(e.target.value);
              }}
              rows={4}
              className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-sm resize-y"
              placeholder="- Key benefit or dish highlight&#10;- Speed, craft, or proof point&#10;- Offer or reason to act now"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Target Listeners</label>
              <input
                type="text"
                value={adAudience}
                onChange={(e) => setAdAudience(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Call to Action (final 3s)</label>
              <input
                type="text"
                value={adCta}
                onChange={(e) => setAdCta(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs"
              />
            </div>
          </div>
        </div>

        <div className="bg-gray-50 rounded-3xl p-6 border border-gray-200/80 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onAssembleLocalPitch(activeCommercialMode)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-800 hover:border-purple-400"
            >
              <Wand2 size={14} />
              <span>Assemble Timed Pitch (Free)</span>
            </button>
            <button
              type="button"
              disabled={isDraftingPitch}
              onClick={() => onAiWritePitch(activeCommercialMode)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-purple-500 bg-gray-900 text-xs font-bold text-white disabled:opacity-50"
            >
              <Sparkles size={14} />
              <span>{isDraftingPitch ? 'Writing pitch…' : 'AI Write Pitch · Free (0 gens)'}</span>
            </button>
          </div>

          {pitchNotice && (
            <p role="status" className="text-xs text-purple-200 bg-purple-950/40 border border-purple-500/40 rounded-xl p-3">
              {pitchNotice}
            </p>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-xs font-bold text-gray-700">
                Editable Spoken Script ({spotLabel})
              </label>
              <span className="text-[11px] font-mono tabular-nums text-gray-500">
                {wordCount > 0
                  ? `${wordCount} words · ~${estSeconds}s`
                  : `Target ${wordBudget.minWords}–${wordBudget.maxWords} words`}
              </span>
            </div>
            <textarea
              value={pitchScript}
              onChange={(e) => setPitchScript(e.target.value)}
              rows={5}
              placeholder={`Click "Assemble Timed Pitch (Free)" or enter your ${spotLabel} script here…`}
              className="w-full px-3.5 py-3 bg-white border border-gray-200 rounded-2xl text-xs leading-relaxed resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Narrator Voice Craft</label>
              <select
                value={adVoice}
                onChange={(e) => setAdVoice(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold"
              >
                <option value="Kore">Kore (Crisp Modern Agency)</option>
                <option value="Fenrir">Fenrir (Classic Radio Warmth)</option>
                <option value="Puck">Puck (Upbeat Retail Energy)</option>
                <option value="Zephyr">Zephyr (Smooth Storyteller)</option>
              </select>
            </div>
            {activeCommercialMode === 'voiceover-jingle-bed' ? (
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Auto-Ducked Jingle Bed</label>
                <select
                  value={adBedGenre}
                  onChange={(e) => setAdBedGenre(e.target.value as BandArchetype)}
                  className="w-full px-3 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold"
                >
                  {BED_GENRES.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="flex items-end">
                <div className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-xs text-gray-600">
                  Pure Speech · 0% background music
                </div>
              </div>
            )}
          </div>

          {activeCommercialMode === 'voiceover-jingle-bed' && (
            <div className="text-[11px] text-gray-600 bg-white border border-gray-200 rounded-xl p-3 leading-relaxed">
              <strong className="text-gray-900">Auto-Ducking Mix:</strong> 2s intro swell → bed drops -16 dB beneath
              spoken narration → rises to full energy on the final 3-second CTA.
            </div>
          )}

          <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-white border border-gray-200 cursor-pointer text-xs text-gray-600 leading-relaxed">
            <input
              type="checkbox"
              checked={adStandardsPledge}
              onChange={(e) => setAdStandardsPledge(e.target.checked)}
              className="mt-0.5 rounded border-gray-300 text-blue-600"
            />
            <span>
              <strong className="text-gray-900">Authentic Advertising &amp; PG Broadcast Standards:</strong> No fake
              celebrity impersonation, zero offensive language, and full family-safe compliance.
            </span>
          </label>

          <button
            type="button"
            onClick={() => onGenerateCommercial(activeCommercialMode)}
            disabled={isGeneratingCommercial || !adStandardsPledge}
            className="w-full py-4 rounded-2xl text-sm font-bold text-white creative-gradient shadow-md disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isGeneratingCommercial ? (
              <>
                <Icons.Loading className="w-4 h-4 animate-spin" />
                <span>
                  {activeCommercialMode === 'voiceover-only'
                    ? `Recording ${spotLabel} Pure-Speech Voiceover…`
                    : `Mixing ${spotLabel} Auto-Ducked Commercial…`}
                </span>
              </>
            ) : (
              <span>
                {activeCommercialMode === 'voiceover-only'
                  ? `Produce ${spotLabel} Pure-Speech Pitch · ${creditTotal} ${creditTotal === 1 ? 'generation' : 'generations'}`
                  : `Produce ${spotLabel} Auto-Ducked Commercial · ${creditTotal} ${creditTotal === 1 ? 'generation' : 'generations'}`}
              </span>
            )}
          </button>
        </div>
      </div>
    </section>
  );
};
