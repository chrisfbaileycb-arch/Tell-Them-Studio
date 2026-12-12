import React from 'react';
import { BandArchetype, VocalArrangement, Duration, LyricsOption, SongResult, CommunityFeedItem } from '../../../types';
import { CONFIG } from '../../config';
import { MusicStudio } from '../MusicStudio';
import { PromptBuilder, HelperSection } from '../PromptBuilder';
import { GenreSamples } from '../CreativeWorkspace';
import { LyricSplicer } from '../LyricSplicer';
import { useDraft } from '../../hooks/useDraft';
import { creditCost } from '../../config/plans';

interface MusicWorkspaceProps {
  selectedBand: BandArchetype;
  handleSelectBandArchetype: (band: BandArchetype) => void;
  vocalArrangement: VocalArrangement;
  setVocalArrangement: (v: VocalArrangement) => void;
  prompt: string;
  setPrompt: (p: string) => void;
  setIsPromptManual: (m: boolean) => void;
  duration: Duration;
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
  activeSelector: { sectionId: string; type: 'mood' | 'gender' | 'theme' | 'timestamp' | 'bpm' | 'scale'; } | null;
  setActiveSelector: React.Dispatch<React.SetStateAction<{ sectionId: string; type: 'mood' | 'gender' | 'theme' | 'timestamp' | 'bpm' | 'scale'; } | null>>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  creatorHandle: string;
  onNavigateTab: (tab: 'creative' | 'holidays') => void;
}

export const MusicWorkspace: React.FC<MusicWorkspaceProps> = ({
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
}) => {
  const [splicerOpen, setSplicerOpen] = useDraft('splicer-open', false);
  const instrumental =
    selectedBand === 'Singer-Free Instrumental' || vocalArrangement === 'Singer-Free (Record Your Own Voice)';
  const renderCost = creditCost(duration === '0:30 Hook / Jingle' ? 'clip' : 'song');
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
          />
        }
      />
      {splicerOpen && (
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
      <input
        className="hidden"
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImageUpload}
      />
      <details className="studio-inspiration">
        <summary>Explore more sounds & original sketches</summary>
        <GenreSamples
          genre={selectedBand}
          owner={creatorHandle}
          onCreate={(band, brief) => {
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
