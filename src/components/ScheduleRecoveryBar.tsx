import React from 'react';
import { Bell, FastForward, Rewind } from 'lucide-react';

interface ScheduleRecoveryBarProps {
  unloggedPastCount: number;
  upcomingCount: number;
  onCatchUpUnlogged: () => void;
  onShiftUpcoming: (minutesDelta: number) => void;
}

export const ScheduleRecoveryBar: React.FC<ScheduleRecoveryBarProps> = ({
  unloggedPastCount,
  upcomingCount,
  onCatchUpUnlogged,
  onShiftUpcoming,
}) => {
  if (unloggedPastCount === 0 && upcomingCount === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-2 swiss-rule-b text-xs">
      {unloggedPastCount > 0 ? (
        <button
          type="button"
          onClick={onCatchUpUnlogged}
          className="inline-flex items-center gap-2 font-medium text-[#FF3B1D] hover:underline"
        >
          <Bell className="w-3.5 h-3.5" />
          <span>
            {unloggedPastCount} finished {unloggedPastCount === 1 ? 'block' : 'blocks'} to log
          </span>
        </button>
      ) : (
        <span className="text-neutral-400 font-mono-time text-[11px] uppercase tracking-wider">
          Move later blocks
        </span>
      )}

      {upcomingCount > 0 && (
        <div className="flex items-center gap-1 ml-auto font-mono-time">
          <button
            type="button"
            onClick={() => onShiftUpcoming(-15)}
            title="Move upcoming blocks 15m earlier"
            className="inline-flex items-center gap-1 px-2 py-1 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
          >
            <Rewind className="w-3 h-3" />
            -15m
          </button>
          <button
            type="button"
            onClick={() => onShiftUpcoming(15)}
            title="Push upcoming blocks 15m later"
            className="inline-flex items-center gap-1 px-2 py-1 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
          >
            <FastForward className="w-3 h-3" />
            +15m
          </button>
          <button
            type="button"
            onClick={() => onShiftUpcoming(30)}
            title="Push upcoming blocks 30m later"
            className="inline-flex items-center gap-1 px-2 py-1 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 transition-colors"
          >
            <FastForward className="w-3 h-3" />
            +30m
          </button>
        </div>
      )}
    </div>
  );
};
