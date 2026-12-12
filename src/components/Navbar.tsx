import React from 'react';
import { AudioLines, FolderLock, Mic, Moon, Music2, Sun } from 'lucide-react';
import { StudioTab } from '../../types';
import { Icons } from '../../constants';
import { CreditStatus } from './CatalogStatus';
import { PWAInstallButton } from './PWAInstallButton';
import { useTheme } from '../hooks/useTheme';

interface NavbarProps {
  activeTab: StudioTab;
  setActiveTab: (tab: StudioTab) => void;
  isCreate: boolean;
  onOpenStandards: () => void;
  creatorHandle: string;
  setCreatorHandle: (handle: string) => void;
  isEditingHandle: boolean;
  setIsEditingHandle: (val: boolean) => void;
  handleDraft: string;
  setHandleDraft: (val: string) => void;
  draftError: boolean;
  safetyFeedback: string | null;
  setSafetyFeedback: (val: string | null) => void;
  communityNotice: string | null;
  setCommunityNotice: (val: string | null) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  isCreate,
  onOpenStandards,
  creatorHandle,
  setCreatorHandle,
  isEditingHandle,
  setIsEditingHandle,
  handleDraft,
  setHandleDraft,
  draftError,
  safetyFeedback,
  setSafetyFeedback,
  communityNotice,
  setCommunityNotice,
}) => {
  const { theme, toggle } = useTheme();

  return (
    <>
      {/* Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-50 glass border-b min-h-16 py-3 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
        {/* Zone 1: Wordmark */}
        <a
          href="/"
          className="studio-wordmark"
          title="Back to Tell Them Studio home"
        >
          <AudioLines size={32} strokeWidth={2.3} aria-hidden="true" />
          <span>Tell Them Studio</span>
        </a>

        {/* Zone 2: Simplified Main Navigation (Create | My Library) */}
        <nav aria-label="Main navigation" className="order-3 w-full sm:order-none sm:w-auto flex flex-wrap gap-2 text-sm">
          {[
            { label: 'Create', tab: 'bands' as StudioTab, active: isCreate },
            { label: 'My Library', tab: 'library' as StudioTab, active: activeTab === 'library' },
          ].map((item) => (
            <button
              key={item.tab}
              type="button"
              data-testid={`nav-main-${item.tab}`}
              aria-current={item.active ? 'page' : undefined}
              onClick={() => setActiveTab(item.tab)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Theme Switcher + All-Access Pro + Library + Guidelines */}
        <div className="studio-header-actions">
          <PWAInstallButton variant="light" />
          <button
            type="button"
            onClick={toggle}
            data-testid="studio-theme-toggle"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={theme === 'light'}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="studio-theme-btn"
          >
            {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <a href="/pricing" data-testid="nav-open-pricing">
            All-Access Pro
          </a>
          <button
            type="button"
            data-testid="nav-open-library"
            onClick={() => setActiveTab('library')}
            className="inline-flex items-center gap-1.5"
          >
            <FolderLock size={14} aria-hidden="true" />
            <span>Library</span>
          </button>
          <button
            type="button"
            onClick={onOpenStandards}
            className="studio-guidelines-btn"
          >
            Guidelines
          </button>
        </div>
      </header>

      {/* Workspace toolbar: Two primary studios on the left, handle & generation meter on the right */}
      <div className="studio-toolbar">
        <div className="studio-toolbar-row">
          {isCreate && (
            <nav aria-label="Creation tools" className="studio-subnav">
              {[
                { id: 'bands' as StudioTab, label: 'Social Music & Jingle Studio' },
                { id: 'pitch' as StudioTab, label: 'Marketing & Video Pitch Studio' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-tool-${item.id}`}
                  aria-current={activeTab === item.id ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                >
                  {item.id === 'bands' ? <Music2 size={19} aria-hidden="true" /> : <Mic size={19} aria-hidden="true" />}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          )}

          {/* Handle identity & Generation meter */}
          <div className="studio-identity">
            <span className="studio-identity-label">Creator Handle:</span>
            {isEditingHandle ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={handleDraft}
                  onChange={(e) => setHandleDraft(e.target.value)}
                  aria-label="Creator handle"
                  className="px-2.5 py-1 bg-white border border-gray-300 rounded-lg text-xs font-mono text-gray-900"
                  placeholder="@your_handle"
                />
                <button
                  type="button"
                  onClick={() => {
                    const cleaned = handleDraft.trim().startsWith('@')
                      ? handleDraft.trim().replace(/\s+/g, '_')
                      : `@${handleDraft.trim().replace(/\s+/g, '_')}`;
                    if (cleaned.length > 2) setCreatorHandle(cleaned);
                    setIsEditingHandle(false);
                  }}
                  className="studio-btn-publish"
                >
                  Save Handle
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setHandleDraft(creatorHandle);
                  setIsEditingHandle(true);
                }}
                className="font-mono font-semibold hover:underline"
              >
                {creatorHandle} (Change Handle)
              </button>
            )}
            <span className="studio-identity-note">Private local vault</span>
            <CreditStatus />
          </div>
        </div>

        {draftError && (
          <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm">
            Draft saving is unavailable or storage is full. Keep this page open and copy your text before leaving.
          </p>
        )}

        {safetyFeedback && (
          <div className="mb-8 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-4 text-sm text-amber-900">
            <div className="flex items-center gap-3">
              <Icons.ShieldCheck className="w-5 h-5 shrink-0" />
              <span>{safetyFeedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setSafetyFeedback(null)}
              className="studio-btn-secondary shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {communityNotice && (
          <div role="status" className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-4 text-sm text-emerald-950">
            <span>{communityNotice}</span>
            <div className="flex items-center gap-2 shrink-0">
              {activeTab !== 'library' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="studio-btn-publish"
                >
                  Open My Library
                </button>
              )}
              <button
                type="button"
                onClick={() => setCommunityNotice(null)}
                className="studio-btn-secondary"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
};
