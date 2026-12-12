import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Hash,
  Link2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  SEO_TAG_SLOT_LABELS,
  addHashtag,
  clearAllHashtags,
  formatCaptionAndTags,
  generateSeoCaptionPack,
  removeHashtag,
  type SeoPackResult,
  type SocialPublishPlatform,
  type StudioSourceKind,
} from '../utils/seoPack';
import { copyTextWithFallback } from '../utils/shareUtils';

type OAuthPlatformId = 'youtube' | 'tiktok' | 'instagram';

interface PlatformStatusInfo {
  platform: OAuthPlatformId;
  name: string;
  shortLabel: string;
  scope: string;
  configured: boolean;
  connected: boolean;
  expiresAt: string | null;
  accountLabel: string | null;
  eligibilityNote: string;
}

export interface SocialSeoPublishPanelProps {
  workspace: StudioSourceKind;
  trackId?: string;
  title: string;
  scriptOrPrompt?: string;
  genreOrPreset?: string;
  durationLabel?: string;
  creatorHandle?: string;
  hasMergedVideo?: boolean;
  /** Latest client-exported MP4 blob (from VideoAudioMuxer) for direct YouTube upload or instant re-download. */
  exportedVideoBlob?: Blob | null;
  exportedVideoFilename?: string | null;
  /** Optional callbacks wired to the host studio's direct download buttons. */
  onDownloadAudio?: () => void;
  onDownloadVideo?: () => void;
  /** Compact variant used inside modals or library cards. */
  compact?: boolean;
}

const PLATFORM_TABS: { id: SocialPublishPlatform; label: string; badge: string }[] = [
  { id: 'youtube', label: 'YouTube Shorts', badge: 'Data API v3 · Embed-Ready' },
  { id: 'tiktok', label: 'TikTok', badge: 'Login Kit + Content API' },
  { id: 'instagram', label: 'Instagram Reels', badge: 'Graph API (Creator/Biz)' },
  { id: 'embed', label: 'Website Embed', badge: 'Clean No-Watermark Copy' },
];

const DEFAULT_PLATFORM_STATUS: Record<OAuthPlatformId, PlatformStatusInfo> = {
  youtube: {
    platform: 'youtube',
    name: 'YouTube / YouTube Shorts',
    shortLabel: 'YouTube',
    scope: 'https://www.googleapis.com/auth/youtube.upload',
    configured: false,
    connected: false,
    expiresAt: null,
    accountLabel: null,
    eligibilityNote: 'Upload straight to YouTube Shorts or host unlisted/public videos to embed on your own website.',
  },
  tiktok: {
    platform: 'tiktok',
    name: 'TikTok',
    shortLabel: 'TikTok',
    scope: 'user.info.basic,video.publish',
    configured: false,
    connected: false,
    expiresAt: null,
    accountLabel: null,
    eligibilityNote: 'TikTok Login Kit + Content Posting API. If an account is pending API audit, falls back to Download MP4 + Copy Caption.',
  },
  instagram: {
    platform: 'instagram',
    name: 'Instagram Reels',
    shortLabel: 'Instagram',
    scope: 'instagram_basic,instagram_content_publish,pages_show_list',
    configured: false,
    connected: false,
    expiresAt: null,
    accountLabel: null,
    eligibilityNote: 'Instagram Graph API supports Reels publishing for Creator and Business accounts linked to a Facebook Page.',
  },
};

function isOAuthPlatform(p: SocialPublishPlatform): p is OAuthPlatformId {
  return p === 'youtube' || p === 'tiktok' || p === 'instagram';
}

function indexPlatformStatuses(
  raw: PlatformStatusInfo[] | Record<OAuthPlatformId, PlatformStatusInfo> | undefined
): Record<OAuthPlatformId, PlatformStatusInfo> {
  if (!raw) return DEFAULT_PLATFORM_STATUS;
  if (Array.isArray(raw)) {
    const mapped: Record<OAuthPlatformId, PlatformStatusInfo> = { ...DEFAULT_PLATFORM_STATUS };
    for (const item of raw) {
      if (item && isOAuthPlatform(item.platform)) {
        mapped[item.platform] = item;
      }
    }
    return mapped;
  }
  return { ...DEFAULT_PLATFORM_STATUS, ...raw };
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function triggerLocalBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

export const SocialSeoPublishPanel: React.FC<SocialSeoPublishPanelProps> = ({
  workspace,
  trackId,
  title,
  scriptOrPrompt = '',
  genreOrPreset = '',
  durationLabel = '30s',
  creatorHandle,
  hasMergedVideo = false,
  exportedVideoBlob = null,
  exportedVideoFilename = null,
  onDownloadAudio,
  onDownloadVideo,
  compact = false,
}) => {
  const [platform, setPlatform] = useState<SocialPublishPlatform>('youtube');
  const [editableTitle, setEditableTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [privacyStatus, setPrivacyStatus] = useState<'unlisted' | 'public' | 'private'>('unlisted');
  const [regenerating, setRegenerating] = useState(false);
  const [copiedState, setCopiedState] = useState<'idle' | 'copied'>('idle');
  const [statuses, setStatuses] = useState<Record<OAuthPlatformId, PlatformStatusInfo>>(DEFAULT_PLATFORM_STATUS);
  const [connectingPlatform, setConnectingPlatform] = useState<OAuthPlatformId | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [publishedLink, setPublishedLink] = useState<{ url: string; embedUrl?: string } | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const buildLocalPack = useCallback(
    (targetPlatform: SocialPublishPlatform): SeoPackResult =>
      generateSeoCaptionPack({
        title: title || (workspace === 'pitch' ? 'Studio Video Pitch' : 'Original Studio Track'),
        scriptOrPrompt,
        genreOrPreset,
        workspace,
        platform: targetPlatform,
        durationLabel,
        hasMergedVideo: hasMergedVideo || Boolean(exportedVideoBlob),
        creatorHandle,
      }),
    [title, scriptOrPrompt, genreOrPreset, workspace, durationLabel, hasMergedVideo, exportedVideoBlob, creatorHandle]
  );

  // Auto-generate caption & 5-tag pack whenever track context or platform changes (0 generations).
  const contextKey = `${workspace}|${trackId || ''}|${title}|${genreOrPreset}|${durationLabel}|${platform}|${hasMergedVideo || Boolean(exportedVideoBlob)}`;
  useEffect(() => {
    const pack = buildLocalPack(platform);
    setEditableTitle(pack.title);
    setCaption(pack.caption);
    setTags(pack.tags);
    setPublishedLink(null);
  }, [contextKey, buildLocalPack, platform]);

  const refreshOAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/social-oauth/status', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        platforms?: PlatformStatusInfo[] | Record<OAuthPlatformId, PlatformStatusInfo>;
      };
      if (data.platforms) {
        setStatuses(indexPlatformStatuses(data.platforms));
      }
    } catch {
      // Offline / dev fallback keeps default status safely.
    }
  }, []);

  useEffect(() => {
    void refreshOAuthStatus();
  }, [refreshOAuthStatus]);

  // Strict origin & source validation for OAuth popup completion callback.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as {
        type?: string;
        platform?: OAuthPlatformId;
        ok?: boolean;
        error?: string | null;
      };
      if (!data || data.type !== 'TELLTHEM_SOCIAL_OAUTH_RESULT') return;
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      popupRef.current = null;
      setConnectingPlatform(null);
      if (data.ok) {
        setOauthNotice(
          `Connected ${data.platform ? DEFAULT_PLATFORM_STATUS[data.platform]?.name : 'account'} for this browser session only (stored in memory, never saved to disk).`
        );
        void refreshOAuthStatus();
      } else {
        setOauthNotice(
          data.error
            ? `OAuth connection did not finish: ${data.error}. You can use Download MP4 + Copy Caption right now.`
            : 'OAuth connection was canceled. Use Download MP4 + Copy Caption anytime.'
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [refreshOAuthStatus]);

  const handleRegeneratePack = async () => {
    setRegenerating(true);
    setOauthNotice(null);
    try {
      const res = await fetch('/api/distribution/seo-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          title,
          scriptOrPrompt,
          genreOrPreset,
          workspace,
          platform,
          durationLabel,
          creatorHandle,
          hasMergedVideo: hasMergedVideo || Boolean(exportedVideoBlob),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { pack?: SeoPackResult };
        if (data.pack) {
          setEditableTitle(data.pack.title);
          setCaption(data.pack.caption);
          setTags(data.pack.tags);
          return;
        }
      }
      const fallback = buildLocalPack(platform);
      setEditableTitle(fallback.title);
      setCaption(fallback.caption);
      setTags(fallback.tags);
    } catch {
      const fallback = buildLocalPack(platform);
      setEditableTitle(fallback.title);
      setCaption(fallback.caption);
      setTags(fallback.tags);
    } finally {
      setRegenerating(false);
    }
  };

  const handleAddTag = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newTagInput.trim()) return;
    setTags((prev) => addHashtag(prev, newTagInput));
    setNewTagInput('');
  };

  const handleRemoveTag = (index: number) => {
    setTags((prev) => removeHashtag(prev, index));
  };

  const handleClearAllTags = () => {
    setTags(clearAllHashtags());
  };

  const fullCaptionPreview = useMemo(() => formatCaptionAndTags(caption, tags), [caption, tags]);

  const handleCopyCaptionAndTags = async () => {
    const ok = await copyTextWithFallback(fullCaptionPreview);
    if (ok) {
      setCopiedState('copied');
      window.setTimeout(() => setCopiedState('idle'), 2200);
    } else {
      setOauthNotice('Select and copy the caption text from the preview box below.');
    }
  };

  const handleDownloadFallbackBundle = async () => {
    await copyTextWithFallback(fullCaptionPreview);
    setCopiedState('copied');
    window.setTimeout(() => setCopiedState('idle'), 2200);
    if (exportedVideoBlob) {
      triggerLocalBlobDownload(exportedVideoBlob, exportedVideoFilename || 'TellThemStudio_Export.mp4');
      setOauthNotice('Downloaded your clean .mp4 and copied your caption + tags to the clipboard.');
    } else if (onDownloadVideo) {
      onDownloadVideo();
      setOauthNotice('Caption & tags copied — generating/downloading your clean .mp4 now.');
    } else if (onDownloadAudio) {
      onDownloadAudio();
      setOauthNotice('Caption & tags copied — downloading your studio audio now.');
    } else {
      setOauthNotice('Caption & tags copied! Export your MP3 or MP4 in the Video + Audio Muxer above.');
    }
  };

  const handleConnectOAuth = async (target: OAuthPlatformId) => {
    setConnectingPlatform(target);
    setOauthNotice(null);
    setPublishedLink(null);
    try {
      const res = await fetch(`/api/social-oauth/${target}/url`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        configured?: boolean;
        url?: string;
        message?: string;
        redirectUri?: string;
      };
      if (!data.configured || !data.url) {
        setConnectingPlatform(null);
        setOauthNotice(
          data.message ||
            `${DEFAULT_PLATFORM_STATUS[target].name} OAuth credentials are not configured yet. Use Download MP4 + Copy Caption right now.`
        );
        return;
      }

      const width = 560;
      const height = 680;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
      const popup = window.open(
        data.url,
        `tellthem-oauth-${target}`,
        `width=${width},height=${height},left=${left},top=${top},noopener=no`
      );
      if (!popup) {
        setConnectingPlatform(null);
        setOauthNotice('Your browser blocked the OAuth popup. Allow popups for this studio or use Download MP4 + Copy Caption.');
        return;
      }
      popupRef.current = popup;
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          if (pollRef.current) window.clearInterval(pollRef.current);
          pollRef.current = null;
          popupRef.current = null;
          setConnectingPlatform(null);
          void refreshOAuthStatus();
        }
      }, 500);
    } catch {
      setConnectingPlatform(null);
      setOauthNotice('Could not start OAuth connection right now. Use Download MP4 + Copy Caption instead.');
    }
  };

  const handleDisconnectOAuth = async (target: OAuthPlatformId) => {
    try {
      const res = await fetch(`/api/social-oauth/${target}/disconnect`, {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          platforms?: PlatformStatusInfo[] | Record<OAuthPlatformId, PlatformStatusInfo>;
        };
        if (data.platforms) setStatuses(indexPlatformStatuses(data.platforms));
        setOauthNotice(`Cleared ${DEFAULT_PLATFORM_STATUS[target].shortLabel} session token from memory.`);
      }
    } catch {
      setOauthNotice('Session disconnect could not reach the server.');
    }
  };

  const handlePublishViaOAuth = async () => {
    if (!isOAuthPlatform(platform)) return;
    setPublishing(true);
    setOauthNotice(null);
    setPublishedLink(null);
    try {
      let videoBase64: string | undefined;
      if (platform === 'youtube' && exportedVideoBlob) {
        if (exportedVideoBlob.size <= 26 * 1024 * 1024) {
          videoBase64 = await blobToBase64(exportedVideoBlob);
        }
      }
      const res = await fetch(`/api/social-oauth/${platform}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          title: editableTitle.trim() || title,
          caption,
          tags,
          privacyStatus,
          videoBase64,
        }),
      });
      const data = (await res.json()) as {
        published?: boolean;
        fallbackToDownload?: boolean;
        url?: string;
        embedUrl?: string;
        reason?: string;
        error?: { message?: string };
      };
      if (data.published && data.url) {
        setPublishedLink({ url: data.url, embedUrl: data.embedUrl });
        setOauthNotice(`Published directly via ${statuses[platform].shortLabel} OAuth!`);
      } else {
        setOauthNotice(
          data.reason ||
            data.error?.message ||
            'Direct publish fell back to Download MP4 + Copy Caption.'
        );
      }
    } catch {
      setOauthNotice('Direct publish could not complete right now. Use Download MP4 + Copy Caption below.');
    } finally {
      setPublishing(false);
    }
  };

  const activeOAuthStatus = isOAuthPlatform(platform) ? statuses[platform] : null;

  return (
    <section
      className={`seo-publish-panel${compact ? ' is-compact' : ''}`}
      aria-label="Editable 5-Tag SEO Caption and Flow-Through OAuth Publishing"
      data-testid="social-seo-publish-panel"
    >
      <div className="seo-publish-head">
        <div>
          <span className="studio-eyebrow">
            0 GENERATIONS (UNLIMITED) · ZERO VIDEO WATERMARKS · FLOW-THROUGH OAUTH 2.0
          </span>
          <h3>5-Tag SEO Caption Pack &amp; Direct Social Publishing</h3>
          <p className="seo-publish-sub">
            Tailored caption &amp; 5 editable hashtags (<code>#TellThemStudio</code> at #5) auto-built from your{' '}
            {workspace === 'pitch' ? 'Marketing & Video Pitch' : 'Social Music & Jingle'} project. Clear all tags for
            clean website embeds—no forced burned-in watermarks.
          </p>
        </div>
        <button
          type="button"
          className="studio-btn-secondary"
          data-testid="seo-regenerate-btn"
          disabled={regenerating}
          onClick={() => void handleRegeneratePack()}
        >
          {regenerating ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          <span>Regenerate 5-Tag Pack (0 gens)</span>
        </button>
      </div>

      {/* Platform Selector */}
      <div className="seo-platform-tabs" role="tablist" aria-label="Publishing destination">
        {PLATFORM_TABS.map((tab) => {
          const active = platform === tab.id;
          const connected = isOAuthPlatform(tab.id) && statuses[tab.id]?.connected;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`seo-platform-${tab.id}`}
              onClick={() => {
                setPlatform(tab.id);
                setOauthNotice(null);
              }}
              className={`seo-platform-tab${active ? ' is-active' : ''}`}
            >
              <span className="seo-platform-tab-row">
                <strong>{tab.label}</strong>
                {connected && <span className="seo-connected-dot">Connected</span>}
              </span>
              <small>{tab.badge}</small>
            </button>
          );
        })}
      </div>

      {/* Editable Title & Caption + 5-Tag Interactive Chips */}
      <div className="seo-editor-grid">
        <div className="seo-editor-col">
          <label className="pitch-field">
            <span>Release / Video Title</span>
            <input
              type="text"
              data-testid="seo-title-input"
              value={editableTitle}
              maxLength={100}
              onChange={(e) => setEditableTitle(e.target.value)}
            />
          </label>

          <label className="pitch-field">
            <span>Platform-Ready Caption (fully editable)</span>
            <textarea
              rows={4}
              data-testid="seo-caption-textarea"
              value={caption}
              maxLength={2000}
              onChange={(e) => setCaption(e.target.value)}
            />
          </label>

          {/* Interactive Editable 5-Tag Hashtag Chips */}
          <div className="seo-tags-block" data-testid="seo-tags-block">
            <div className="studio-label-row">
              <span className="seo-tags-heading">
                <Hash size={14} aria-hidden="true" />
                Editable Hashtags ({tags.length} active · #5 defaults to #TellThemStudio)
              </span>
              <button
                type="button"
                className="seo-clear-tags-btn"
                data-testid="seo-clear-all-tags"
                disabled={tags.length === 0}
                onClick={handleClearAllTags}
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>Clear All Tags</span>
              </button>
            </div>

            <div className="seo-tag-chips" data-testid="seo-tag-chips">
              {tags.length === 0 ? (
                <span className="seo-tags-empty">
                  All tags cleared — ideal for clean website embeds without social hashtags.
                </span>
              ) : (
                tags.map((tag, idx) => (
                  <span
                    key={`${tag}-${idx}`}
                    data-testid={`seo-tag-chip-${idx}`}
                    className={`seo-tag-chip${tag.toLowerCase() === '#tellthemstudio' ? ' is-brand-slot' : ''}`}
                    title={SEO_TAG_SLOT_LABELS[idx] || `Tag #${idx + 1}`}
                  >
                    <span className="seo-tag-slot">#{idx + 1}</span>
                    <span>{tag}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${tag}`}
                      data-testid={`seo-tag-remove-${idx}`}
                      onClick={() => handleRemoveTag(idx)}
                      className="seo-tag-remove"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))
              )}
            </div>

            <form className="seo-add-tag-row" onSubmit={handleAddTag}>
              <input
                type="text"
                data-testid="seo-add-tag-input"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                placeholder="+ Add tag (e.g. #IndieArtist or #LocalEats)"
                maxLength={40}
                aria-label="Add custom hashtag"
              />
              <button
                type="submit"
                data-testid="seo-add-tag-btn"
                disabled={!newTagInput.trim()}
                className="studio-btn-secondary"
              >
                <Plus size={14} />
                <span>Add tag</span>
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Explicit Pre-Publish Preview + Flow-Through OAuth 2.0 Controls */}
        <div className="seo-publish-col">
          <div className="seo-preview-box" data-testid="seo-prepublish-preview">
            <div className="seo-preview-head">
              <strong>Explicit Pre-Publish Preview</strong>
              <span>No forced video watermarks</span>
            </div>
            <div className="seo-preview-title">{editableTitle || title || 'Untitled Studio Creation'}</div>
            <p className="seo-preview-body">{fullCaptionPreview}</p>
          </div>

          {/* 1-Click Copy + Download Fallback Row */}
          <div className="seo-quick-actions">
            <button
              type="button"
              data-testid="seo-copy-caption-btn"
              onClick={() => void handleCopyCaptionAndTags()}
              className="studio-btn-publish"
            >
              {copiedState === 'copied' ? <Check size={15} /> : <Copy size={15} />}
              <span>{copiedState === 'copied' ? 'Caption & Tags Copied!' : 'Copy Caption & Tags'}</span>
            </button>
            <button
              type="button"
              data-testid="seo-download-fallback-btn"
              onClick={() => void handleDownloadFallbackBundle()}
              className="studio-btn-secondary"
            >
              <Download size={15} />
              <span>Download MP4 + Copy Caption</span>
            </button>
          </div>

          {/* Flow-Through OAuth 2.0 Panel */}
          {activeOAuthStatus ? (
            <div className="seo-oauth-box" data-testid="seo-oauth-box">
              <div className="seo-oauth-head">
                <div className="seo-oauth-title">
                  <ShieldCheck size={16} aria-hidden="true" />
                  <strong>{activeOAuthStatus.name} Flow-Through OAuth</strong>
                </div>
                <span className="seo-oauth-scope">Session memory only · No stored passwords</span>
              </div>
              <p className="seo-oauth-note">{activeOAuthStatus.eligibilityNote}</p>

              {platform === 'youtube' && (
                <label className="seo-privacy-row">
                  <span>YouTube visibility (unlisted works great for website embeds):</span>
                  <select
                    value={privacyStatus}
                    onChange={(e) => setPrivacyStatus(e.target.value as 'unlisted' | 'public' | 'private')}
                  >
                    <option value="unlisted">Unlisted (embed-ready)</option>
                    <option value="public">Public (YouTube Shorts)</option>
                    <option value="private">Private draft</option>
                  </select>
                </label>
              )}

              <div className="seo-oauth-actions">
                {activeOAuthStatus.connected ? (
                  <>
                    <button
                      type="button"
                      data-testid="seo-oauth-publish-btn"
                      disabled={publishing}
                      onClick={() => void handlePublishViaOAuth()}
                      className="studio-btn-publish"
                    >
                      {publishing ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                      <span>
                        {publishing
                          ? `Publishing to ${activeOAuthStatus.shortLabel}…`
                          : `Publish to ${activeOAuthStatus.shortLabel} via OAuth`}
                      </span>
                    </button>
                    <button
                      type="button"
                      data-testid="seo-oauth-disconnect-btn"
                      onClick={() => void handleDisconnectOAuth(activeOAuthStatus.platform)}
                      className="studio-btn-secondary"
                    >
                      <LogOut size={14} />
                      <span>Disconnect Session</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid={`seo-oauth-connect-${activeOAuthStatus.platform}`}
                    disabled={connectingPlatform === activeOAuthStatus.platform}
                    onClick={() => void handleConnectOAuth(activeOAuthStatus.platform)}
                    className="studio-btn-publish"
                  >
                    {connectingPlatform === activeOAuthStatus.platform ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Link2 size={15} />
                    )}
                    <span>
                      {connectingPlatform === activeOAuthStatus.platform
                        ? `Connecting ${activeOAuthStatus.shortLabel}…`
                        : `Connect ${activeOAuthStatus.shortLabel} via OAuth 2.0`}
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="seo-oauth-box" data-testid="seo-website-embed-box">
              <div className="seo-oauth-head">
                <div className="seo-oauth-title">
                  <Globe size={16} aria-hidden="true" />
                  <strong>Direct Website Embed Mode</strong>
                </div>
              </div>
              <p className="seo-oauth-note">
                Click <strong>Clear All Tags</strong> to strip hashtags for a clean landing-page caption, or switch to{' '}
                <strong>YouTube Shorts</strong> to upload unlisted and embed the YouTube player straight on your site
                with zero studio watermarks.
              </p>
            </div>
          )}

          {oauthNotice && (
            <p role="status" data-testid="seo-oauth-notice" className="seo-oauth-notice">
              {oauthNotice}
            </p>
          )}

          {publishedLink && (
            <div className="seo-published-banner" data-testid="seo-published-link">
              <a href={publishedLink.url} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={14} />
                <span>View Published Video: {publishedLink.url}</span>
              </a>
              {publishedLink.embedUrl && (
                <code>{`<iframe src="${publishedLink.embedUrl}" width="560" height="315" allowfullscreen></iframe>`}</code>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
