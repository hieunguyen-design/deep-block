import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { DailyShutdown } from '../types';
import { DayMetrics, formatDuration } from '../utils/time';

interface ShutdownRitualModalProps {
  isOpen: boolean;
  dateKey: string;
  metrics: DayMetrics;
  openParkingCount: number;
  existing?: DailyShutdown;
  onClose: () => void;
  onSaveShutdown: (shutdown: DailyShutdown) => void;
}

export const ShutdownRitualModal: React.FC<ShutdownRitualModalProps> = ({
  isOpen,
  dateKey,
  metrics,
  openParkingCount,
  existing,
  onClose,
  onSaveShutdown,
}) => {
  const [unloggedReviewed, setUnloggedReviewed] = useState(false);
  const [parkingLotTriaged, setParkingLotTriaged] = useState(false);
  const [tomorrowTopJob, setTomorrowTopJob] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setUnloggedReviewed(
      existing?.unloggedReviewed ?? metrics.unloggedPastBlocks === 0
    );
    setParkingLotTriaged(existing?.parkingLotTriaged ?? openParkingCount === 0);
    setTomorrowTopJob(existing?.tomorrowTopJob || '');
  }, [isOpen, existing, metrics.unloggedPastBlocks, openParkingCount]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveShutdown({
      date: dateKey,
      unloggedReviewed,
      parkingLotTriaged,
      tomorrowTopJob: tomorrowTopJob.trim() || undefined,
      completedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-sm swiss-card shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 swiss-rule-b">
          <h2 className="font-editorial text-xl">Wrap Up Day</h2>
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
          {/* Brief recap */}
          <div className="flex items-baseline justify-between swiss-rule-b pb-3">
            <span className="text-xs text-neutral-500">Today</span>
            <span className="font-mono-time text-sm">
              {formatDuration(metrics.actualDeepMinutes)} focus ·{' '}
              {metrics.adherencePercent !== null
                ? `${metrics.adherencePercent}%`
                : '—'}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={unloggedReviewed}
                onChange={(e) => setUnloggedReviewed(e.target.checked)}
                className="w-4 h-4 accent-neutral-900"
              />
              <span>Checked today&apos;s blocks</span>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={parkingLotTriaged}
                onChange={(e) => setParkingLotTriaged(e.target.checked)}
                className="w-4 h-4 accent-neutral-900"
              />
              <span>Saved loose thoughts ({openParkingCount} in Brain Dump)</span>
            </label>
          </div>

          <div>
            <input
              type="text"
              value={tomorrowTopJob}
              onChange={(e) => setTomorrowTopJob(e.target.value)}
              placeholder="First task for tomorrow (optional)"
              className="w-full bg-transparent border-b border-neutral-300 dark:border-neutral-700 py-1.5 text-xs focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 swiss-rule-t">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs text-neutral-500"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold uppercase tracking-wider hover:opacity-90 transition-opacity"
            >
              <Check className="w-3.5 h-3.5" />
              Done for today
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
