import React from 'react';
import { StudioTab } from '../../../types';
import { useStudioState } from '../../hooks/useStudioState';
import { usePlayback } from '../../context/PlaybackContext';
import { PublicCommunityShowcase } from '../PublicCommunityShowcase';
import { CreativeWorkspace } from '../CreativeWorkspace';
import { MusicWorkspace } from './MusicWorkspace';
import { StationsWorkspace } from './StationsWorkspace';
import { PitchStudioWorkspace } from './PitchStudioWorkspace';
import { CommercialWorkspace } from './CommercialWorkspace';
import { HolidayWorkspace } from './HolidayWorkspace';
import { TrendingView } from '../TrendingView';
import { StudioGallery } from './StudioGallery';

interface WorkspaceRouterProps {
  activeTab: StudioTab;
  setActiveTab: (tab: StudioTab) => void;
  studio: ReturnType<typeof useStudioState>;
  playback: ReturnType<typeof usePlayback>;
}

export const WorkspaceRouter: React.FC<WorkspaceRouterProps> = ({
  activeTab,
  setActiveTab,
  studio,
  playback,
}) => {
  return (
    <>
      {activeTab === 'listen' && (
        <PublicCommunityShowcase
          feed={studio.communityFeed}
          feedSource={studio.communityFeedSource}
          activeTrack={playback.persistentTrack}
          isPlaying={playback.persistentPlaying}
          currentTime={playback.persistentTime}
          duration={playback.persistentDuration}
          onPlayTrack={playback.handlePlayCommunityTrack}
          onSeekTrack={playback.handleSeekCommunityTrack}
        />
      )}

      {(['listen', 'library', 'creative'] as string[]).includes(activeTab) && (
        <CreativeWorkspace
          mode={activeTab as 'listen' | 'library' | 'creative'}
          owner={studio.creatorHandle}
          onCreate={(band, brief) => {
            studio.handleSelectBandArchetype(band);
            studio.setPrompt(brief);
            studio.setIsHelperOpen(false);
            setActiveTab('bands');
          }}
          onPodcast={() => setActiveTab('pitch')}
          onLyrics={(lyrics) => {
            studio.setCustomLyrics(lyrics);
            studio.setLyricsOption('Custom');
            studio.setIsHelperOpen(false);
            setActiveTab('bands');
          }}
        />
      )}

      {activeTab === 'bands' && (
        <MusicWorkspace
          audioMode={studio.audioMode}
          setAudioMode={studio.setAudioMode}
          selectedBand={studio.selectedBand}
          handleSelectBandArchetype={studio.handleSelectBandArchetype}
          vocalArrangement={studio.vocalArrangement}
          setVocalArrangement={studio.setVocalArrangement}
          prompt={studio.prompt}
          setPrompt={studio.setPrompt}
          setIsPromptManual={studio.setIsPromptManual}
          duration={studio.duration}
          setDuration={studio.setDuration}
          lyricsOption={studio.lyricsOption}
          setLyricsOption={studio.setLyricsOption}
          customLyrics={studio.customLyrics}
          setCustomLyrics={studio.setCustomLyrics}
          customGenreName={studio.customGenreName}
          setCustomGenreName={studio.setCustomGenreName}
          selectedImages={studio.selectedImages}
          handleImageUpload={studio.handleImageUpload}
          removeImage={studio.removeImage}
          handleGenerate={() => studio.handleGenerate()}
          generateWithLyrics={(lyrics, premise) =>
            studio.handleGenerate({
              prompt: studio.prompt.trim() || premise,
              duration: studio.duration,
              lyricsOption: 'Custom',
              customLyrics: lyrics,
            })
          }
          isGenerating={studio.gen.results.some((r) => r.status === 'generating')}
          ipRespectConfirmed={studio.ipRespectConfirmed}
          setIpRespectConfirmed={studio.setIpRespectConfirmed}
          featuredTrack={studio.featuredTrack}
          handleDownload={studio.handleDownload}
          handlePublishToCommunity={studio.handlePublishToCommunity}
          isFeaturedPublished={
            !!studio.featuredTrack &&
            studio.communityFeed.some(
              (item) => item.id === studio.featuredTrack?.id && !studio.featuredTrack?.id.startsWith('seed-')
            )
          }
          isHelperOpen={studio.isHelperOpen}
          setIsHelperOpen={studio.setIsHelperOpen}
          helperSections={studio.helperSections}
          setHelperSections={studio.setHelperSections}
          activeSelector={studio.activeSelector}
          setActiveSelector={studio.setActiveSelector}
          fileInputRef={studio.fileInputRef}
          creatorHandle={studio.creatorHandle}
          onNavigateTab={(tab) => setActiveTab(tab)}
          adBrandName={studio.adBrandName}
          setAdBrandName={studio.setAdBrandName}
          pitchBullets={studio.pitchBullets}
          setPitchBullets={studio.setPitchBullets}
          pitchTone={studio.pitchTone}
          setPitchTone={studio.setPitchTone}
          pitchScript={studio.pitchScript}
          setPitchScript={studio.setPitchScript}
          adCta={studio.adCta}
          setAdCta={studio.setAdCta}
          adVoice={studio.adVoice}
          setAdVoice={studio.setAdVoice}
          adBedGenre={studio.adBedGenre}
          setAdBedGenre={studio.setAdBedGenre}
          isDraftingPitch={studio.isDraftingPitch}
          pitchNotice={studio.pitchNotice}
          onAssembleLocalPitch={studio.handleAssembleLocalPitch}
          onAiWritePitch={studio.handleAiWritePitch}
          isGeneratingCommercial={studio.isGeneratingCommercial}
          onGenerateCommercial={studio.handleGenerateCommercial}
          adStandardsPledge={studio.adStandardsPledge}
          setAdStandardsPledge={studio.setAdStandardsPledge}
          videoFile={studio.muxVideoFile}
          setVideoFile={studio.setMuxVideoFile}
          videoDurationSec={studio.muxVideoDurationSec}
          setVideoDurationSec={studio.setMuxVideoDurationSec}
          videoBlendMode={studio.muxVideoBlendMode}
          setVideoBlendMode={studio.setMuxVideoBlendMode}
        />
      )}

      {activeTab === 'stations' && (
        <StationsWorkspace
          stations={studio.stations}
          setStations={studio.setStations}
          activeStationId={studio.activeStationId}
          setActiveStationId={studio.setActiveStationId}
          results={studio.gen.results}
          creatorHandle={studio.creatorHandle}
          setSafetyFeedback={studio.setSafetyFeedback}
        />
      )}

      {activeTab === 'pitch' && (
        <PitchStudioWorkspace
          creatorHandle={studio.creatorHandle}
          duration={studio.duration}
          onDurationChange={(next) => studio.setDuration(next)}
          preset={studio.pitchStudioPreset}
          onPresetChange={studio.setPitchStudioPreset}
          projectTitle={studio.pitchStudioTitle}
          onProjectTitleChange={studio.setPitchStudioTitle}
          roughNotes={studio.pitchStudioNotes}
          onRoughNotesChange={studio.setPitchStudioNotes}
          callToAction={studio.pitchStudioCta}
          onCallToActionChange={studio.setPitchStudioCta}
          script={studio.pitchStudioScript}
          onScriptChange={studio.setPitchStudioScript}
          hostAName={studio.pitchStudioHostA}
          onHostANameChange={studio.setPitchStudioHostA}
          hostBName={studio.pitchStudioHostB}
          onHostBNameChange={studio.setPitchStudioHostB}
          voiceKey={studio.pitchStudioVoice}
          onVoiceKeyChange={studio.setPitchStudioVoice}
          secondVoiceKey={studio.pitchStudioSecondVoice}
          onSecondVoiceKeyChange={studio.setPitchStudioSecondVoice}
          blendMusicBed={studio.pitchStudioBlendBed}
          onBlendMusicBedChange={studio.setPitchStudioBlendBed}
          bedGenre={studio.pitchStudioBedGenre}
          onBedGenreChange={studio.setPitchStudioBedGenre}
          isPolishingScript={studio.isPolishingPitchStudio}
          isRenderingPitch={studio.isRenderingPitchStudio}
          statusNotice={studio.pitchStudioNotice}
          renderedPitch={studio.renderedPitchTrack}
          latestStudioResult={studio.featuredTrack}
          onAiPolishScript={studio.handleAiPolishPitchStudio}
          onRenderPitch={studio.handleRenderPitchStudio}
          videoFile={studio.muxVideoFile}
          onVideoFileChange={studio.setMuxVideoFile}
          videoDurationSec={studio.muxVideoDurationSec}
          onVideoDurationChange={studio.setMuxVideoDurationSec}
          videoBlendMode={studio.muxVideoBlendMode}
          onVideoBlendModeChange={studio.setMuxVideoBlendMode}
        />
      )}

      {activeTab === 'commercials' && (
        <CommercialWorkspace
          audioMode={studio.audioMode}
          setAudioMode={studio.setAudioMode}
          adBrandName={studio.adBrandName}
          setAdBrandName={studio.setAdBrandName}
          adOffering={studio.adOffering}
          setAdOffering={studio.setAdOffering}
          pitchBullets={studio.pitchBullets}
          setPitchBullets={studio.setPitchBullets}
          pitchTone={studio.pitchTone}
          setPitchTone={studio.setPitchTone}
          pitchScript={studio.pitchScript}
          setPitchScript={studio.setPitchScript}
          adBedGenre={studio.adBedGenre}
          setAdBedGenre={studio.setAdBedGenre}
          isDraftingPitch={studio.isDraftingPitch}
          pitchNotice={studio.pitchNotice}
          onAssembleLocalPitch={studio.handleAssembleLocalPitch}
          onAiWritePitch={studio.handleAiWritePitch}
          adAudience={studio.adAudience}
          setAdAudience={studio.setAdAudience}
          adTone={studio.adTone}
          setAdTone={studio.setAdTone}
          adCta={studio.adCta}
          setAdCta={studio.setAdCta}
          adSpotLength={studio.adSpotLength}
          setAdSpotLength={studio.setAdSpotLength}
          adVoice={studio.adVoice}
          setAdVoice={studio.setAdVoice}
          adStandardsPledge={studio.adStandardsPledge}
          setAdStandardsPledge={studio.setAdStandardsPledge}
          isGeneratingCommercial={studio.isGeneratingCommercial}
          onGenerateCommercial={studio.handleGenerateCommercial}
          onSwitchToSungJingle={() => {
            studio.setAudioMode('custom-song');
            setActiveTab('bands');
          }}
        />
      )}

      {activeTab === 'holidays' && (
        <HolidayWorkspace onLoadHolidayTemplate={studio.handleLoadHolidayTemplate} />
      )}

      {activeTab === 'trending' && (
        <TrendingView
          results={studio.gen.results}
          onSelectTrend={({ bandType, prompt: trendPrompt }) => {
            studio.handleSelectBandArchetype(bandType);
            studio.setPrompt(trendPrompt);
            studio.setIsHelperOpen(false);
            setActiveTab('bands');
          }}
          onLoadHolidayTemplate={studio.handleLoadHolidayTemplate}
          onNavigateTab={(tab) => setActiveTab(tab)}
        />
      )}

      {!['listen', 'library', 'creative'].includes(activeTab) && (
        <StudioGallery
          results={studio.gen.results}
          creatorHandle={studio.creatorHandle}
          encodingVideoId={studio.encodingVideoId}
          encodingProgress={studio.encodingProgress}
          isResultPlaying={studio.isResultPlaying}
          setIsResultPlaying={studio.setIsResultPlaying}
          recordingForId={studio.recordingForId}
          communityFeed={studio.communityFeed}
          toggleExpand={studio.toggleExpand}
          updateResult={studio.updateResult}
          setHandoffNotice={studio.setHandoffNotice}
          setPublishTargetResult={studio.setPublishTargetResult}
          handleDownload={studio.handleDownload}
          handlePublishToCommunity={studio.handlePublishToCommunity}
          onDownloadVideo={studio.onDownloadVideo}
          handleToggleMicRecord={studio.handleToggleMicRecord}
          praiseBadgeById={studio.praiseBadgeById}
          setPraiseBadgeById={studio.setPraiseBadgeById}
          praiseInputById={studio.praiseInputById}
          setPraiseInputById={studio.setPraiseInputById}
          handleAddPraiseOrQuestion={studio.handleAddPraiseOrQuestion}
        />
      )}
    </>
  );
};
