import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Music2,
  SlidersHorizontal,
  Sparkles,
  Upload,
  VolumeX,
  X,
} from 'lucide-react';
import type { SpotDuration } from '../../types';
import {
  checkVideoFileSize,
  matchVideoDurationToSpotLock,
  type VideoAudioBlendMode,
} from '../utils/pitchStudio';
import { formatSpotDurationLabel } from '../utils/pitchWriter';
import {
  exportAudioAsMp3,
  exportAudioCoverVideoMp4,
  muxVideoWithStudioAudio,
  probeVideoFileMetadata,
} from '../utils/videoUtils';
import { saveVaultItem } from '../utils/libraryVault';
import { readCreatorHandle } from '../utils/creatorHandle';
import { SocialSeoPublishPanel } from './SocialSeoPublishPanel';

export interface MuxableAudioTrack {
  id: string;
  title: string;
  audioUrl: string;
  subtitle?: string;
  creatorHandle?: string;
  durationLabel?: string;
  coverImageUrl?: string | null;
  scriptOrPrompt?: string;
  genreOrPreset?: string;
  workspace?: 'music' | 'pitch';
}

interface VideoAudioMuxerProps {
  workspaceLabel: 'Social Music & Jingle Studio' | 'Marketing & Video Pitch Studio';
  activeAudio: MuxableAudioTrack | null;
  lockedDuration: SpotDuration;
  onLockDuration: (next: SpotDuration) => void;
  /** Shared video file state so a dropped clip persists across Song & Pitch studios. */
  videoFile: File | null;
  onVideoFileChange: (file: File | null) => void;
  videoDurationSec: number | null;
  onVideoDurationChange: (seconds: number | null) => void;
  blendMode: VideoAudioBlendMode;
  onBlendModeChange: (mode: VideoAudioBlendMode) => void;
}

type ExportKind = 'mp3' | 'mux-mp4' | 'cover-mp4';

const formatClock = (seconds: number): string => {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export const VideoAudioMuxer: React.FC<VideoAudioMuxerProps> = ({
  workspaceLabel,
  activeAudio,
  lockedDuration,
  onLockDuration,
  videoFile,
  onVideoFileChange,
  videoDurationSec,
  onVideoDurationChange,
  blendMode,
  onBlendModeChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [probing, setProbing] = useState(false);
  const [exportingKind, setExportingKind] = useState<ExportKind | null>(null);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportedVideo, setExportedVideo] = useState<{ blob: Blob; filename: string } | null>(null);

  const sizeReport = videoFile ? checkVideoFileSize(videoFile.size) : null;

  const handleSelectedVideo = async (file: File | null | undefined) => {
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setProbing(true);
    try {
      const meta = await probeVideoFileMetadata(file);
      onVideoFileChange(file);
      onVideoDurationChange(meta.durationSeconds);
      const snapped = matchVideoDurationToSpotLock(meta.durationSeconds);
      const snappedLabel = formatSpotDurationLabel(snapped);
      onLockDuration(snappedLabel);
      setStatusMessage(
        `Detected ${formatClock(meta.durationSeconds)} (${meta.width}×${meta.height}) — auto-locked ${workspaceLabel} target duration to ${snappedLabel}.`
      );
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not read that video file.');
    } finally {
      setProbing(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleSelectedVideo(file);
  };

  const handleClearVideo = () => {
    onVideoFileChange(null);
    onVideoDurationChange(null);
    setStatusMessage(null);
    setErrorMessage(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const runExport = async (kind: ExportKind) => {
    if (!activeAudio?.audioUrl) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setExportingKind(kind);
    setProgress(5);
    const owner = activeAudio.creatorHandle || readCreatorHandle();
    const workspace = activeAudio.workspace || (workspaceLabel === 'Marketing & Video Pitch Studio' ? 'pitch' : 'music');
    try {
      if (kind === 'mp3') {
        const res = await exportAudioAsMp3({
          audioUrl: activeAudio.audioUrl,
          title: activeAudio.title,
          onProgress: setProgress,
        });
        void saveVaultItem({
          id: `mp3-${activeAudio.id}-${Date.now()}`,
          owner,
          title: activeAudio.title,
          category: workspace === 'pitch' ? 'voiceover' : 'song',
          workspace,
          genreOrPreset: activeAudio.genreOrPreset || activeAudio.subtitle || workspaceLabel,
          durationLabel: activeAudio.durationLabel || lockedDuration,
          scriptOrPrompt: activeAudio.scriptOrPrompt || '',
          createdAt: new Date().toISOString(),
          mimeType: res.blob.type || 'audio/mpeg',
          filename: res.filename,
          sizeBytes: res.blob.size,
          coverImageUrl: activeAudio.coverImageUrl || undefined,
          blob: res.blob,
        });
        setStatusMessage(`Downloaded ${res.filename} and saved privately to your Library.`);
      } else if (kind === 'mux-mp4') {
        if (!videoFile) {
          setErrorMessage('Drop or choose an edited .mp4 clip first to merge your studio audio.');
          return;
        }
        const res = await muxVideoWithStudioAudio({
          videoFile,
          audioUrl: activeAudio.audioUrl,
          blendMode,
          title: activeAudio.title,
          onProgress: setProgress,
        });
        setExportedVideo({ blob: res.blob, filename: res.filename });
        void saveVaultItem({
          id: `mux-${activeAudio.id}-${Date.now()}`,
          owner,
          title: `${activeAudio.title} (Muxed Video)`,
          category: 'video',
          workspace,
          genreOrPreset: activeAudio.genreOrPreset || activeAudio.subtitle || workspaceLabel,
          durationLabel: activeAudio.durationLabel || lockedDuration,
          scriptOrPrompt: activeAudio.scriptOrPrompt || '',
          createdAt: new Date().toISOString(),
          mimeType: res.blob.type || 'video/mp4',
          filename: res.filename,
          sizeBytes: res.blob.size,
          coverImageUrl: activeAudio.coverImageUrl || '/images/commercial-pitch-studio.jpg',
          blob: res.blob,
        });
        setStatusMessage(
          `Exported ${res.filename} locally with -c:v copy (${
            res.usedBlendMode === 'replace' ? 'original audio muted & replaced' : 'mixed & auto-ducked ~22% under video voice'
          }) and saved to your Private Library.`
        );
      } else {
        const res = await exportAudioCoverVideoMp4({
          audioUrl: activeAudio.audioUrl,
          title: activeAudio.title,
          subtitle: activeAudio.subtitle,
          creatorHandle: activeAudio.creatorHandle,
          durationLabel: activeAudio.durationLabel || lockedDuration,
          coverImageUrl: activeAudio.coverImageUrl,
          onProgress: setProgress,
        });
        setExportedVideo({ blob: res.blob, filename: res.filename });
        void saveVaultItem({
          id: `cover-${activeAudio.id}-${Date.now()}`,
          owner,
          title: `${activeAudio.title} (Cover Video)`,
          category: 'video',
          workspace,
          genreOrPreset: activeAudio.genreOrPreset || activeAudio.subtitle || workspaceLabel,
          durationLabel: activeAudio.durationLabel || lockedDuration,
          scriptOrPrompt: activeAudio.scriptOrPrompt || '',
          createdAt: new Date().toISOString(),
          mimeType: res.blob.type || 'video/mp4',
          filename: res.filename,
          sizeBytes: res.blob.size,
          coverImageUrl: activeAudio.coverImageUrl || '/images/electric-afterglow.webp',
          blob: res.blob,
        });
        setStatusMessage(`Exported Audio Cover Video (${res.filename}) and saved to your Private Library.`);
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Export failed in this browser.');
    } finally {
      setExportingKind(null);
    }
  };

  const hasAudio = Boolean(activeAudio?.audioUrl);

  return (
    <section
      aria-label="Client-Side Video and Audio Muxer"
      data-testid="video-audio-muxer"
      className="muxer-panel"
    >
      <div className="muxer-head">
        <div>
          <span className="studio-eyebrow">CLIENT-SIDE VIDEO + AUDIO MUXER · $0 SERVER TRANSCODING</span>
          <h3>Drop Your Edited Video &amp; Export in 3 Ways</h3>
          <p className="muxer-sub">
            Drop an edited <code>.mp4</code> (phone walkthrough, CapCut cut, or Google Flow demo) to auto-lock{' '}
            <strong>30s / 45s / 60s / 90s</strong> and merge your rendered audio locally using lossless{' '}
            <code>-c:v copy</code>.
          </p>
        </div>
        {activeAudio && (
          <div className="muxer-active-track" data-testid="muxer-active-audio">
            <Music2 size={15} aria-hidden="true" />
            <span>
              Ready track: <strong>{activeAudio.title}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Dropzone + Video Metadata */}
      <div
        role="button"
        tabIndex={0}
        data-testid="video-muxer-dropzone"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`muxer-dropzone${isDragging ? ' is-dragging' : ''}${videoFile ? ' has-file' : ''}`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          className="hidden"
          data-testid="video-muxer-file-input"
          onChange={(e) => void handleSelectedVideo(e.target.files?.[0])}
        />
        {probing ? (
          <div className="muxer-drop-row">
            <Loader2 size={20} className="animate-spin" aria-hidden="true" />
            <span>Reading video duration locally in your browser…</span>
          </div>
        ) : videoFile ? (
          <div className="muxer-file-summary">
            <div className="muxer-file-meta">
              <Film size={20} aria-hidden="true" />
              <div>
                <strong>{videoFile.name}</strong>
                <span>
                  {videoDurationSec !== null ? `Runtime ${formatClock(videoDurationSec)}` : 'Video ready'}
                  {' · '}
                  {sizeReport ? `${sizeReport.sizeMb} MB` : ''}
                  {' · '}
                  Locked to <strong>{lockedDuration}</strong>
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleClearVideo();
              }}
              aria-label="Remove video file"
              className="muxer-clear-btn"
            >
              <X size={15} />
              Remove
            </button>
          </div>
        ) : (
          <div className="muxer-drop-row">
            <Upload size={20} aria-hidden="true" />
            <div>
              <strong>Drop your edited .mp4 here or click to browse</strong>
              <span>Auto-detects runtime &amp; locks 30s / 45s / 60s / 90s · Stays 100% on your device</span>
            </div>
          </div>
        )}
      </div>

      {/* Graceful ~150 MB Browser Memory Notice */}
      {sizeReport?.oversized && sizeReport.notice && (
        <div role="status" data-testid="video-size-warning" className="muxer-warning">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{sizeReport.notice}</span>
        </div>
      )}

      {/* Two Audio Blend Controls */}
      <fieldset className="muxer-blend-section">
        <legend>Audio Blend Mode (Video Stream Copied Losslessly via -c:v copy)</legend>
        <div className="muxer-blend-grid" role="group" aria-label="Video audio blend mode">
          <button
            type="button"
            data-testid="muxer-blend-replace"
            aria-pressed={blendMode === 'replace'}
            onClick={() => onBlendModeChange('replace')}
            className="muxer-blend-btn"
          >
            <div className="muxer-blend-title">
              <VolumeX size={15} aria-hidden="true" />
              <strong>Mute &amp; Replace Original Audio</strong>
            </div>
            <small>
              Ideal for replacing shaky phone walkthrough mic audio with a crisp studio voiceover or jingle.
            </small>
          </button>
          <button
            type="button"
            data-testid="muxer-blend-autoduck"
            aria-pressed={blendMode === 'auto-duck'}
            onClick={() => onBlendModeChange('auto-duck')}
            className="muxer-blend-btn"
          >
            <div className="muxer-blend-title">
              <SlidersHorizontal size={15} aria-hidden="true" />
              <strong>Mix &amp; Auto-Duck Under Video Voice</strong>
            </div>
            <small>
              Keeps your original video dialogue upfront and tucks the studio track ~22% underneath.
            </small>
          </button>
        </div>
      </fieldset>

      {/* Three Post-Generation Export Paths */}
      <div className="muxer-exports" data-testid="post-generation-exports">
        <button
          type="button"
          data-testid="export-download-mp3"
          disabled={!hasAudio || exportingKind !== null}
          onClick={() => void runExport('mp3')}
          className="muxer-export-card"
        >
          <div className="muxer-export-head">
            {exportingKind === 'mp3' ? <Loader2 size={17} className="animate-spin" /> : <Download size={17} />}
            <strong>1. Download MP3</strong>
          </div>
          <small>Clean standalone audio for websites, pitch decks, apps, or CapCut.</small>
        </button>

        <button
          type="button"
          data-testid="export-merge-video-mp4"
          disabled={!hasAudio || !videoFile || exportingKind !== null}
          onClick={() => void runExport('mux-mp4')}
          className="muxer-export-card muxer-export-primary"
        >
          <div className="muxer-export-head">
            {exportingKind === 'mux-mp4' ? <Loader2 size={17} className="animate-spin" /> : <Film size={17} />}
            <strong>2. Merge With My Video (Download MP4)</strong>
          </div>
          <small>
            {videoFile
              ? `Muxes onto ${videoFile.name} with -c:v copy (crisp original video).`
              : 'Drop an .mp4 above to unlock instant browser video merging.'}
          </small>
        </button>

        <button
          type="button"
          data-testid="export-audio-cover-video"
          disabled={!hasAudio || exportingKind !== null}
          onClick={() => void runExport('cover-mp4')}
          className="muxer-export-card"
        >
          <div className="muxer-export-head">
            {exportingKind === 'cover-mp4' ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
            <strong>3. Export &ldquo;Audio Cover Video&rdquo;</strong>
          </div>
          <small>TikTok Sound Seeder: pairs your MP3 with a clean static vertical title card MP4.</small>
        </button>
      </div>

      {exportingKind && (
        <div className="muxer-progress" role="status" aria-live="polite">
          <div className="muxer-progress-track">
            <div className="muxer-progress-fill" style={{ width: `${Math.max(8, progress)}%` }} />
          </div>
          <span>
            {exportingKind === 'mp3'
              ? `Encoding crisp MP3… ${progress}%`
              : exportingKind === 'mux-mp4'
                ? `Muxing MP4 locally (-c:v copy)… ${progress}%`
                : `Building Audio Cover Video MP4… ${progress}%`}
          </span>
        </div>
      )}

      {statusMessage && (
        <p role="status" data-testid="muxer-status" className="muxer-status">
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>{statusMessage}</span>
        </p>
      )}

      {errorMessage && (
        <p role="alert" data-testid="muxer-error" className="muxer-error">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}

      <SocialSeoPublishPanel
        workspace={activeAudio?.workspace || (workspaceLabel === 'Marketing & Video Pitch Studio' ? 'pitch' : 'music')}
        trackId={activeAudio?.id}
        title={activeAudio?.title || (workspaceLabel === 'Marketing & Video Pitch Studio' ? 'Marketing Video Pitch' : 'Social Music Track')}
        scriptOrPrompt={activeAudio?.scriptOrPrompt || activeAudio?.subtitle || ''}
        genreOrPreset={activeAudio?.genreOrPreset || activeAudio?.subtitle || ''}
        durationLabel={activeAudio?.durationLabel || lockedDuration}
        creatorHandle={activeAudio?.creatorHandle}
        hasMergedVideo={Boolean(videoFile || exportedVideo)}
        exportedVideoBlob={exportedVideo?.blob ?? null}
        exportedVideoFilename={exportedVideo?.filename ?? null}
        onDownloadAudio={hasAudio ? () => void runExport('mp3') : undefined}
        onDownloadVideo={hasAudio ? () => void runExport(videoFile ? 'mux-mp4' : 'cover-mp4') : undefined}
      />
    </section>
  );
};
