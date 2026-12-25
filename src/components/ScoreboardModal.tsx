import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Trophy, X } from 'lucide-react';
import {
  fetchGlobalScores,
  type GlobalScoreEntry,
  type ScorePeriod,
} from '../api/scoreboard';
import type { HighScoreEntry } from '../game/types';
import { PanelBolts } from './TorxScrew';

type BoardTab = 'all' | 'week' | 'local';

interface ScoreboardModalProps {
  clientId: string;
  localScores: HighScoreEntry[];
  initialTab?: BoardTab;
  onClose: () => void;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const ScoreboardModal: React.FC<ScoreboardModalProps> = ({
  clientId,
  localScores,
  initialTab = 'all',
  onClose,
}) => {
  const [tab, setTab] = useState<BoardTab>(initialTab);
  const [entries, setEntries] = useState<GlobalScoreEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const loadPeriod = useCallback(async (period: ScorePeriod) => {
    setLoading(true);
    setError(null);
    const res = await fetchGlobalScores(period, 25);
    if (res.ok) {
      setEntries(res.data.entries);
      setTotal(res.data.total);
    } else {
      setError(res.error);
      setEntries([]);
      setTotal(0);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (tab === 'all' || tab === 'week') {
      void loadPeriod(tab);
    }
  }, [tab, loadPeriod]);

  useEffect(() => {
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const first = dialogRef.current?.querySelector<HTMLElement>('button');
    first?.focus();
    return () => {
      prevFocusRef.current?.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.code === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled])'),
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="modal-card scoreboard-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="scoreboard-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <PanelBolts />
        <div className="modal-header">
          <div>
            <h2 id="scoreboard-modal-title" className="modal-title-icon">
              <Trophy size={18} aria-hidden="true" /> Global Scoreboard
            </h2>
            <p className="modal-sub">
              Server-verified Ranked runs (Level 1 · Gravity Shifts ON · Exotic Pieces ON)
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close scoreboard">
            <X size={18} />
          </button>
        </div>

        <div className="scoreboard-toolbar">
          <div className="segmented-row scoreboard-tabs" role="tablist">
            {(
              [
                ['all', 'All-Time'],
                ['week', 'Weekly (7d)'],
                ['local', 'Local'],
              ] as Array<[BoardTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={`seg-btn ${tab === id ? 'active' : ''}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {tab !== 'local' && (
            <button
              className="icon-btn"
              onClick={() => void loadPeriod(tab)}
              aria-label="Refresh leaderboard"
              title="Refresh"
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>
          )}
        </div>

        <div className="modal-body scoreboard-body">
          {tab === 'local' ? (
            localScores.length === 0 ? (
              <div className="sb-empty">No local scores recorded yet. Play a round!</div>
            ) : (
              <table className="sb-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Score</th>
                    <th>Lv</th>
                    <th>Lines</th>
                    <th>Shifts</th>
                    <th>Exotics</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {localScores.map((entry, idx) => (
                    <tr key={entry.id}>
                      <td className="sb-rank">#{idx + 1}</td>
                      <td className="sb-score">{entry.score.toLocaleString()}</td>
                      <td>{entry.level}</td>
                      <td>{entry.lines}</td>
                      <td>{entry.gravityShifts}</td>
                      <td>{entry.exoticsPlaced}</td>
                      <td className="sb-date">{formatShortDate(entry.dateIso)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : loading ? (
            <div className="sb-empty">Loading verified scores…</div>
          ) : error ? (
            <div className="sb-error" role="alert">
              {error}
            </div>
          ) : entries.length === 0 ? (
            <div className="sb-empty">
              {tab === 'week'
                ? 'No verified runs this week yet — claim #1!'
                : 'No verified runs yet — be the first on the board!'}
            </div>
          ) : (
            <>
              <div className="sb-meta-bar">
                <span>
                  Showing top {entries.length} of {total.toLocaleString()} verified{' '}
                  {total === 1 ? 'run' : 'runs'}
                </span>
              </div>
              <table className="sb-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Handle</th>
                    <th>Score</th>
                    <th>Lv</th>
                    <th>Lines</th>
                    <th>Shifts</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, idx) => {
                    const isSelf = entry.clientId === clientId;
                    return (
                      <tr key={entry.id} className={isSelf ? 'is-self' : ''}>
                        <td className="sb-rank">#{idx + 1}</td>
                        <td className="sb-handle">
                          <span>{entry.handle}</span>
                          {isSelf && <span className="you-pill">YOU</span>}
                        </td>
                        <td className="sb-score">{entry.score.toLocaleString()}</td>
                        <td>{entry.level}</td>
                        <td>{entry.lines}</td>
                        <td>{entry.gravityShifts}</td>
                        <td className="sb-date">{formatShortDate(entry.createdAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </div>

        <div className="modal-footer">
          <span className="field-hint" style={{ margin: 0 }}>
            Multiple entries per player allowed · Replay-verified
          </span>
          <button className="primary-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
