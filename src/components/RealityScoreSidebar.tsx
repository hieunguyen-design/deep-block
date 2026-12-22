import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  Moon,
  Target,
} from 'lucide-react';
import { DERAIL_REASONS, DerailReason, TimeBlock } from '../types';
import {
  DayMetrics,
  addDaysToDateKey,
  calculateDayMetrics,
  formatDuration,
} from '../utils/time';
import { DerailIcon, OutcomeIcon } from './DepthIcon';

interface RealityScoreSidebarProps {
  metrics: DayMetrics;
  allBlocks: TimeBlock[];
  currentDateKey: string;
  nowDateKey: string;
  nowMinutesExact: number;
  isShutdownComplete: boolean;
  onOpenShutdownRitual: () => void;
}

export const RealityScoreSidebar: React.FC<RealityScoreSidebarProps> = ({
  metrics,
  allBlocks,
  currentDateKey,
  nowDateKey,
  nowMinutesExact,
  isShutdownComplete,
  onOpenShutdownRitual,
}) => {
  const [showMoreStats, setShowMoreStats] = useState(false);

  const {
    adherencePercent,
    plannedDeepMinutes,
    actualDeepMinutes,
    matchedCount,
    partialCount,
    pivotedCount,
    derailCounts,
  } = metrics;

  const deepRatio =
    plannedDeepMinutes > 0
      ? Math.min(100, Math.round((actualDeepMinutes / plannedDeepMinutes) * 100))
      : 0;

  const overbookedDeepWarning = plannedDeepMinutes > 240;

  const activeDerails = (Object.keys(derailCounts) as DerailReason[])
    .filter((k) => derailCounts[k] > 0)
    .sort((a, b) => derailCounts[b] - derailCounts[a]);

  const last7Days = Array.from({ length: 7 }, (_, idx) => {
    const dKey = addDaysToDateKey(currentDateKey, -(6 - idx));
    const dayBlocks = allBlocks.filter((b) => b.date === dKey);
    const m = calculateDayMetrics(dayBlocks, nowDateKey, nowMinutesExact);
    const dayLabel = new Date(
      Number(dKey.slice(0, 4)),
      Number(dKey.slice(5, 7)) - 1,
      Number(dKey.slice(8, 10))
    ).toLocaleDateString('en-US', { weekday: 'narrow' });
    return {
      dKey,
      dayLabel,
      adherence: m.adherencePercent,
      deepMins: m.actualDeepMinutes,
    };
  });

  return (
    <div className="space-y-4">
      {/* Main Swiss Metric Card */}
      <div className="swiss-card">
        <div className="p-5 grid grid-cols-2 gap-4 swiss-rule-b">
          {/* Metric 1: On Track % */}
          <div>
            <div className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
              On Track
            </div>
            <div className="text-3xl sm:text-4xl font-mono-time font-light mt-1">
              {adherencePercent !== null ? `${adherencePercent}%` : '—'}
            </div>
            <div className="flex items-center gap-3 mt-2 text-xs font-mono-time text-neutral-500">
              <span
                className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400"
                title="Done as planned"
              >
                <OutcomeIcon outcome="matched" className="w-3.5 h-3.5" />
                {matchedCount}
              </span>
              <span
                className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400"
                title="Partly done"
              >
                <OutcomeIcon outcome="partial" className="w-3.5 h-3.5" />
                {partialCount}
              </span>
              <span
                className="inline-flex items-center gap-1 text-neutral-500"
                title="Did something else"
              >
                <OutcomeIcon outcome="pivoted" className="w-3.5 h-3.5" />
                {pivotedCount}
              </span>
            </div>
          </div>

          {/* Metric 2: Focus Hours */}
          <div className="border-l border-[#dfddd6] dark:border-[#262626] pl-4">
            <div className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400 flex items-center gap-1">
              <Target className="w-3 h-3 text-[#FF3B1D]" />
              Focus
            </div>
            <div className="text-2xl sm:text-3xl font-mono-time font-light mt-1">
              {formatDuration(actualDeepMinutes)}
            </div>
            <div className="text-xs font-mono-time text-neutral-400 mt-1">
              of {formatDuration(plannedDeepMinutes)}
            </div>
            <div className="w-full h-1 bg-neutral-200 dark:bg-neutral-800 mt-2">
              <div
                className="h-full bg-[#FF3B1D] transition-all duration-500"
                style={{ width: `${deepRatio}%` }}
              />
            </div>
          </div>
        </div>

        {/* Toggle Button for Layer 2 Details */}
        <button
          type="button"
          onClick={() => setShowMoreStats((v) => !v)}
          className="w-full px-5 py-2.5 flex items-center justify-between text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
        >
          <span className="font-mono-time uppercase text-[10px] tracking-widest">
            {showMoreStats ? 'Less' : '7-day history & insights'}
          </span>
          {showMoreStats ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>

        {/* Layer 2: Expanded Stats */}
        {showMoreStats && (
          <div className="px-5 pb-5 pt-2 swiss-rule-t space-y-4">
            {/* 7-Day Minimal Bar Chart */}
            <div>
              <div className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400 mb-2">
                Past 7 Days
              </div>
              <div className="grid grid-cols-7 gap-2 items-end h-16">
                {last7Days.map((item) => {
                  const isSelected = item.dKey === currentDateKey;
                  const heightPct =
                    item.adherence !== null ? Math.max(12, item.adherence) : 6;
                  return (
                    <div
                      key={item.dKey}
                      className="flex flex-col items-center gap-1 h-full justify-end"
                    >
                      <div className="w-full flex-1 flex items-end justify-center">
                        <div
                          title={
                            item.adherence !== null
                              ? `${item.dKey}: ${item.adherence}% on track`
                              : `${item.dKey}: Not logged`
                          }
                          className={`w-full max-w-[16px] transition-all ${
                            item.adherence === null
                              ? 'bg-neutral-200 dark:bg-neutral-800'
                              : isSelected
                                ? 'bg-[#FF3B1D]'
                                : 'bg-neutral-900 dark:bg-neutral-200'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span
                        className={`text-[10px] font-mono-time ${
                          isSelected
                            ? 'font-bold text-[#FF3B1D]'
                            : 'text-neutral-400'
                        }`}
                      >
                        {item.dayLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Off-track reasons */}
            {activeDerails.length > 0 && (
              <div className="space-y-1.5 pt-2 swiss-rule-t">
                <div className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
                  What got in the way
                </div>
                {activeDerails.map((reason) => (
                  <div
                    key={reason}
                    className="flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-300"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <DerailIcon reason={reason} />
                      {DERAIL_REASONS[reason].label}
                    </span>
                    <span className="font-mono-time">{derailCounts[reason]}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Friendly 4-hour tip */}
            {overbookedDeepWarning && (
              <div className="flex items-start gap-2 pt-2 swiss-rule-t text-xs text-neutral-500">
                <Info className="w-4 h-4 text-[#FF3B1D] shrink-0 mt-0.5" />
                <span>
                  More than 4 hours of heavy focus in one day is tough. Adding short breaks helps you finish strong.
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Wrap Up Day Action */}
      <button
        type="button"
        onClick={onOpenShutdownRitual}
        className="w-full swiss-card px-5 py-3.5 flex items-center justify-between hover:border-neutral-900 dark:hover:border-neutral-400 transition-colors"
      >
        <div className="flex items-center gap-2.5 text-xs font-medium">
          {isShutdownComplete ? (
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Moon className="w-4 h-4 text-neutral-500" />
          )}
          <span>{isShutdownComplete ? 'Day wrapped up' : 'Wrap up day'}</span>
        </div>
        <span className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
          {isShutdownComplete ? 'Done' : 'Review'}
        </span>
      </button>
    </div>
  );
};
