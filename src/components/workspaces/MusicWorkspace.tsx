import React from 'react';
import {
  BandArchetype,
  Duration,
  LyricsOption,
  PitchToneId,
  SongResult,
  SpotDuration,
  StudioAudioMode,
  VocalArrangement,
} from '../../../types';
import { CONFIG } from '../../config';
import { MusicStudio } from '../MusicStudio';
import { PromptBuilder, HelperSection } from '../PromptBuilder';
import { GenreSamples } from '../CreativeWorkspace';
import { LyricSplicer } from '../LyricSplicer';
import { useDraft } from '../../hooks/useDraft';
import { durationCreditCost } from '../../config/plans';
import { normalizeSpotDurationSeconds } from '../../utils/pitchWriter';
import type { VideoAudioBlendMode } from '../../utils/pitchStudio';
import { VideoAudioMuxer } from '../VideoAudioMuxer';

interface MusicWorkspaceProps {
  audioMode: StudioAudioMode;
  setAudioMode: (mode: StudioAudioMode) => void;
  selectedBand: BandArchetype;
  handleSelectBandArchetype: (band: BandArchetype) => void;
  vocalArrangement: VocalArrangement;
  setVocalArrangement: (v: VocalArrangement) => void;
  prompt: string;
  setPrompt: (p: string) => void;
  setIsPromptManual: (m: boolean) => void;
  duration: SpotDuration;
  setDuration: (d: Duration) => void;
  lyricsOption: LyricsOption;
  setLyricsOption: (l: LyricsOption) => void;
  customLyrics: string;
  setCustomLyrics: (l: string) => void;
  customGenreName: string;
  setCustomGenreName: (g: string) => void;
  selectedImages: { data: string; mimeType: string; previewUrl: string }[];
  handleImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  removeImage: (index: number) => void;
  handleGenerate: () => void;
  /** Renders a song with assembled lyrics through the normal song pipeline. */
  generateWithLyrics: (lyrics: string, premise: string) => void;
  isGenerating: boolean;
  ipRespectConfirmed: boolean;
  setIpRespectConfirmed: (c: boolean) => void;
  featuredTrack: SongResult | undefined;
  handleDownload: (r: SongResult) => void;
  handlePublishToCommunity: (r: SongResult) => void;
  isFeaturedPublished: boolean;
  isHelperOpen: boolean;
  setIsHelperOpen: (open: boolean) => void;
  helperSections: HelperSection[];
  setHelperSections: React.Dispatch<React.SetStateAction<HelperSection[]>>;
  activeSelector: { sectionId: string; type: 'mood' | 'gender' | 'theme' | 'timestamp' | 'bpm' | 'scale' } | null;
  setActiveSelector: React.Dispatch<
    React.SetStateAction<{ sectionId: string; type: 'mood' | 'gender' | 'theme' | 'timestamp' | 'bpm' | 'scale' } | null>
  >;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  creatorHandle: string;
  onNavigateTab: (tab: 'creative' | 'holidays') => void;
  // Script-to-Pitch & Auto-Ducked Bed controls
  adBrandName: string;
  setAdBrandName: (val: string) => void;
  pitchBullets: string;
  setPitchBullets: (val: string) => void;
  pitchTone: PitchToneId;
  setPitchTone: (val: PitchToneId) => void;
  pitchScript: string;
  setPitchScript: (val: string) => void;
  adCta: string;
  setAdCta: (val: string) => void;
  adVoice: string;
  setAdVoice: (val: string) => void;
  adBedGenre: BandArchetype;
  setAdBedGenre: (val: BandArchetype) => void;
  isDraftingPitch: boolean;
  pitchNotice: string | null;
  onAssembleLocalPitch: (mode: 'voiceover-only' | 'voiceover-jingle-bed') => void;
  onAiWritePitch: (mode: 'voiceover-only' | 'voiceover-jingle-bed') => void;
  isGeneratingCommercial: boolean;
  onGenerateCommercial: (mode: 'voiceover-only' | 'voiceover-jingle-bed') => void;
  adStandardsPledge: boolean;
  setAdStandardsPledge: (val: boolean) => void;
  // Shared Client-Side Video + Audio Muxer
  videoFile: File | null;
  setVideoFile: (file: File | null) => void;
  videoDurationSec: number | null;
  setVideoDurationSec: (sec: number | null) => void;
  videoBlendMode: VideoAudioBlendMode;
  setVideoBlendMode: (mode: VideoAudioBlendMode) => void;
}

export const MusicWorkspace: React.FC<MusicWorkspaceProps> = ({
  audioMode,
  setAudioMode,
  selectedBand,
  handleSelectBandArchetype,
  vocalArrangement,
  setVocalArrangement,
  prompt,
  setPrompt,
  setIsPromptManual,
  duration,
  setDuration,
  lyricsOption,
  setLyricsOption,
  customLyrics,
  setCustomLyrics,
  customGenreName,
  setCustomGenreName,
  selectedImages,
  handleImageUpload,
  removeImage,
  handleGenerate,
  generateWithLyrics,
  isGenerating,
  ipRespectConfirmed,
  setIpRespectConfirmed,
  featuredTrack,
  handleDownload,
  handlePublishToCommunity,
  isFeaturedPublished,
  isHelperOpen,
  setIsHelperOpen,
  helperSections,
  setHelperSections,
  activeSelector,
  setActiveSelector,
  fileInputRef,
  creatorHandle,
  onNavigateTab,
  adBrandName,
  setAdBrandName,
  pitchBullets,
  setPitchBullets,
  pitchTone,
  setPitchTone,
  pitchScript,
  setPitchScript,
  adCta,
  setAdCta,
  adVoice,
  setAdVoice,
  adBedGenre,
  setAdBedGenre,
  isDraftingPitch,
  pitchNotice,
  onAssembleLocalPitch,
  onAiWritePitch,
  isGeneratingCommercial,
  onGenerateCommercial,
  adStandardsPledge,
  setAdStandardsPledge,
  videoFile,
  setVideoFile,
  videoDurationSec,
  setVideoDurationSec,
  videoBlendMode,
  setVideoBlendMode,
}) => {
  const [splicerOpen, setSplicerOpen] = useDraft('splicer-open', false);
  const instrumental =
    selectedBand === 'Singer-Free Instrumental' || vocalArrangement === 'Singer-Free (Record Your Own Voice)';
  const durationSeconds = normalizeSpotDurationSeconds(duration);
  const renderCost = durationCreditCost(durationSeconds, 'custom-song');
  const renderBlockedReason = CONFIG.IS_MAINTENANCE_MODE
    ? 'The studio is in maintenance mode.'
    : instrumental
      ? 'Choose a vocal style (not Instrumental) so these lyrics are sung.'
      : !ipRespectConfirmed
        ? 'Confirm that you are creating original work (under "Fine-tune your sound") to render.'
        : null;
  return (
    <>
      <MusicStudio
        audioMode={audioMode}
        onAudioMode={setAudioMode}
        onOpenSplicer={() => setSplicerOpen(true)}
        splicerOpen={splicerOpen}
        genre={selectedBand}
        onGenre={handleSelectBandArchetype}
        vocals={vocalArrangement}
        onVocals={setVocalArrangement}
        brief={prompt}
        onBrief={(value) => {
          setPrompt(value);
          setIsPromptManual(true);
        }}
        duration={duration}
        onDuration={setDuration}
        lyricsMode={lyricsOption}
        onLyricsMode={setLyricsOption}
        lyrics={customLyrics}
        onLyrics={setCustomLyrics}
        customGenre={customGenreName}
        onCustomGenre={setCustomGenreName}
        images={selectedImages}
        onImages={handleImageUpload}
        onRemoveImage={removeImage}
        generate={handleGenerate}
        generating={isGenerating}
        disabled={
          (!prompt.trim() && selectedImages.length === 0) ||
          !ipRespectConfirmed ||
          CONFIG.IS_MAINTENANCE_MODE
        }
        confirmed={ipRespectConfirmed}
        onConfirmed={setIpRespectConfirmed}
        featured={featuredTrack}
        onDownloadFeatured={handleDownload}
        onPublishFeatured={handlePublishToCommunity}
        isFeaturedPublished={isFeaturedPublished}
        helperOpen={isHelperOpen}
        onHelperOpen={setIsHelperOpen}
        helper={
          <PromptBuilder
            isHelperOpen={isHelperOpen}
            helperSections={helperSections}
            setHelperSections={setHelperSections}
            activeSelector={activeSelector}
            setActiveSelector={setActiveSelector}
            selectedImages={selectedImages}
            onImageSelect={() => fileInputRef.current?.click()}
            onImageRemove={removeImage}
            maxDurationSeconds={durationSeconds}
          />
        }
        adBrandName={adBrandName}
        onAdBrandName={setAdBrandName}
        pitchBullets={pitchBullets}
        onPitchBullets={setPitchBullets}
        pitchTone={pitchTone}
        onPitchTone={setPitchTone}
        pitchScript={pitchScript}
        onPitchScript={setPitchScript}
        adCta={adCta}
        onAdCta={setAdCta}
        adVoice={adVoice}
        onAdVoice={setAdVoice}
        adBedGenre={adBedGenre}
        onAdBedGenre={setAdBedGenre}
        isDraftingPitch={isDraftingPitch}
        pitchNotice={pitchNotice}
        onAssembleLocalPitch={onAssembleLocalPitch}
        onAiWritePitch={onAiWritePitch}
        isGeneratingCommercial={isGeneratingCommercial}
        onGenerateCommercial={onGenerateCommercial}
        adStandardsPledge={adStandardsPledge}
        onAdStandardsPledge={setAdStandardsPledge}
      />
      {audioMode === 'custom-song' && splicerOpen && (
        <LyricSplicer
          brief={prompt}
          genre={selectedBand === 'Custom Genre' && customGenreName ? customGenreName : selectedBand}
          vocals={vocalArrangement}
          renderCost={renderCost}
          renderBlockedReason={renderBlockedReason}
          rendering={isGenerating}
          onUseLyrics={(lyrics) => {
            setCustomLyrics(lyrics);
            setLyricsOption('Custom');
          }}
          onRender={(lyrics, premise) => {
            setCustomLyrics(lyrics);
            setLyricsOption('Custom');
            generateWithLyrics(lyrics, premise);
          }}
          onClose={() => setSplicerOpen(false)}
        />
      )}
      <VideoAudioMuxer
        workspaceLabel="Social Music & Jingle Studio"
        activeAudio={
          featuredTrack?.audioUrl
            ? {
                id: featuredTrack.id,
                title: featuredTrack.title || 'Studio Track',
                audioUrl: featuredTrack.audioUrl,
                subtitle: `${featuredTrack.bandType} · ${duration}`,
                creatorHandle: featuredTrack.creatorHandle || creatorHandle,
                durationLabel: duration,
                coverImageUrl: featuredTrack.coverImageUrl,
                scriptOrPrompt: featuredTrack.lyrics || featuredTrack.originalPrompt || prompt,
                genreOrPreset: featuredTrack.bandType || selectedBand,
                workspace: 'music',
              }
            : null
        }
        lockedDuration={duration}
        onLockDuration={(next) => setDuration(next)}
        videoFile={videoFile}
        onVideoFileChange={setVideoFile}
        videoDurationSec={videoDurationSec}
        onVideoDurationChange={setVideoDurationSec}
        blendMode={videoBlendMode}
        onBlendModeChange={setVideoBlendMode}
      />
      <input
        className="hidden"
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImageUpload}
      />
      <details className="studio-inspiration">
        <summary>Explore more sounds &amp; original sketches</summary>
        <GenreSamples
          genre={selectedBand}
          owner={creatorHandle}
          onCreate={(band, brief) => {
            setAudioMode('custom-song');
            handleSelectBandArchetype(band);
            setPrompt(brief);
            setIsHelperOpen(false);
          }}
        />
        <div className="cw cw-actions">
          <button onClick={() => onNavigateTab('creative')}>
            Develop lyrics or a new direction
          </button>
          <button onClick={() => onNavigateTab('holidays')}>
            Seasonal templates
          </button>
        </div>
      </details>
    </>
  );
};
