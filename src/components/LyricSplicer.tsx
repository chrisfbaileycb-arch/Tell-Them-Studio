import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Lock, Pencil, Plus, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useDraft } from '../hooks/useDraft';
import { requestLyricOptions } from '../services/genaiService';
import {
  LYRIC_SECTIONS,
  MAX_MASTER_BLOCKS,
  MAX_PREMISE_CHARS,
  MAX_SECTION_CHARS,
  SECTION_LABELS,
  compileMasterLyrics,
  isLyricOptionList,
  moveBlock,
  type LyricOption,
  type LyricSectionKey,
  type MasterBlock,
} from '../utils/lyricSplicer';
import { LyricOwnershipNotice } from './LyricOwnershipNotice';

type Props = {
  /** Starting premise when the splicer has none of its own yet (the song brief). */
  brief: string;
  genre: string;
  vocals: string;
  /** Credits one render at the selected length uses (shown on the render button). */
  renderCost: number;
  /** Why rendering is not possible yet (e.g. original-work confirmation missing), or null. */
  renderBlockedReason: string | null;
  rendering: boolean;
  /** Puts the locked lyrics into the song studio's lyric editor. */
  onUseLyrics: (lyrics: string) => void;
  /** Renders a song with the locked lyrics through the normal song pipeline. */
  onRender: (lyrics: string, premise: string) => void;
  onClose: () => void;
};

const newId = () => `b-${Math.random().toString(36).slice(2, 10)}`;
const isBlockList = (v: unknown): v is MasterBlock[] =>
  Array.isArray(v) && v.every((b) => b && typeof b.id === 'string' && typeof b.text === 'string' && LYRIC_SECTIONS.includes(b.section));

/**
 * The 3-option lyric studio. One credit returns three complete options with matching sections;
 * every edit, splice and reorder after that is local and free. Options, the master workbench and
 * the locked lyrics are kept as browser drafts, so nothing is lost on refresh.
 */
export function LyricSplicer(p: Props) {
  const [premise, setPremise] = useDraft('splicer-premise', '');
  const [storedOptions, setOptions] = useDraft<LyricOption[]>('splicer-options', []);
  const [storedMaster, setMaster] = useDraft<MasterBlock[]>('splicer-master', []);
  const [locked, setLocked] = useDraft('splicer-locked', '');
  const options = isLyricOptionList(storedOptions) ? storedOptions : [];
  const master = isBlockList(storedMaster) ? storedMaster : [];
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ option: number; section: LyricSectionKey; text: string } | null>(null);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    root.current?.scrollIntoView?.({ block: 'start' });
  }, []);
  useEffect(() => {
    if (!premise && p.brief.trim()) setPremise(p.brief.trim().slice(0, MAX_PREMISE_CHARS));
    // Only seed once, when the splicer has never had a premise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const compiled = compileMasterLyrics(master);
  const isLocked = Boolean(locked) && locked === compiled;
  const changedSinceLock = Boolean(locked) && locked !== compiled;

  const generate = async () => {
    if (options.length && !window.confirm('Write 3 new options for 1 credit? Your current options will be replaced. The master workbench is kept.')) return;
    setBusy(true);
    setNotice(null);
    try {
      const data = await requestLyricOptions({ premise: premise.trim(), genre: p.genre, vocals: p.vocals });
      setOptions(data.options);
      setEditing(null);
      setNotice('Three options are ready. Send any section to the master workbench; editing and splicing are free.');
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = () => {
    if (!editing) return;
    const text = editing.text.slice(0, MAX_SECTION_CHARS);
    setOptions(options.map((o, i) => (i === editing.option ? { ...o, sections: { ...o.sections, [editing.section]: text } } : o)));
    setEditing(null);
  };

  const sendToMaster = (option: number, section: LyricSectionKey) => {
    if (master.length >= MAX_MASTER_BLOCKS) {
      setNotice(`The master workbench holds up to ${MAX_MASTER_BLOCKS} sections.`);
      return;
    }
    const text = options[option].sections[section];
    setMaster([...master, { id: newId(), section, text, fromOption: option }]);
    setNotice(`${SECTION_LABELS[section]} from option ${option + 1} added to the master workbench.`);
  };

  const updateBlock = (id: string, patch: Partial<MasterBlock>) => setMaster(master.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  const lockIn = () => {
    if (!compiled) return;
    setLocked(compiled);
    p.onUseLyrics(compiled);
    setNotice('Lyrics locked in and placed in the song studio. Render when you are ready.');
  };

  return (
    <section ref={root} className="lyric-splicer" aria-labelledby="splicer-title" data-testid="lyric-splicer">
      <div className="splicer-head">
        <div>
          <div className="studio-eyebrow">LYRIC STUDIO</div>
          <h2 id="splicer-title">Mix and match your lyrics</h2>
          <p className="splicer-intro">
            Describe the song. One request writes three options with the same sections. Edit any section, send the ones you
            like to the master, and arrange them into your song.
          </p>
        </div>
        <button type="button" className="splicer-close" onClick={p.onClose} aria-label="Close lyric studio">
          <X size={18} />
        </button>
      </div>

      <div className="splicer-premise">
        <label htmlFor="splicer-premise">Your song idea</label>
        <textarea
          id="splicer-premise"
          value={premise}
          maxLength={MAX_PREMISE_CHARS}
          onChange={(e) => setPremise(e.target.value)}
          placeholder="My neighbors are a pain and the moon is red tonight, so the next-door neighbor must be a witch"
        />
        <div className="splicer-row">
          <button type="button" className="splicer-primary" disabled={busy || premise.trim().length < 3} onClick={generate}>
            <Sparkles size={18} />
            {busy ? 'Writing three options…' : options.length ? 'Write 3 new options · 1 credit' : 'Write 3 options · 1 credit'}
          </button>
          <span className="splicer-hint">
            Writing uses 1 credit for all three options. Editing, splicing and reordering are free.
          </span>
        </div>
      </div>

      {notice && (
        <p className="splicer-notice" role="status" data-testid="splicer-notice">
          {notice}
        </p>
      )}

      {options.length > 0 && (
        <div className="splicer-options" data-testid="splicer-options">
          {options.map((option, oi) => (
            <article key={oi} className="splicer-option" aria-label={`Option ${oi + 1}: ${option.title}`} data-testid={`splicer-option-${oi + 1}`}>
              <header>
                <span className="splicer-option-number">Option {oi + 1}</span>
                <h3>{option.title}</h3>
                <p>{option.angle}</p>
              </header>
              {LYRIC_SECTIONS.map((section) => {
                const isEditing = editing?.option === oi && editing.section === section;
                const label = `${SECTION_LABELS[section]}, option ${oi + 1}`;
                return (
                  <div key={section} className="splicer-block" data-section={section}>
                    <div className="splicer-block-head">
                      <h4>{SECTION_LABELS[section]}</h4>
                      {!isEditing && (
                        <span className="splicer-block-actions">
                          <button type="button" aria-label={`Edit ${label}`} onClick={() => setEditing({ option: oi, section, text: option.sections[section] })}>
                            <Pencil size={14} />
                            Edit
                          </button>
                          <button type="button" aria-label={`Send ${label} to master`} onClick={() => sendToMaster(oi, section)}>
                            <Send size={14} />
                            Send to Master
                          </button>
                        </span>
                      )}
                    </div>
                    {isEditing ? (
                      <div className="splicer-edit">
                        <textarea
                          aria-label={`Editing ${label}`}
                          value={editing.text}
                          maxLength={MAX_SECTION_CHARS}
                          onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                          rows={5}
                        />
                        <span className="splicer-block-actions">
                          <button type="button" onClick={saveEdit} disabled={!editing.text.trim()}>
                            <Check size={14} />
                            Save
                          </button>
                          <button type="button" onClick={() => setEditing(null)}>
                            Cancel
                          </button>
                        </span>
                      </div>
                    ) : (
                      <p className="splicer-text">{option.sections[section]}</p>
                    )}
                  </div>
                );
              })}
            </article>
          ))}
        </div>
      )}

      <div className="splicer-master" aria-labelledby="master-title" data-testid="master-workbench">
        <div className="splicer-master-head">
          <h3 id="master-title">Master song</h3>
          <span className="splicer-hint">
            {master.length ? `${master.length} section${master.length === 1 ? '' : 's'}` : 'Send sections here from any option.'}
          </span>
        </div>
        {master.length === 0 ? (
          <p className="splicer-empty">
            Your song is built here. Pick a verse from one option, a chorus from another, and arrange them in any order.
          </p>
        ) : (
          <ol className="splicer-master-list">
            {master.map((block, i) => (
              <li key={block.id} className="splicer-master-block" data-testid="master-block">
                <div className="splicer-block-head">
                  <label>
                    <span className="sr-only">Section type for block {i + 1}</span>
                    <select
                      aria-label={`Section type for block ${i + 1}`}
                      value={block.section}
                      onChange={(e) => updateBlock(block.id, { section: e.target.value as LyricSectionKey })}
                    >
                      {LYRIC_SECTIONS.map((s) => (
                        <option key={s} value={s}>
                          {SECTION_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="splicer-source">{block.fromOption === null ? 'Written here' : `From option ${block.fromOption + 1}`}</span>
                  <span className="splicer-block-actions">
                    <button type="button" aria-label={`Move block ${i + 1} up`} disabled={i === 0} onClick={() => setMaster(moveBlock(master, i, i - 1))}>
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move block ${i + 1} down`}
                      disabled={i === master.length - 1}
                      onClick={() => setMaster(moveBlock(master, i, i + 1))}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button type="button" aria-label={`Remove block ${i + 1}`} onClick={() => setMaster(master.filter((b) => b.id !== block.id))}>
                      <Trash2 size={14} />
                    </button>
                  </span>
                </div>
                <textarea
                  aria-label={`Lyrics for block ${i + 1}`}
                  value={block.text}
                  maxLength={MAX_SECTION_CHARS}
                  rows={Math.min(8, Math.max(3, block.text.split('\n').length + 1))}
                  onChange={(e) => updateBlock(block.id, { text: e.target.value, fromOption: block.fromOption })}
                />
              </li>
            ))}
          </ol>
        )}
        <div className="splicer-row">
          <button
            type="button"
            disabled={master.length >= MAX_MASTER_BLOCKS}
            onClick={() => setMaster([...master, { id: newId(), section: 'verse_1', text: '', fromOption: null }])}
          >
            <Plus size={16} />
            Add a blank section
          </button>
          {master.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Clear the master workbench?')) {
                  setMaster([]);
                  setLocked('');
                }
              }}
            >
              Clear master
            </button>
          )}
        </div>

        <div className="splicer-lock">
          <button type="button" className="splicer-primary" disabled={!compiled || isLocked} onClick={lockIn}>
            <Lock size={18} />
            {isLocked ? 'Lyrics locked in' : changedSinceLock ? 'Lock in changes' : 'Lock in lyrics'}
          </button>
          <button
            type="button"
            className="studio-generate splicer-render"
            disabled={!isLocked || Boolean(p.renderBlockedReason) || p.rendering}
            onClick={() => p.onRender(locked, premise.trim())}
          >
            <Sparkles size={20} />
            <span>{p.rendering ? 'Creating your music…' : `Create music with these lyrics · ${p.renderCost} credit${p.renderCost === 1 ? '' : 's'}`}</span>
          </button>
        </div>
        <p className="splicer-hint" data-testid="splicer-render-hint">
          {!compiled
            ? 'Add at least one section with words to lock in your lyrics.'
            : changedSinceLock
              ? 'You changed the master after locking it. Lock in again before you render.'
              : !isLocked
                ? 'Lock in your lyrics to send them to the song studio.'
                : p.renderBlockedReason
                  ? p.renderBlockedReason
                  : 'Rendering uses the genre, vocals and length chosen above.'}
        </p>
        <LyricOwnershipNotice />
      </div>
    </section>
  );
}
