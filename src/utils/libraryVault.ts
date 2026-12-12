import { loadLibrary, type LibraryTrack } from './libraryStore';

export type VaultCategory = 'song' | 'voiceover' | 'video';
export type VaultFilter = 'all' | VaultCategory;

export interface VaultItem {
  id: string;
  owner: string;
  title: string;
  category: VaultCategory;
  workspace: 'music' | 'pitch';
  genreOrPreset: string;
  durationLabel: string;
  scriptOrPrompt: string;
  createdAt: string;
  mimeType: string;
  filename: string;
  sizeBytes: number;
  coverImageUrl?: string;
  blob?: Blob;
  audioUrl?: string;
  source: 'vault' | 'legacy-library' | 'session';
}

export const VAULT_DB_NAME = 'tell-them-private-vault-v1';
export const VAULT_STORE_NAME = 'items';
export const VAULT_UPDATED_EVENT = 'tell-them-vault-updated';

export function inferVaultCategory(input: {
  mimeType?: string;
  workspace?: 'music' | 'pitch';
  kind?: string;
  genreOrPreset?: string;
}): VaultCategory {
  if (input.mimeType && input.mimeType.toLowerCase().startsWith('video/')) {
    return 'video';
  }
  const combined = `${input.kind || ''} ${input.genreOrPreset || ''}`.toLowerCase();
  if (
    input.workspace === 'pitch' ||
    combined.includes('voiceover') ||
    combined.includes('pitch') ||
    combined.includes('commercial') ||
    combined.includes('podcast') ||
    combined.includes('walkthrough') ||
    combined.includes('narration')
  ) {
    return 'voiceover';
  }
  return 'song';
}

export function filterVaultItems(
  items: VaultItem[],
  options: { category: VaultFilter; query: string },
): VaultItem[] {
  const q = options.query.trim().toLowerCase();
  return items.filter((item) => {
    if (options.category !== 'all' && item.category !== options.category) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      item.title,
      item.genreOrPreset,
      item.scriptOrPrompt,
      item.durationLabel,
      item.filename,
      item.category === 'video'
        ? 'video mp4 muxed'
        : item.category === 'voiceover'
          ? 'voiceover pitch elevenlabs promo'
          : 'song jingle music',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function formatVaultBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function vaultCategoryLabel(category: VaultCategory): string {
  if (category === 'video') return 'Muxed Video (.mp4)';
  if (category === 'voiceover') return 'Voiceover & Pitch';
  return 'Song & Jingle';
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(VAULT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
        db.createObjectStore(VAULT_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open private library vault'));
  });
}

async function runVaultTx<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VAULT_STORE_NAME, mode);
    const req = fn(tx.objectStore(VAULT_STORE_NAME));
    tx.oncomplete = () => {
      db.close();
      resolve(req.result);
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('Private library transaction failed'));
    };
  });
}

export async function saveVaultItem(item: Omit<VaultItem, 'source'>): Promise<void> {
  try {
    const record: VaultItem = { ...item, source: 'vault' };
    await runVaultTx('readwrite', (store) => store.put(record));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(VAULT_UPDATED_EVENT));
    }
  } catch {
    /* Non-blocking when browser storage is restricted */
  }
}

export async function deleteVaultItem(id: string): Promise<void> {
  try {
    await runVaultTx('readwrite', (store) => store.delete(id));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(VAULT_UPDATED_EVENT));
    }
  } catch {
    /* Ignore if storage is unavailable */
  }
}

function legacyTrackToVaultItem(track: LibraryTrack): VaultItem {
  return {
    id: `legacy-${track.id}`,
    owner: track.owner,
    title: track.title,
    category: inferVaultCategory({
      mimeType: track.audio?.type,
      kind: track.kind,
      genreOrPreset: track.genre,
    }),
    workspace: track.kind === 'commercial' || track.kind === 'podcast' ? 'pitch' : 'music',
    genreOrPreset: track.genre,
    durationLabel: '30s',
    scriptOrPrompt: track.lyrics || '',
    createdAt: track.createdAt,
    mimeType: track.audio?.type || 'audio/wav',
    filename: `${track.title.replace(/[^a-z0-9]+/gi, '_').slice(0, 48) || 'track'}.wav`,
    sizeBytes: track.audio?.size || 0,
    coverImageUrl: track.coverImageUrl,
    blob: track.audio,
    source: 'legacy-library',
  };
}

export async function loadAllVaultItems(owner?: string): Promise<VaultItem[]> {
  const [vaultRows, legacyRows] = await Promise.all([
    runVaultTx('readonly', (store) => store.getAll()).catch(() => [] as VaultItem[]),
    loadLibrary().catch(() => [] as LibraryTrack[]),
  ]);

  const normalizedOwner = owner?.trim().toLowerCase();
  const seen = new Set<string>();
  const combined: VaultItem[] = [];

  for (const row of vaultRows as VaultItem[]) {
    if (normalizedOwner && row.owner && row.owner.toLowerCase() !== normalizedOwner) continue;
    seen.add(row.id);
    combined.push({ ...row, source: 'vault' });
  }

  for (const track of legacyRows) {
    if (normalizedOwner && track.owner && track.owner.toLowerCase() !== normalizedOwner) continue;
    const mapped = legacyTrackToVaultItem(track);
    if (!seen.has(mapped.id)) {
      combined.push(mapped);
    }
  }

  combined.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return combined;
}
