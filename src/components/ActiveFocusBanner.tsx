import React, { useState } from 'react';
import {
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Play,
  Plus,
} from 'lucide-react';
import { DEPTH_META, TimeBlock } from '../types';
import {
  formatCountdown,
  formatTimeDisplay,
  parseTimeToMinutes,
} from '../utils/time';
import { DepthIcon } from './DepthIcon';

interface ActiveFocusBannerProps {
  activeBlock: TimeBlock | null;
  nextBlock: TimeBlock | null;
  nowSecondsOfDay: number;
  isToday: boolean;
  use24Hour: boolean;
  onQuickStartNow: () => void;
  onCheckInBlock: (block: TimeBlock) => void;
  onSimulateFinish: (block: TimeBlock) => void;
  onAddParkingThought: (text: string, block?: TimeBlock) => void;
}

export const ActiveFocusBanner: React.FC<ActiveFocusBannerProps> = ({
  activeBlock,
  nextBlock,
  nowSecondsOfDay,
  isToday,
  use24Hour,
  onQuickStartNow,
  onCheckInBlock,
  onSimulateFinish,
  onAddParkingThought,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [thoughtText, setThoughtText] = useState('');
  const [savedToast, setSavedToast] = useState(false);

  if (!isToday) return null;

  const handleCaptureThought = (e: React.FormEvent) => {
    e.preventDefault();
    if (!thoughtText.trim()) return;
    onAddParkingThought(thoughtText.trim(), activeBlock ?? undefined);
    setThoughtText('');
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1600);
  };

  if (!activeBlock) {
    return (
      <section className="swiss-card px-5 py-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-mono-time uppercase tracking-widest text-neutral-500">
            Now · Free time
          </div>
          <p className="text-sm font-medium mt-0.5 truncate">
            {nextBlock
              ? `Next: ${nextBlock.plannedJob} (${formatTimeDisplay(nextBlock.startTime, use24Hour)})`
              : 'No block running right now'}
          </p>
        </div>
        <button
          type="button"
          onClick={onQuickStartNow}
          className="inline-flex items-center gap-2 px-4 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold tracking-wide uppercase hover:opacity-90 transition-opacity shrink-0"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Start Now
        </button>
      </section>
    );
  }

  const startSec = parseTimeToMinutes(activeBlock.startTime) * 60;
  const endSec = parseTimeToMinutes(activeBlock.endTime) * 60;
  const totalSec = Math.max(60, endSec - startSec);
  const remainingSec = Math.max(0, endSec - nowSecondsOfDay);
  const pctRemaining = Math.max(0, Math.min(100, (remainingSec / totalSec) * 100));
  const depthMeta = DEPTH_META[activeBlock.plannedDepth];

  return (
    <section className="swiss-card overflow-hidden">
      <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
        {/* Left: Swiss Editorial Title */}
        <div className="space-y-2 min-w-0">
          <div className="flex items-center gap-2.5 text-xs font-mono-time uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
            <span className="w-2 h-2 rounded-full bg-[#FF3B1D] animate-pulse" />
            <span>Now</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <DepthIcon depth={activeBlock.plannedDepth} className="w-3.5 h-3.5" />
              {depthMeta.shortLabel}
            </span>
            <span>·</span>
            <span>
              {formatTimeDisplay(activeBlock.startTime, use24Hour)}–
              {formatTimeDisplay(activeBlock.endTime, use24Hour)}
            </span>
          </div>

          <h2 className="font-editorial text-2xl sm:text-3xl font-medium tracking-tight leading-snug break-words">
            {activeBlock.plannedJob}
          </h2>
        </div>

        {/* Right: Large Countdown + Minimal Symbol Controls */}
        <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
          <div className="text-left sm:text-right">
            <div className="text-3xl sm:text-4xl font-mono-time font-light tracking-tight">
              {formatCountdown(remainingSec)}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onCheckInBlock(activeBlock)}
              title="Done — log block"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              <Check className="w-4 h-4" />
              <span>Log</span>
            </button>

            <button
              type="button"
              onClick={() => onSimulateFinish(activeBlock)}
              title="Test end-of-block sound & alert"
              aria-label="Test end-of-block alert"
              className="p-2.5 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              <BellRing className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              title="Show goal & quick brain dump"
              aria-label="Toggle details and brain dump"
              className={`p-2.5 border transition-colors ${
                drawerOpen
                  ? 'border-neutral-900 dark:border-neutral-200 bg-neutral-100 dark:bg-neutral-800'
                  : 'border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              {drawerOpen ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Minimal 2px Swiss Hairline Progress Bar */}
      <div className="w-full h-[3px] bg-neutral-200 dark:bg-neutral-800">
        <div
          className="h-full bg-[#FF3B1D] transition-all duration-1000"
          style={{ width: `${pctRemaining}%` }}
        />
      </div>

      {/* Layer 2 (Expandable): Goal Note + Quick Thought Capture */}
      {drawerOpen && (
        <div className="px-5 sm:px-6 py-4 swiss-rule-t bg-neutral-50/70 dark:bg-neutral-900/50 space-y-3">
          {activeBlock.goalNote && (
            <div className="text-xs text-neutral-600 dark:text-neutral-300 flex items-center gap-2">
              <span className="font-mono-time uppercase text-[10px] tracking-wider text-neutral-400">
                Goal
              </span>
              <span>{activeBlock.goalNote}</span>
            </div>
          )}

          <form onSubmit={handleCaptureThought} className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-neutral-400 shrink-0" />
            <input
              type="text"
              value={thoughtText}
              onChange={(e) => setThoughtText(e.target.value)}
              placeholder="Save a random thought for later..."
              className="flex-1 bg-transparent border-b border-neutral-300 dark:border-neutral-700 py-1 text-xs focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {savedToast ? 'Saved' : 'Save'}
            </button>
          </form>
        </div>
      )}
    </section>
  );
};
