import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, FastForward, X } from 'lucide-react';
import {
  DEPTH_META,
  DERAIL_REASONS,
  DerailReason,
  OutcomeMatch,
  TimeBlock,
  WorkDepth,
} from '../types';
import { formatTimeDisplay } from '../utils/time';
import { DepthIcon, DerailIcon, OutcomeIcon } from './DepthIcon';

interface CheckInModalProps {
  block: TimeBlock | null;
  pendingCount: number;
  use24Hour: boolean;
  onClose: () => void;
  onSubmitLog: (
    blockId: string,
    payload: {
      outcome: OutcomeMatch;
      actualDone: string;
      actualDepth: WorkDepth;
      derailReason?: DerailReason;
    }
  ) => void;
  onExtendBlock15m?: (blockId: string) => void;
}

export const CheckInModal: React.FC<CheckInModalProps> = ({
  block,
  pendingCount,
  use24Hour,
  onClose,
  onSubmitLog,
  onExtendBlock15m,
}) => {
  const [selectedOutcome, setSelectedOutcome] =
    useState<OutcomeMatch>('matched');
  const [actualDone, setActualDone] = useState('');
  const [actualDepth, setActualDepth] = useState<WorkDepth>('deep');
  const [derailReason, setDerailReason] = useState<DerailReason | undefined>(
    undefined
  );
  const [showExtraNote, setShowExtraNote] = useState(false);

  useEffect(() => {
    if (!block) return;
    const initOutcome =
      block.outcome === 'unlogged' ? 'matched' : block.outcome;
    setSelectedOutcome(initOutcome);
    setActualDone(block.actualDone || '');
    setActualDepth(block.actualDepth || block.plannedDepth);
    setDerailReason(block.derailReason);
    setShowExtraNote(Boolean(block.actualDone && initOutcome === 'matched'));
  }, [block]);

  if (!block) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fallbackText =
      selectedOutcome === 'matched'
        ? block.plannedJob
        : selectedOutcome === 'partial'
          ? `Did part of: ${block.plannedJob}`
          : 'Did something else';

    onSubmitLog(block.id, {
      outcome: selectedOutcome,
      actualDone: actualDone.trim() || fallbackText,
      actualDepth,
      derailReason: selectedOutcome === 'matched' ? undefined : derailReason,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md swiss-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 swiss-rule-b">
          <div className="flex items-center gap-2">
            <h2 className="font-editorial text-xl">How did it go?</h2>
            {pendingCount > 1 && (
              <span className="text-[10px] font-mono-time px-1.5 py-0.5 bg-[#FF3B1D] text-white">
                {pendingCount} left
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Planned summary */}
          <div className="space-y-1">
            <div className="text-[11px] font-mono-time text-neutral-400">
              {formatTimeDisplay(block.startTime, use24Hour)}–
              {formatTimeDisplay(block.endTime, use24Hour)} ·{' '}
              {DEPTH_META[block.plannedDepth].shortLabel}
            </div>
            <div className="text-base font-medium">{block.plannedJob}</div>
          </div>

          {/* 3 Symbol Choices */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'matched', label: 'Done' },
                { id: 'partial', label: 'Partly' },
                { id: 'pivoted', label: 'Changed' },
              ] as const
            ).map((opt) => {
              const selected = selectedOutcome === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSelectedOutcome(opt.id);
                    if (opt.id === 'matched') setActualDepth(block.plannedDepth);
                    if (opt.id === 'pivoted') setActualDepth('shallow');
                  }}
                  className={`py-3 px-2 border flex flex-col items-center gap-1.5 transition-colors ${
                    selected
                      ? 'border-neutral-900 dark:border-neutral-100 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950'
                      : 'border-neutral-300 dark:border-neutral-700 hover:border-neutral-500'
                  }`}
                >
                  <OutcomeIcon outcome={opt.id} className="w-4 h-4" />
                  <span className="text-xs font-medium">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Progressive Disclosure: Note & Reasons */}
          {selectedOutcome === 'matched' ? (
            <div>
              <button
                type="button"
                onClick={() => setShowExtraNote((v) => !v)}
                className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
              >
                {showExtraNote ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
                <span>{showExtraNote ? 'Hide note' : 'Add a note'}</span>
              </button>

              {showExtraNote && (
                <input
                  type="text"
                  value={actualDone}
                  onChange={(e) => setActualDone(e.target.value)}
                  placeholder="What did you finish?"
                  className="mt-2 w-full bg-transparent border-b border-neutral-300 dark:border-neutral-700 py-1.5 text-xs focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-100"
                />
              )}
            </div>
          ) : (
            <div className="space-y-4 pt-2 swiss-rule-t">
              <input
                type="text"
                required
                autoFocus
                value={actualDone}
                onChange={(e) => setActualDone(e.target.value)}
                placeholder={
                  selectedOutcome === 'partial'
                    ? 'What part did you get done?'
                    : 'What did you end up doing instead?'
                }
                className="w-full bg-transparent border-b border-neutral-300 dark:border-neutral-700 py-1.5 text-sm focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-100"
              />

              {/* Compact Symbol Reason Chips */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
                  Why? (Optional)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(DERAIL_REASONS) as DerailReason[]).map((key) => {
                    const active = derailReason === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          setDerailReason(active ? undefined : key)
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs border transition-colors ${
                          active
                            ? 'border-[#FF3B1D] text-[#FF3B1D] font-medium'
                            : 'border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:border-neutral-400'
                        }`}
                      >
                        <DerailIcon reason={key} />
                        <span>{DERAIL_REASONS[key].label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedOutcome === 'pivoted' && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400 mr-1">
                    Type:
                  </span>
                  {(['deep', 'shallow', 'break'] as WorkDepth[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setActualDepth(d)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs border transition-colors ${
                        actualDepth === d
                          ? 'border-neutral-900 dark:border-neutral-100 font-medium'
                          : 'border-neutral-200 dark:border-neutral-800 text-neutral-400'
                      }`}
                    >
                      <DepthIcon depth={d} className="w-3 h-3" />
                      {DEPTH_META[d].shortLabel}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between pt-3 swiss-rule-t">
            {onExtendBlock15m ? (
              <button
                type="button"
                onClick={() => {
                  onExtendBlock15m(block.id);
                  onClose();
                }}
                title="Add 15 more minutes and push later blocks"
                className="inline-flex items-center gap-1 text-xs font-mono-time text-neutral-500 hover:text-[#FF3B1D] transition-colors"
              >
                <FastForward className="w-3.5 h-3.5" />
                +15m more
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
              >
                Later
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold uppercase tracking-wider hover:opacity-90 transition-opacity"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
