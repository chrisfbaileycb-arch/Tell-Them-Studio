import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Film,
  FolderLock,
  Hash,
  Mic,
  Music2,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { SongResult, StudioTab } from '../../types';
import type { RenderedPitchTrack } from './workspaces/PitchStudioWorkspace';
import {
  VAULT_UPDATED_EVENT,
  deleteVaultItem,
  filterVaultItems,
  formatVaultBytes,
  inferVaultCategory,
  loadAllVaultItems,
  saveVaultItem,
  vaultCategoryLabel,
  type VaultFilter,
  type VaultItem,
} from '../utils/libraryVault';
import { deleteTrack as deleteLegacyTrack } from '../utils/libraryStore';
import { SocialSeoPublishPanel } from './SocialSeoPublishPanel';

interface PrivateLibraryVaultProps {
  owner: string;
  sessionResults: SongResult[];
  renderedPitch: RenderedPitchTrack | null;
  onNavigateTab: (tab: StudioTab) => void;
}

const FILTER_OPTIONS: { id: VaultFilter; label: string }[] = [
  { id: 'all', label: 'All Media' },
  { id: 'song', label: 'Songs & Jingles' },
  { id: 'voiceover', label: 'Voiceovers & Pitches' },
  { id: 'video', label: 'Muxed Videos (.mp4)' },
];

function triggerDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const PrivateLibraryVault: React.FC<PrivateLibraryVaultProps> = ({
  owner,
  sessionResults,
  renderedPitch,
  onNavigateTab,
}) => {
  const [storedItems, setStoredItems] = useState<VaultItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<VaultFilter>('all');
  const [query, setQuery] = useState('');
  const [expandedSeoId, setExpandedSeoId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});

  const refreshVault = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await loadAllVaultItems(owner);
      setStoredItems(rows);
    } finally {
      setLoading(false);
    }
  }, [owner]);

  useEffect(() => {
    void refreshVault();
    const onUpdated = () => void refreshVault();
    window.addEventListener(VAULT_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(VAULT_UPDATED_EVENT, onUpdated);
  }, [refreshVault]);

  // Create and cleanly revoke object URLs for IndexedDB Blob entries.
  useEffect(() => {
    const nextUrls: Record<string, string> = {};
    for (const item of storedItems) {
      if (item.blob) {
        nextUrls[item.id] = URL.createObjectURL(item.blob);
      }
    }
    setBlobUrls(nextUrls);
    return () => {
      Object.values(nextUrls).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [storedItems]);

  // Combine persisted IndexedDB vault entries with any live-session renders not yet saved.
  const allItems = useMemo<VaultItem[]>(() => {
    const storedIds = new Set(storedItems.map((i) => i.id));
    const liveExtras: VaultItem[] = [];

    if (renderedPitch && !storedIds.has(`pitch-${renderedPitch.id}`)) {
      liveExtras.push({
        id: `pitch-${renderedPitch.id}`,
        owner,
        title: renderedPitch.title,
        category: 'voiceover',
        workspace: 'pitch',
        genreOrPreset: renderedPitch.voiceLabel,
        durationLabel: renderedPitch.durationLabel,
        scriptOrPrompt: renderedPitch.script,
        createdAt: new Date().toISOString(),
        mimeType: renderedPitch.mimeType || 'audio/mpeg',
        filename: `${renderedPitch.title.replace(/[^a-z0-9]+/gi, '_').slice(0, 48) || 'pitch'}.mp3`,
        sizeBytes: 0,
        coverImageUrl: renderedPitch.coverImageUrl || '/images/commercial-pitch-studio.jpg',
        audioUrl: renderedPitch.audioUrl,
        source: 'session',
      });
    }

    for (const res of sessionResults) {
      if (res.status !== 'completed' || !res.audioUrl || res.id.startsWith('seed-')) continue;
      const sessionId = `session-${res.id}`;
      if (storedIds.has(sessionId)) continue;
      const title = res.title || 'Untitled Track';
      const genreLabel = res.customGenreName || res.bandType || 'Original Track';
      const isCommercial = res.itemType === 'commercial' || res.itemType === 'podcast';
      liveExtras.push({
        id: sessionId,
        owner: res.creatorHandle || owner,
        title,
        category: inferVaultCategory({
          kind: res.itemType,
          genreOrPreset: genreLabel,
          workspace: isCommercial ? 'pitch' : 'music',
        }),
        workspace: isCommercial ? 'pitch' : 'music',
        genreOrPreset: genreLabel,
        durationLabel: res.duration || '30s',
        scriptOrPrompt: res.lyrics || res.originalPrompt || '',
        createdAt: res.timestamp ? new Date(res.timestamp).toISOString() : new Date().toISOString(),
        mimeType: 'audio/wav',
        filename: `${title.replace(/[^a-z0-9]+/gi, '_').slice(0, 48) || 'track'}.wav`,
        sizeBytes: 0,
        coverImageUrl: res.coverImageUrl || '/images/electric-afterglow.webp',
        audioUrl: res.audioUrl,
        source: 'session',
      });
    }

    return [...liveExtras, ...storedItems];
  }, [storedItems, sessionResults, renderedPitch, owner]);

  const counts = useMemo(
    () => ({
      all: allItems.length,
      song: allItems.filter((i) => i.category === 'song').length,
      voiceover: allItems.filter((i) => i.category === 'voiceover').length,
      video: allItems.filter((i) => i.category === 'video').length,
    }),
    [allItems],
  );

  const filtered = useMemo(
    () => filterVaultItems(allItems, { category, query }),
    [allItems, category, query],
  );

  const handlePersistSessionItem = async (item: VaultItem) => {
    if (!item.audioUrl) return;
    setSavingId(item.id);
    try {
      const res = await fetch(item.audioUrl);
      const blob = await res.blob();
      await saveVaultItem({
        ...item,
        blob,
        mimeType: blob.type || item.mimeType,
        sizeBytes: blob.size,
      });
      setSavedToast(`Saved "${item.title}" privately to your browser vault.`);
      window.setTimeout(() => setSavedToast(null), 4000);
    } catch {
      setSavedToast('Could not copy that audio into browser storage right now.');
      window.setTimeout(() => setSavedToast(null), 4000);
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (item: VaultItem) => {
    if (item.source === 'legacy-library') {
      await deleteLegacyTrack(item.id.replace(/^legacy-/, '')).catch(() => undefined);
    } else if (item.source === 'vault') {
      await deleteVaultItem(item.id);
    }
    await refreshVault();
  };

  const handleDownloadItem = (item: VaultItem) => {
    const mediaUrl = blobUrls[item.id] || item.audioUrl;
    if (!mediaUrl) return;
    triggerDownload(mediaUrl, item.filename);
  };

  return (
    <section
      aria-label="Private Library Vault"
      data-testid="private-library-vault"
      className="vault-shell"
    >
      <header className="vault-header">
        <div>
          <span className="studio-eyebrow">PRIVATE MEDIA VAULT · LOCAL INDEXEDDB STORAGE</span>
          <h1>My Library</h1>
          <p>
            Every song, sung jingle, ElevenLabs voiceover, and muxed <code>.mp4</code> video you save stays
            private in your vault for <strong>{owner}</strong> — searchable, playable, downloadable, and ready to
            re-open its editable 5-tag SEO caption pack (<code>#TellThemStudio</code> at #5) anytime.
          </p>
        </div>
        <div className="vault-header-actions">
          <button
            type="button"
            className="studio-btn-publish"
            onClick={() => onNavigateTab('bands')}
          >
            <Music2 size={15} aria-hidden="true" />
            New Song or Jingle
          </button>
          <button
            type="button"
            className="studio-btn-secondary"
            onClick={() => onNavigateTab('pitch')}
          >
            <Mic size={15} aria-hidden="true" />
            New Video Pitch
          </button>
        </div>
      </header>

      <div className="vault-controls">
        <div className="vault-filter-tabs" role="group" aria-label="Filter library media">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`vault-filter-${opt.id}`}
              aria-pressed={category === opt.id}
              onClick={() => setCategory(opt.id)}
              className="vault-filter-tab"
            >
              <span>{opt.label}</span>
              <span className="opacity-75 font-mono text-xs">{counts[opt.id]}</span>
            </button>
          ))}
        </div>

        <label className="vault-search-box">
          <span className="sr-only">Search your private library</span>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            data-testid="vault-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search songs, voiceovers, scripts, or .mp4 videos…"
          />
        </label>
      </div>

      {savedToast && (
        <p role="status" className="muxer-status">
          <Check size={15} aria-hidden="true" />
          <span>{savedToast}</span>
        </p>
      )}

      {loading && allItems.length === 0 ? (
        <div className="vault-empty">
          <FolderLock size={28} aria-hidden="true" />
          <h2>Opening your private Library…</h2>
          <p>Checking local browser storage for your saved songs, voiceovers, and muxed videos.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="vault-empty" data-testid="vault-empty-state">
          <FolderLock size={30} aria-hidden="true" />
          <h2>{allItems.length === 0 ? 'Your private Library is ready' : 'No matching items found'}</h2>
          <p>
            {allItems.length === 0
              ? 'Generate a 30s–90s song, jingle, or ElevenLabs video pitch—or export a muxed .mp4 in the browser muxer—and it will appear privately right here.'
              : 'Try clearing your search query or switching category filters above.'}
          </p>
          <div className="vault-header-actions">
            {allItems.length > 0 ? (
              <button
                type="button"
                className="studio-btn-secondary"
                onClick={() => {
                  setCategory('all');
                  setQuery('');
                }}
              >
                Reset filters
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="studio-btn-publish"
                  onClick={() => onNavigateTab('bands')}
                >
                  <Music2 size={15} aria-hidden="true" />
                  Open Social Music &amp; Jingle Studio
                </button>
                <button
                  type="button"
                  className="studio-btn-secondary"
                  onClick={() => onNavigateTab('pitch')}
                >
                  <Mic size={15} aria-hidden="true" />
                  Open Marketing &amp; Video Pitch Studio
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="vault-grid" data-testid="vault-item-grid">
          {filtered.map((item) => {
            const mediaUrl = blobUrls[item.id] || item.audioUrl || '';
            const isVideo = item.category === 'video';
            const isSeoOpen = expandedSeoId === item.id;
            const sizeLabel = formatVaultBytes(item.sizeBytes);
            const dateLabel = new Date(item.createdAt).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            });

            return (
              <article key={item.id} className="vault-card" data-testid="vault-item-card">
                <div className="vault-card-top">
                  <img
                    src={
                      item.coverImageUrl ||
                      (isVideo || item.category === 'voiceover'
                        ? '/images/commercial-pitch-studio.jpg'
                        : '/images/electric-afterglow.webp')
                    }
                    alt={item.title}
                    className="vault-card-thumb"
                  />
                  <div className="vault-card-meta">
                    <div className="vault-card-kind">
                      {vaultCategoryLabel(item.category)} · {item.durationLabel}
                    </div>
                    <h3>{item.title}</h3>
                    <p className="vault-card-sub">
                      {item.genreOrPreset}
                      {sizeLabel ? ` · ${sizeLabel}` : ''} · {dateLabel}
                      {item.source === 'session' ? ' · Current session' : ' · Saved privately'}
                    </p>
                  </div>
                </div>

                {mediaUrl && (
                  <div className="vault-card-player">
                    {isVideo ? (
                      <video controls preload="metadata" src={mediaUrl} />
                    ) : (
                      <audio controls preload="metadata" src={mediaUrl} />
                    )}
                  </div>
                )}

                <div className="vault-card-actions">
                  <button
                    type="button"
                    className="studio-btn-publish"
                    disabled={!mediaUrl}
                    onClick={() => handleDownloadItem(item)}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>{isVideo ? 'Download MP4' : 'Download Audio'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`vault-seo-toggle-${item.id}`}
                    className="studio-btn-secondary"
                    onClick={() => setExpandedSeoId(isSeoOpen ? null : item.id)}
                  >
                    <Hash size={14} aria-hidden="true" />
                    <span>{isSeoOpen ? 'Hide 5-Tag SEO Pack' : '5-Tag SEO & Publish'}</span>
                  </button>

                  {item.source === 'session' ? (
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      disabled={savingId === item.id}
                      onClick={() => void handlePersistSessionItem(item)}
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      <span>{savingId === item.id ? 'Saving…' : 'Save to Vault'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      aria-label={`Delete ${item.title} from private library`}
                      onClick={() => void handleDelete(item)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>

                {isSeoOpen && (
                  <SocialSeoPublishPanel
                    compact
                    workspace={item.workspace}
                    trackId={item.id}
                    title={item.title}
                    scriptOrPrompt={item.scriptOrPrompt}
                    genreOrPreset={item.genreOrPreset}
                    durationLabel={item.durationLabel}
                    creatorHandle={item.owner}
                    hasMergedVideo={isVideo}
                    exportedVideoBlob={isVideo ? item.blob ?? null : null}
                    exportedVideoFilename={isVideo ? item.filename : null}
                    onDownloadAudio={!isVideo ? () => handleDownloadItem(item) : undefined}
                    onDownloadVideo={isVideo ? () => handleDownloadItem(item) : undefined}
                  />
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="studio-featured-note">
        <Film size={17} aria-hidden="true" />
        <span>
          <strong>Private by default:</strong> Your Library stays on your device in local IndexedDB storage. Muxed{' '}
          <code>.mp4</code> videos and audio exports made in either studio are automatically archived here for quick
          downloads and 5-tag SEO caption re-use.
        </span>
      </div>
    </section>
  );
};
