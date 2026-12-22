import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
  Pencil,
  Plus,
} from 'lucide-react';
import { DEPTH_META, DERAIL_REASONS, TimeBlock } from '../types';
import {
  BlockTemporalStatus,
  formatDuration,
  formatTimeDisplay,
  getBlockStatus,
  minutesToTime,
} from '../utils/time';
import { DepthIcon, DerailIcon, OutcomeIcon } from './DepthIcon';

interface SplitDayTimelineProps {
  blocks: TimeBlock[];
  dateKey: string;
  nowDateKey: string;
  nowMinutesExact: number;
  use24Hour: boolean;
  onAddBlock: (suggestedStartTime?: string) => void;
  onEditBlock: (block: TimeBlock) => void;
  onLogBlock: (block: TimeBlock) => void;
}

const OUTCOME_LABEL: Record<TimeBlock['outcome'], string> = {
  matched: 'Done',
  partial: 'Partly',
  pivoted: 'Changed',
  unlogged: 'Unlogged',
};

export const SplitDayTimeline: React.FC<SplitDayTimelineProps> = ({
  blocks,
  dateKey,
  nowDateKey,
  nowMinutesExact,
  use24Hour,
  onAddBlock,
  onEditBlock,
  onLogBlock,
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const sorted = [...blocks].sort((a, b) =>
    a.startTime.localeCompare(b.startTime)
  );
  const isToday = dateKey === nowDateKey;

  if (sorted.length === 0) {
    return (
      <div className="swiss-card p-10 text-center space-y-4">
        <p className="font-editorial text-xl text-neutral-700 dark:text-neutral-300">
          Empty day
        </p>
        <button
          type="button"
          onClick={() => onAddBlock()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold uppercase tracking-wider hover:opacity-90 transition-opacity"
        >
          <Plus className="w-4 h-4" />
          Add Block
        </button>
      </div>
    );
  }

  return (
    <div className="swiss-card divide-y divide-[#dfddd6] dark:divide-[#262626]">
      {/* Minimal Swiss Table Header */}
      <div className="hidden sm:grid sm:grid-cols-12 gap-4 px-5 py-2.5 text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
        <div className="col-span-3">Time</div>
        <div className="col-span-6">Plan</div>
        <div className="col-span-3 text-right">Actual</div>
      </div>

      {sorted.map((block, index) => {
        const status: BlockTemporalStatus = getBlockStatus(
          block,
          nowDateKey,
          nowMinutesExact
        );
        const depthMeta = DEPTH_META[block.plannedDepth];
        const wasRevised =
          block.originalStartTime &&
          (block.originalStartTime !== block.startTime ||
            block.originalEndTime !== block.endTime);

        const hasDetails = Boolean(
          block.goalNote ||
            wasRevised ||
            (block.outcome !== 'unlogged' && block.actualDone) ||
            block.derailReason ||
            block.googleHtmlLink ||
            block.googleCalendarName
        );
        const isExpanded = Boolean(expandedIds[block.id]);

        const nextBlock = sorted[index + 1];
        const hasGapAfter = nextBlock && nextBlock.startTime > block.endTime;

        return (
          <React.Fragment key={block.id}>
            <div
              className={`transition-colors ${
                status === 'active'
                  ? 'bg-neutral-900/[0.03] dark:bg-white/[0.04]'
                  : ''
              }`}
            >
              {/* Layer 1: Clean Single Editorial Row */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 px-5 py-3.5 items-center">
                {/* Col 1: Time + Calendar Color Pip */}
                <div className="sm:col-span-3 flex items-center gap-2 font-mono-time text-xs text-neutral-600 dark:text-neutral-400">
                  {status === 'active' ? (
                    <span
                      className="w-2 h-2 rounded-full bg-[#FF3B1D] shrink-0"
                      title="Running now"
                    />
                  ) : block.googleCalendarColor ? (
                    <span
                      className="w-2 h-2 shrink-0"
                      style={{ backgroundColor: block.googleCalendarColor }}
                      title={
                        block.googleCalendarName
                          ? `Calendar: ${block.googleCalendarName}`
                          : 'Synced with Google Calendar'
                      }
                    />
                  ) : null}
                  <span className="font-medium text-neutral-900 dark:text-neutral-100">
                    {formatTimeDisplay(block.startTime, use24Hour)}
                  </span>
                  <span className="text-neutral-400">–</span>
                  <span>{formatTimeDisplay(block.endTime, use24Hour)}</span>
                </div>

                {/* Col 2: Icon Symbol + Planned Job */}
                <div className="sm:col-span-6 flex items-center gap-2.5 min-w-0">
                  <span
                    title={`${depthMeta.label} (${formatDuration(block.durationMinutes)})`}
                    className={`w-6 h-6 flex items-center justify-center border border-neutral-200 dark:border-neutral-800 shrink-0 ${
                      block.plannedDepth === 'deep'
                        ? 'text-[#FF3B1D]'
                        : block.plannedDepth === 'shallow'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    <DepthIcon
                      depth={block.plannedDepth}
                      className="w-3.5 h-3.5"
                    />
                  </span>

                  <span className="text-sm font-medium truncate">
                    {block.plannedJob}
                  </span>

                  {wasRevised && (
                    <span
                      title={`Moved from ${block.originalStartTime}`}
                      className="text-neutral-400 shrink-0"
                    >
                      <History className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>

                {/* Col 3: Compact Outcome Symbol + Layer Toggle */}
                <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                  {block.outcome === 'unlogged' ? (
                    status === 'past' ? (
                      <button
                        type="button"
                        onClick={() => onLogBlock(block)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#FF3B1D] text-white text-xs font-medium hover:opacity-90 transition-opacity"
                        title="Block ended — log what you did"
                      >
                        <span>Log</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onLogBlock(block)}
                        title="Log block"
                        className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
                      >
                        <OutcomeIcon outcome="unlogged" className="w-4 h-4" />
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => onLogBlock(block)}
                      title={`${OUTCOME_LABEL[block.outcome]} — click to update`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border transition-colors ${
                        block.outcome === 'matched'
                          ? 'border-emerald-600/40 text-emerald-700 dark:text-emerald-400'
                          : block.outcome === 'partial'
                            ? 'border-amber-500/50 text-amber-700 dark:text-amber-400'
                            : 'border-neutral-400 text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      <OutcomeIcon
                        outcome={block.outcome}
                        className="w-3.5 h-3.5"
                      />
                      <span>{OUTCOME_LABEL[block.outcome]}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onEditBlock(block)}
                    title={
                      block.googleReadOnly
                        ? 'Tag focus type or personal goal'
                        : 'Edit block'
                    }
                    aria-label="Edit block"
                    className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  {hasDetails && (
                    <button
                      type="button"
                      onClick={() => toggleExpand(block.id)}
                      title={isExpanded ? 'Hide details' : 'Show details'}
                      aria-label="Toggle block details"
                      className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Layer 2: Progressive Disclosure Details */}
              {isExpanded && hasDetails && (
                <div className="px-5 pb-4 pt-1 sm:pl-[27%] space-y-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                  {block.goalNote && (
                    <div>
                      <span className="font-mono-time uppercase text-[10px] tracking-wider text-neutral-400 mr-2">
                        Goal
                      </span>
                      {block.goalNote}
                    </div>
                  )}
                  {block.outcome !== 'unlogged' && block.actualDone && (
                    <div>
                      <span className="font-mono-time uppercase text-[10px] tracking-wider text-neutral-400 mr-2">
                        What happened
                      </span>
                      <span className="text-neutral-900 dark:text-neutral-200">
                        {block.actualDone}
                      </span>
                    </div>
                  )}
                  {block.derailReason && (
                    <div className="inline-flex items-center gap-1.5 text-neutral-500">
                      <DerailIcon reason={block.derailReason} />
                      <span>{DERAIL_REASONS[block.derailReason].label}</span>
                    </div>
                  )}
                  {wasRevised && (
                    <div className="font-mono-time text-[11px] text-neutral-400">
                      Originally planned {block.originalStartTime}–
                      {block.originalEndTime}
                    </div>
                  )}
                  {(block.googleCalendarName || block.googleHtmlLink) && (
                    <div className="flex items-center gap-2 font-mono-time text-[11px] text-neutral-400">
                      {block.googleCalendarColor && (
                        <span
                          className="w-2 h-2 inline-block shrink-0"
                          style={{ backgroundColor: block.googleCalendarColor }}
                        />
                      )}
                      {block.googleCalendarName && (
                        <span>{block.googleCalendarName}</span>
                      )}
                      {block.googleHtmlLink && (
                        <a
                          href={block.googleHtmlLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-neutral-500 hover:text-[#FF3B1D] transition-colors"
                        >
                          <span>Open in Google Calendar</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Minimal Open Time Slot Action */}
            {hasGapAfter && (
              <div className="px-5 py-1.5 bg-neutral-50/80 dark:bg-neutral-900/40 flex items-center justify-between text-[11px] text-neutral-400">
                <span className="font-mono-time">
                  {formatTimeDisplay(block.endTime, use24Hour)}–
                  {formatTimeDisplay(nextBlock.startTime, use24Hour)} open
                </span>
                <button
                  type="button"
                  onClick={() => onAddBlock(block.endTime)}
                  title="Plan this open time"
                  className="inline-flex items-center gap-1 text-neutral-600 dark:text-neutral-300 hover:text-[#FF3B1D] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Plan</span>
                </button>
              </div>
            )}
          </React.Fragment>
        );
      })}

      {/* Minimal Bottom Row */}
      <div className="px-5 py-3 flex justify-between items-center bg-neutral-50/50 dark:bg-neutral-900/30">
        <span className="text-[11px] font-mono-time text-neutral-400">
          {sorted.length} {sorted.length === 1 ? 'block' : 'blocks'}
        </span>
        <button
          type="button"
          onClick={() => {
            const lastEnd = sorted[sorted.length - 1]?.endTime;
            const fallback = isToday
              ? minutesToTime(Math.round(nowMinutesExact))
              : '09:00';
            onAddBlock(lastEnd || fallback);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider hover:text-[#FF3B1D] transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Block
        </button>
      </div>
    </div>
  );
};
