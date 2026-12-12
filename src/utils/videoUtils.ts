import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";
import { SongResult } from "../../types";
import { parseTimedLyrics } from "./lyricsUtils";
import {
  buildFfmpegCoverVideoArgs,
  buildFfmpegMuxArgs,
  type VideoAudioBlendMode,
} from "./pitchStudio";

let ffmpegSingleton: FFmpeg | null = null;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;

function sanitizeDownloadBase(name: string | null | undefined, fallback = "TellThemStudio"): string {
  const cleaned = String(name || "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

/**
 * Loads the single-threaded @ffmpeg/core WASM engine from same-origin `/ffmpeg/*`.
 * Single-threaded WASM runs inside standard browser iframes with zero COOP/COEP headers.
 */
export async function getFfmpegEngine(onProgress?: (percent: number) => void): Promise<FFmpeg> {
  if (ffmpegSingleton?.loaded) {
    return ffmpegSingleton;
  }
  if (!ffmpegLoadPromise) {
    ffmpegLoadPromise = (async () => {
      const ffmpeg = new FFmpeg();
      await ffmpeg.load({
        coreURL: "/ffmpeg/ffmpeg-core.js",
        wasmURL: "/ffmpeg/ffmpeg-core.wasm",
      });
      ffmpegSingleton = ffmpeg;
      return ffmpeg;
    })().catch((err) => {
      ffmpegLoadPromise = null;
      throw err;
    });
  }
  const instance = await ffmpegLoadPromise;
  if (onProgress) onProgress(12);
  return instance;
}

/** Probes exact duration and dimensions of a user-selected video file locally in the browser. */
export async function probeVideoFileMetadata(file: File): Promise<{
  durationSeconds: number;
  width: number;
  height: number;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.muted = true;
      const timer = setTimeout(() => {
        reject(new Error("Could not read video metadata in time."));
      }, 15_000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve({
          durationSeconds: Number.isFinite(video.duration) ? video.duration : 30,
          width: video.videoWidth || 1080,
          height: video.videoHeight || 1920,
        });
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Unsupported or unreadable video file. Use an .mp4, .mov, or .webm clip."));
      };
      video.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function fetchAudioPayload(audioUrl: string): Promise<{ bytes: Uint8Array; ext: string; mime: string }> {
  const res = await fetch(audioUrl);
  if (!res.ok) throw new Error("Could not read generated studio audio.");
  const blob = await res.blob();
  const mime = (blob.type || "").toLowerCase();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (mime.includes("mpeg") || mime.includes("mp3") || audioUrl.toLowerCase().endsWith(".mp3")) {
    return { bytes, ext: "mp3", mime: "audio/mpeg" };
  }
  if (mime.includes("webm")) return { bytes, ext: "webm", mime };
  if (mime.includes("mp4") || mime.includes("aac")) return { bytes, ext: "m4a", mime };
  return { bytes, ext: "wav", mime: mime || "audio/wav" };
}

/**
 * Post-Generation Export Path 1: Download MP3.
 * If the rendered track is already MP3 (e.g. ElevenLabs output), downloads instantaneously.
 * Otherwise converts WAV/audio to crisp 192kbps MP3 locally in the browser via ffmpeg.wasm.
 */
export async function exportAudioAsMp3(params: {
  audioUrl: string;
  title: string;
  onProgress?: (percent: number) => void;
}): Promise<{ filename: string; format: "mp3" | "wav"; blob: Blob }> {
  const { audioUrl, title, onProgress } = params;
  const base = sanitizeDownloadBase(title, "TellThemStudio_Audio");
  onProgress?.(10);

  const payload = await fetchAudioPayload(audioUrl);
  if (payload.ext === "mp3") {
    const filename = `${base}.mp3`;
    const copy = new Uint8Array(payload.bytes.byteLength);
    copy.set(payload.bytes);
    const blob = new Blob([copy.buffer], { type: "audio/mpeg" });
    triggerBlobDownload(blob, filename);
    onProgress?.(100);
    return { filename, format: "mp3", blob };
  }

  try {
    const ffmpeg = await getFfmpegEngine(onProgress);
    const onFfmpegProgress = ({ progress }: { progress: number }) => {
      const pct = Math.max(15, Math.min(96, Math.round(15 + progress * 80)));
      onProgress?.(pct);
    };
    ffmpeg.on("progress", onFfmpegProgress);
    const inName = `in_${Date.now()}.${payload.ext}`;
    const outName = `out_${Date.now()}.mp3`;
    try {
      await ffmpeg.writeFile(inName, payload.bytes);
      await ffmpeg.exec(["-i", inName, "-vn", "-c:a", "libmp3lame", "-b:a", "192k", outName]);
      const data = await ffmpeg.readFile(outName);
      const raw = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      const filename = `${base}.mp3`;
      const blob = new Blob([copy.buffer], { type: "audio/mpeg" });
      triggerBlobDownload(blob, filename);
      onProgress?.(100);
      return { filename, format: "mp3", blob };
    } finally {
      ffmpeg.off("progress", onFfmpegProgress);
      await ffmpeg.deleteFile(inName).catch(() => {});
      await ffmpeg.deleteFile(outName).catch(() => {});
    }
  } catch {
    // Graceful fallback if WASM fails to initialize in a restricted browser
    const filename = `${base}.wav`;
    const copy = new Uint8Array(payload.bytes.byteLength);
    copy.set(payload.bytes);
    const blob = new Blob([copy.buffer], { type: payload.mime });
    triggerBlobDownload(blob, filename);
    onProgress?.(100);
    return { filename, format: "wav", blob };
  }
}

/**
 * Post-Generation Export Path 2: Merge With My Video (Download MP4).
 * Client-side browser muxing with `-c:v copy` (lossless video stream copy, $0 server transcoding cost).
 * Supports both "Mute & Replace Original Audio" and "Mix & Auto-Duck Under Video Voice" (~22% music bed).
 */
export async function muxVideoWithStudioAudio(params: {
  videoFile: File;
  audioUrl: string;
  blendMode: VideoAudioBlendMode;
  title: string;
  bedVolume?: number;
  onProgress?: (percent: number) => void;
}): Promise<{ filename: string; usedBlendMode: VideoAudioBlendMode; blob: Blob }> {
  const { videoFile, audioUrl, blendMode, title, bedVolume = 0.22, onProgress } = params;
  onProgress?.(6);
  const ffmpeg = await getFfmpegEngine(onProgress);
  const audioPayload = await fetchAudioPayload(audioUrl);
  const stamp = Date.now();
  const videoExt = (videoFile.name.split(".").pop() || "mp4").replace(/[^a-z0-9]/gi, "").toLowerCase() || "mp4";
  const videoIn = `vid_${stamp}.${videoExt}`;
  const audioIn = `aud_${stamp}.${audioPayload.ext}`;
  const outName = `mux_${stamp}.mp4`;

  const onFfmpegProgress = ({ progress }: { progress: number }) => {
    const pct = Math.max(20, Math.min(96, Math.round(20 + progress * 75)));
    onProgress?.(pct);
  };
  ffmpeg.on("progress", onFfmpegProgress);

  try {
    onProgress?.(18);
    await ffmpeg.writeFile(videoIn, await fetchFile(videoFile));
    await ffmpeg.writeFile(audioIn, audioPayload.bytes);

    let effectiveMode: VideoAudioBlendMode = blendMode;
    const primaryArgs = buildFfmpegMuxArgs({
      videoInputName: videoIn,
      audioInputName: audioIn,
      outputName: outName,
      blendMode,
      bedVolume,
    });

    const exitCode = await ffmpeg.exec(primaryArgs);
    if (exitCode !== 0 && blendMode === "auto-duck") {
      // Uploaded video may have no original audio stream; cleanly fall back to Mute & Replace with -c:v copy.
      effectiveMode = "replace";
      const fallbackArgs = buildFfmpegMuxArgs({
        videoInputName: videoIn,
        audioInputName: audioIn,
        outputName: outName,
        blendMode: "replace",
      });
      const fallbackCode = await ffmpeg.exec(fallbackArgs);
      if (fallbackCode !== 0) {
        throw new Error("Browser video muxing could not complete for this clip. Try standard H.264 MP4 footage.");
      }
    } else if (exitCode !== 0) {
      throw new Error("Browser video muxing could not complete for this clip. Try standard H.264 MP4 footage.");
    }

    const outData = await ffmpeg.readFile(outName);
    const raw = outData instanceof Uint8Array ? outData : new TextEncoder().encode(String(outData));
    if (!raw.byteLength) {
      throw new Error("Muxer returned an empty MP4 file.");
    }
    const copy = new Uint8Array(raw.byteLength);
    copy.set(raw);
    const filename = `${sanitizeDownloadBase(title, "TellThemStudio")}_${effectiveMode === "replace" ? "StudioMix" : "AutoDucked"}.mp4`;
    const blob = new Blob([copy.buffer], { type: "video/mp4" });
    triggerBlobDownload(blob, filename);
    onProgress?.(100);
    return { filename, usedBlendMode: effectiveMode, blob };
  } finally {
    ffmpeg.off("progress", onFfmpegProgress);
    await ffmpeg.deleteFile(videoIn).catch(() => {});
    await ffmpeg.deleteFile(audioIn).catch(() => {});
    await ffmpeg.deleteFile(outName).catch(() => {});
  }
}

/** Draws a crisp 1080x1920 vertical static title card PNG for the "Audio Cover Video" TikTok Sound Seeder. */
async function renderStaticCoverCardPng(params: {
  title: string;
  subtitle?: string;
  creatorHandle?: string;
  durationLabel?: string;
  coverImageUrl?: string | null;
}): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D rendering is unavailable.");

  // Deep studio midnight gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
  bg.addColorStop(0, "#15112a");
  bg.addColorStop(0.5, "#0d1422");
  bg.addColorStop(1, "#1e1638");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1920);

  // Subtle violet radial glow behind artwork
  const glow = ctx.createRadialGradient(540, 740, 60, 540, 740, 520);
  glow.addColorStop(0, "rgba(172, 106, 255, 0.34)");
  glow.addColorStop(1, "rgba(13, 20, 34, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1920);

  // Top studio eyebrow + duration badge
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(110, 140, 860, 76);
  ctx.fillStyle = "#d4b8ff";
  ctx.font = "700 26px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("TELL THEM STUDIO", 146, 188);
  ctx.fillStyle = "#f6f1ed";
  ctx.textAlign = "right";
  ctx.fillText(params.durationLabel || "AUDIO COVER", 934, 188);

  // Center square artwork frame (optional cover image or clean studio disc card)
  const artX = 140;
  const artY = 300;
  const artSize = 800;
  ctx.fillStyle = "#182236";
  ctx.fillRect(artX, artY, artSize, artSize);

  if (params.coverImageUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Cover load skipped"));
        el.src = params.coverImageUrl!;
      });
      ctx.drawImage(img, artX, artY, artSize, artSize);
    } catch {
      // Fall back to geometric waveform motif below
    }
  }

  // Stylized static studio waveform bars along the bottom of the cover frame
  const barCount = 36;
  const barWidth = 14;
  const barGap = 8;
  const startX = artX + Math.floor((artSize - barCount * (barWidth + barGap)) / 2);
  for (let i = 0; i < barCount; i++) {
    const h = 28 + Math.round(Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.23)) * 110);
    ctx.fillStyle = i % 3 === 0 ? "#ac6aff" : "#f3a7b6";
    ctx.fillRect(startX + i * (barWidth + barGap), artY + artSize - 32 - h, barWidth, h);
  }

  // Crisp border around artwork
  ctx.strokeStyle = "rgba(198, 137, 246, 0.65)";
  ctx.lineWidth = 4;
  ctx.strokeRect(artX, artY, artSize, artSize);

  // Wrapped title text
  const wrapText = (text: string, maxWidth: number, maxLines: number): string[] => {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && ctx.measureText(candidate).width > maxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines.slice(0, maxLines);
  };

  ctx.textAlign = "left";
  ctx.fillStyle = "#f6f1ed";
  ctx.font = "800 62px system-ui, -apple-system, sans-serif";
  const titleLines = wrapText(params.title || "Original Studio Audio", 840, 3);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, 120, 1230 + idx * 78);
  });

  // Subtitle & Creator Handle
  const subtitleY = 1230 + titleLines.length * 78 + 26;
  if (params.subtitle) {
    ctx.fillStyle = "#b6bfd5";
    ctx.font = "500 34px system-ui, -apple-system, sans-serif";
    wrapText(params.subtitle, 840, 2).forEach((line, idx) => {
      ctx.fillText(line, 120, subtitleY + idx * 46);
    });
  }

  ctx.fillStyle = "#c9a4ff";
  ctx.font = "600 32px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(params.creatorHandle || "@studio_creator", 120, 1735);

  ctx.fillStyle = "rgba(182, 191, 213, 0.72)";
  ctx.font = "500 26px system-ui, -apple-system, sans-serif";
  ctx.fillText("Sound Seeder · Ready for TikTok, Reels & Shorts", 120, 1790);

  const pngBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not render cover card PNG."))), "image/png");
  });
  return new Uint8Array(await pngBlob.arrayBuffer());
}

/**
 * Post-Generation Export Path 3: Export "Audio Cover Video" (TikTok Sound Seeder).
 * Pairs the rendered MP3/WAV with a clean static vertical title card graphic into a lightweight `.mp4` in seconds.
 */
export async function exportAudioCoverVideoMp4(params: {
  audioUrl: string;
  title: string;
  subtitle?: string;
  creatorHandle?: string;
  durationLabel?: string;
  coverImageUrl?: string | null;
  onProgress?: (percent: number) => void;
}): Promise<{ filename: string; blob: Blob }> {
  const { audioUrl, title, subtitle, creatorHandle, durationLabel, coverImageUrl, onProgress } = params;
  onProgress?.(8);
  const [ffmpeg, audioPayload, coverPng] = await Promise.all([
    getFfmpegEngine(onProgress),
    fetchAudioPayload(audioUrl),
    renderStaticCoverCardPng({ title, subtitle, creatorHandle, durationLabel, coverImageUrl }),
  ]);

  const stamp = Date.now();
  const imgName = `card_${stamp}.png`;
  const audName = `aud_${stamp}.${audioPayload.ext}`;
  const outName = `cover_${stamp}.mp4`;

  const onFfmpegProgress = ({ progress }: { progress: number }) => {
    const pct = Math.max(22, Math.min(96, Math.round(22 + progress * 74)));
    onProgress?.(pct);
  };
  ffmpeg.on("progress", onFfmpegProgress);

  try {
    onProgress?.(20);
    await ffmpeg.writeFile(imgName, coverPng);
    await ffmpeg.writeFile(audName, audioPayload.bytes);
    const args = buildFfmpegCoverVideoArgs({
      imageInputName: imgName,
      audioInputName: audName,
      outputName: outName,
    });
    const code = await ffmpeg.exec(args);
    if (code !== 0) {
      throw new Error("Could not encode Audio Cover Video MP4 in this browser.");
    }
    const outData = await ffmpeg.readFile(outName);
    const raw = outData instanceof Uint8Array ? outData : new TextEncoder().encode(String(outData));
    if (!raw.byteLength) {
      throw new Error("Cover video encoder returned an empty file.");
    }
    const copy = new Uint8Array(raw.byteLength);
    copy.set(raw);
    const filename = `${sanitizeDownloadBase(title, "TellThemStudio")}_AudioCover.mp4`;
    const blob = new Blob([copy.buffer], { type: "video/mp4" });
    triggerBlobDownload(blob, filename);
    onProgress?.(100);
    return { filename, blob };
  } finally {
    ffmpeg.off("progress", onFfmpegProgress);
    await ffmpeg.deleteFile(imgName).catch(() => {});
    await ffmpeg.deleteFile(audName).catch(() => {});
    await ffmpeg.deleteFile(outName).catch(() => {});
  }
}

/** Real-time cover-art/spectrum WebM export. Not a generative animation service. */
export async function handleDownloadVideo(
  result: SongResult,
  withLyrics: boolean,
  onProgress: (progress: number) => void,
  onComplete: () => void,
  disclosure = result.originType || "Studio audio",
): Promise<void> {
  let audio: HTMLAudioElement | undefined, context: AudioContext | undefined;
  let stream: MediaStream | undefined, recorder: MediaRecorder | undefined;
  let frame = 0,
    timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!result.audioUrl || !result.coverImageUrl)
      throw new Error("Audio and cover art are required.");
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream)
      throw new Error("Video recording is not supported by this browser.");
    const mimeType = [
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp9,opus",
      "video/webm",
    ].find((t) => MediaRecorder.isTypeSupported(t));
    if (!mimeType)
      throw new Error("WebM export is not supported by this browser.");
    audio = new Audio();
    audio.crossOrigin = "anonymous";
    const loaded = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Audio loading timed out.")),
        15000,
      );
      audio!.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      audio!.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Could not decode this audio."));
      };
    });
    audio.src = result.audioUrl;
    await loaded;
    if (
      !Number.isFinite(audio.duration) ||
      audio.duration <= 0 ||
      audio.duration > 600
    )
      throw new Error("Use finite audio up to ten minutes.");
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Cover loading timed out.")),
        15000,
      );
      img.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      img.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Could not load cover art."));
      };
      img.src = result.coverImageUrl!;
    });
    const canvas = document.createElement("canvas");
    canvas.width = withLyrics ? 1280 : 720;
    canvas.height = 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas rendering is unavailable.");
    context = new AudioContext();
    await context.resume();
    const source = context.createMediaElementSource(audio),
      analyser = context.createAnalyser();
    analyser.fftSize = 256;
    const destination = context.createMediaStreamDestination();
    source.connect(analyser);
    analyser.connect(destination);
    const visual = canvas.captureStream(30);
    stream = new MediaStream([
      ...visual.getVideoTracks(),
      ...destination.stream.getAudioTracks(),
    ]);
    recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    let timed = withLyrics ? parseTimedLyrics(result.lyrics || "") : [];
    // Plain lyrics are distributed approximately, rather than falsely claiming word alignment.
    if (withLyrics && !timed.length) {
      const lines = (result.lyrics || "")
        .split("\n")
        .filter((l) => l.trim() && !/^\[.*\]$/.test(l.trim()));
      timed = lines.map((text, i) => ({
        text,
        time: (i * audio!.duration) / lines.length,
      }));
    }
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const wrap = (text: string, width: number) => {
      const lines: string[] = [];
      let line = "";
      for (const word of text.split(/\s+/)) {
        if (line && ctx.measureText(`${line} ${word}`).width > width) {
          lines.push(line);
          line = word;
        } else line += `${line ? " " : ""}${word}`;
      }
      if (line) lines.push(line);
      return lines.slice(0, 6);
    };
    const draw = () => {
      ctx.fillStyle = "#172923";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, 720, 720);
      ctx.fillStyle = "#0004";
      ctx.fillRect(0, 0, 720, 720);
      analyser.getByteFrequencyData(bins);
      ctx.fillStyle = "#ecbfb3";
      for (let i = 0; i < 64; i++) {
        const height = (bins[i] / 255) * 160;
        ctx.fillRect(i * 11.25, 720 - height, 8, height);
      }
      ctx.fillStyle = "#000a";
      ctx.fillRect(18, 18, 684, 48);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.font = "bold 15px sans-serif";
      ctx.fillText(
        `${disclosure} · ${result.creatorHandle || "@studio_creator"}`,
        32,
        48,
        652,
      );
      ctx.font = "bold 28px sans-serif";
      ctx.fillText(result.title || "Studio creation", 32, 640, 650);
      if (withLyrics) {
        const current = [...timed]
          .reverse()
          .find((l) => audio!.currentTime >= l.time);
        ctx.font = "bold 30px sans-serif";
        ctx.textAlign = "center";
        const lines = wrap(current?.text || "", 490);
        lines.forEach((line, i) =>
          ctx.fillText(line, 1000, 340 + (i - lines.length / 2) * 45),
        );
      }
      onProgress(Math.min(100, (audio!.currentTime / audio!.duration) * 100));
      frame = requestAnimationFrame(draw);
    };
    draw();
    await new Promise<void>((resolve, reject) => {
      recorder!.onerror = () => reject(new Error("Video encoder failed."));
      recorder!.onstop = () => resolve();
      audio!.onended = () => {
        if (recorder!.state !== "inactive") recorder!.stop();
      };
      audio!.onerror = () => reject(new Error("Audio playback failed."));
      timeout = setTimeout(
        () =>
          reject(
            new Error("Export timed out. Keep this page open and try again."),
          ),
        (audio!.duration + 30) * 1000,
      );
      recorder!.start(1000);
      audio!.play().catch(reject);
    });
    if (!chunks.length) throw new Error("The encoder returned no video.");
    const url = URL.createObjectURL(new Blob(chunks, { type: mimeType }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${result.title || "Studio"}_${withLyrics ? "Lyrics" : "Spectrum"}.webm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onProgress(100);
  } finally {
    if (timeout) clearTimeout(timeout);
    cancelAnimationFrame(frame);
    audio?.pause();
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream?.getTracks().forEach((t) => t.stop());
    if (context && context.state !== "closed") await context.close();
    onComplete();
  }
}
