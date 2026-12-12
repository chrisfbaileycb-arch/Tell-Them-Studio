import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { CommunityFeedItem } from '../../types';
import { createStudioCoverSvg } from '../../constants';

export interface PersistentAudioBarProps {
  track: CommunityFeedItem | null;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onClose: () => void;
  onTimeUpdate: (time: number) => void;
  onDurationChange: (duration: number) => void;
  onPlayStateChange: (playing: boolean) => void;
}

const PLAYBACK_SPEEDS: { label: string; value: number }[] = [
  { label: '0.75x', value: 0.75 },
  { label: '1x', value: 1 },
  { label: '1.25x', value: 1.25 },
  { label: '1.5x', value: 1.5 },
  { label: '2x', value: 2 },
];

const formatTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

export const PersistentAudioBar: React.FC<PersistentAudioBarProps> = ({
  track,
  audioRef,
  isPlaying,
  currentTime,
  duration,
  onTogglePlay,
  onSeek,
  onClose,
  onTimeUpdate,
  onDurationChange,
  onPlayStateChange,
}) => {
  const [muted, setMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<number>(0);
  const currentLevelsRef = useRef<number[]>(new Array(24).fill(0.16));

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, track?.id, audioRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !track) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const bars = 24;

    const renderFrame = () => {
      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const width = canvas.clientWidth || 128;
      const height = canvas.clientHeight || 28;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const gap = 2.5;
      const barWidth = Math.max(2, (width - gap * (bars - 1)) / bars);
      const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

      if (isPlaying && !muted) {
        phaseRef.current += 0.14 * playbackSpeed;
      }

      const gradient = ctx.createLinearGradient(0, height, 0, 0);
      gradient.addColorStop(0, '#7c3aed');
      gradient.addColorStop(0.6, '#a855f7');
      gradient.addColorStop(1, '#f472b6');

      for (let i = 0; i < bars; i++) {
        const centerWeight = 1 - Math.abs((i - (bars - 1) / 2) / ((bars - 1) / 2)) * 0.45;
        let targetLevel = 0.16;

        if (isPlaying && !muted) {
          const waveA = Math.sin(phaseRef.current + i * 0.55) * 0.28;
          const waveB = Math.cos(phaseRef.current * 1.45 - i * 0.35) * 0.22;
          targetLevel = Math.max(0.18, Math.min(0.96, (0.55 + waveA + waveB) * centerWeight));
        } else {
          targetLevel = Math.max(0.12, (0.16 + Math.sin(i * 0.5) * 0.05) * centerWeight);
        }

        const prev = currentLevelsRef.current[i] ?? 0.16;
        const next = prev + (targetLevel - prev) * (isPlaying ? 0.32 : 0.18);
        currentLevelsRef.current[i] = next;

        const barHeight = Math.max(4, next * (height - 4));
        const x = i * (barWidth + gap);
        const y = (height - barHeight) / 2;
        const isPlayedPortion = i / bars <= progressRatio;
        ctx.fillStyle = isPlaying
          ? gradient
          : isPlayedPortion
            ? '#7c3aed'
            : 'rgba(148, 163, 184, 0.45)';

        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barWidth, barHeight, 2);
        } else {
          ctx.rect(x, y, barWidth, barHeight);
        }
        ctx.fill();
      }
      ctx.restore();

      if (isPlaying && !reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    if (isPlaying && !reducedMotion) {
      rafId = window.requestAnimationFrame(renderFrame);
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, muted, currentTime, duration, track, playbackSpeed]);

  if (!track) return null;

  return (
    <aside
      aria-label="Persistent Studio Player"
      data-testid="persistent-community-player"
      className="fixed bottom-0 inset-x-0 z-50 border-t px-4 sm:px-6 py-3"
    >
      <audio
        ref={audioRef}
        src={track.audioUrl}
        muted={muted}
        preload="metadata"
        onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = playbackSpeed;
          onDurationChange(e.currentTarget.duration);
        }}
        onDurationChange={(e) => onDurationChange(e.currentTarget.duration)}
        onPlay={(e) => {
          e.currentTarget.playbackRate = playbackSpeed;
          onPlayStateChange(true);
          document.querySelectorAll('audio').forEach((a) => {
            if (a !== e.currentTarget) a.pause();
          });
        }}
        onPause={() => onPlayStateChange(false)}
        onEnded={() => onPlayStateChange(false)}
      />

      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-3 min-w-0 w-full sm:w-64 sm:flex-initial">
          <img
            src={
              track.coverImageUrl ||
              createStudioCoverSvg('#1e1b4b', '#7f1d1d', '#f59e0b', 'band')
            }
            alt={track.title}
            className="w-11 h-11 rounded-xl object-cover border border-gray-200 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
              <span className="font-mono font-semibold text-blue-600 truncate">
                {track.creatorHandle}
              </span>
              <span aria-hidden="true">·</span>
              <span className="uppercase font-semibold shrink-0">{track.genre}</span>
            </div>
            <div className="text-sm font-bold text-gray-900 truncate" title={track.title}>
              {track.title}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0 w-full sm:w-auto max-w-2xl">
          <button
            type="button"
            aria-label={isPlaying ? `Pause ${track.title} in player` : `Play ${track.title} in player`}
            onClick={onTogglePlay}
            className="w-10 h-10 rounded-full bg-gray-900 text-white flex items-center justify-center shrink-0"
          >
            {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
          </button>

          <div
            role="img"
            aria-label={isPlaying ? `Audio visualizer animating for ${track.title}` : `Audio visualizer paused for ${track.title}`}
            data-testid="community-audio-visualizer"
            data-playing={isPlaying && !muted ? 'true' : 'false'}
            className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-gray-100 border border-gray-200 shrink-0"
          >
            <canvas ref={canvasRef} aria-hidden="true" className="w-28 sm:w-36 h-7 block" />
          </div>

          <span className="text-xs font-mono tabular-nums text-gray-600 shrink-0">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Persistent player scrubber"
            min={0}
            max={Math.max(1, duration || 8)}
            step={0.1}
            value={Math.min(currentTime, Math.max(1, duration || 8))}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="w-full accent-purple-500 cursor-pointer"
          />
          <span className="text-xs font-mono tabular-nums text-gray-600 shrink-0">
            {duration > 0 ? formatTime(duration) : track.durationLabel || '0:30'}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 w-full sm:w-auto shrink-0">
          <div
            role="group"
            aria-label="Playback speed"
            data-testid="playback-speed-controls"
            className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-gray-100 border border-gray-200"
          >
            {PLAYBACK_SPEEDS.map((s) => {
              const active = playbackSpeed === s.value;
              return (
                <button
                  key={s.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPlaybackSpeed(s.value)}
                  className={`px-1.5 sm:px-2 py-1 rounded-lg text-[11px] sm:text-xs font-mono tabular-nums font-semibold transition-colors ${
                    active ? 'bg-gray-900 text-white' : 'text-gray-600'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label={muted ? 'Unmute player' : 'Mute player'}
            onClick={() => setMuted(!muted)}
            className="p-2 rounded-xl bg-gray-100 text-gray-700"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            type="button"
            aria-label="Close persistent player"
            onClick={onClose}
            className="p-2 rounded-xl bg-gray-100 text-gray-700"
          >
            <X size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
};
