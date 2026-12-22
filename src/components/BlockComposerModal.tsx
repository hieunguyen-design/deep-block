import React, { useEffect, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Lock,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import {
  GoogleCalendarOption,
  resolveCanonicalCalendarId,
} from '../services/googleCalendar';
import { DEPTH_META, TimeBlock, WorkDepth } from '../types';
import {
  addMinutesToTime,
  computeDurationMinutes,
  minutesToTime,
  parseTimeToMinutes,
  snapMinutes,
} from '../utils/time';
import { DepthIcon } from './DepthIcon';

interface BlockComposerModalProps {
  isOpen: boolean;
  dateKey: string;
  initialBlock?: TimeBlock | null;
  suggestedStartTime?: string;
  writableCalendars?: GoogleCalendarOption[];
  defaultCalendarId?: string;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    date: string;
    startTime: string;
    endTime: string;
    plannedJob: string;
    plannedDepth: WorkDepth;
    goalNote?: string;
    calendarId?: string;
  }) => void;
  onDelete?: (id: string) => void;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90];

const QUICK_IDEAS: Record<WorkDepth, string[]> = {
  deep: ['Write main draft', 'Build core feature', 'Study / read notes'],
  shallow: ['Reply to messages', 'Clear emails', 'Quick errands'],
  break: ['Short walk', 'Lunch break', 'Stretch & water'],
};

export const BlockComposerModal: React.FC<BlockComposerModalProps> = ({
  isOpen,
  dateKey,
  initialBlock,
  suggestedStartTime,
  writableCalendars = [],
  defaultCalendarId = 'primary',
  onClose,
  onSave,
  onDelete,
}) => {
  const [plannedJob, setPlannedJob] = useState('');
  const [plannedDepth, setPlannedDepth] = useState<WorkDepth>('deep');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [goalNote, setGoalNote] = useState('');
  const [calendarId, setCalendarId] = useState('');
  const [showMore, setShowMore] = useState(false);

  const isReadOnlyEvent = Boolean(initialBlock?.googleReadOnly);

  useEffect(() => {
    if (!isOpen) return;
    const resolvedDefault = resolveCanonicalCalendarId(
      defaultCalendarId,
      writableCalendars
    );

    if (initialBlock) {
      setPlannedJob(initialBlock.plannedJob);
      setPlannedDepth(initialBlock.plannedDepth);
      setStartTime(initialBlock.startTime);
      setEndTime(initialBlock.endTime);
      setGoalNote(initialBlock.goalNote || '');
      setCalendarId(
        initialBlock.googleCalendarId
          ? resolveCanonicalCalendarId(
              initialBlock.googleCalendarId,
              writableCalendars
            )
          : resolvedDefault
      );
      setShowMore(Boolean(initialBlock.goalNote || initialBlock.googleReadOnly));
    } else {
      const now = new Date();
      const defaultStart =
        suggestedStartTime ||
        minutesToTime(snapMinutes(now.getHours() * 60 + now.getMinutes(), 15));
      setPlannedJob('');
      setPlannedDepth('deep');
      setStartTime(defaultStart);
      setEndTime(addMinutesToTime(defaultStart, 60));
      setGoalNote('');
      setCalendarId(resolvedDefault);
      setShowMore(false);
    }
  }, [
    isOpen,
    initialBlock,
    suggestedStartTime,
    defaultCalendarId,
    writableCalendars,
  ]);

  if (!isOpen) return null;

  const currentDuration = computeDurationMinutes(startTime, endTime);
  const selectedCalObj = writableCalendars.find((c) => c.id === calendarId);

  const handleSetStartNow = () => {
    if (isReadOnlyEvent) return;
    const now = new Date();
    const exactStart = minutesToTime(now.getHours() * 60 + now.getMinutes());
    setStartTime(exactStart);
    setEndTime(addMinutesToTime(exactStart, currentDuration));
  };

  const handleStartChange = (newStart: string) => {
    const prevDur = computeDurationMinutes(startTime, endTime);
    setStartTime(newStart);
    if (parseTimeToMinutes(newStart) >= parseTimeToMinutes(endTime)) {
      setEndTime(addMinutesToTime(newStart, prevDur));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!plannedJob.trim()) return;
    const validEnd =
      parseTimeToMinutes(endTime) > parseTimeToMinutes(startTime)
        ? endTime
        : addMinutesToTime(startTime, 30);

    onSave({
      id: initialBlock?.id,
      date: initialBlock?.date || dateKey,
      startTime,
      endTime: validEnd,
      plannedJob: plannedJob.trim(),
      plannedDepth,
      goalNote: goalNote.trim() || undefined,
      calendarId: calendarId || undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md swiss-card shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 swiss-rule-b">
          <h2 className="font-editorial text-xl">
            {initialBlock ? 'Edit Block' : 'Plan a Block'}
          </h2>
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
          {isReadOnlyEvent && (
            <div className="flex items-center gap-2 px-3 py-2 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>
                Read-only event ({initialBlock?.googleCalendarName || 'Shared'}) — you can still tag its focus type or goal locally.
              </span>
            </div>
          )}

          {/* 1. Symbol Type Selector */}
          <div className="grid grid-cols-3 gap-2">
            {(['deep', 'shallow', 'break'] as WorkDepth[]).map((depth) => {
              const meta = DEPTH_META[depth];
              const selected = plannedDepth === depth;
              return (
                <button
                  key={depth}
                  type="button"
                  title={meta.hint}
                  onClick={() => setPlannedDepth(depth)}
                  className={`py-2.5 px-3 border flex items-center justify-center gap-2 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-neutral-900 dark:border-neutral-100 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950'
                      : 'border-neutral-300 dark:border-neutral-700 hover:border-neutral-500'
                  }`}
                >
                  <DepthIcon depth={depth} className="w-3.5 h-3.5" />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* 2. Task Input */}
          <div>
            <input
              type="text"
              required
              autoFocus={!isReadOnlyEvent}
              disabled={isReadOnlyEvent}
              value={plannedJob}
              onChange={(e) => setPlannedJob(e.target.value)}
              placeholder="What will you do?"
              className="w-full bg-transparent border-b border-neutral-300 dark:border-neutral-700 py-2 text-base font-medium placeholder:text-neutral-400 focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-100 disabled:opacity-60"
            />
          </div>

          {/* 3. Calendar Selector (Notion Calendar style, when Google connected) */}
          {!isReadOnlyEvent && writableCalendars.length > 0 && (
            <div className="flex items-center gap-2.5">
              <span
                className="w-3 h-3 shrink-0"
                style={{
                  backgroundColor:
                    selectedCalObj?.backgroundColor || '#FF3B1D',
                }}
              />
              <Calendar className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <select
                value={calendarId}
                onChange={(e) => setCalendarId(e.target.value)}
                aria-label="Calendar"
                className="flex-1 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-medium focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-100"
              >
                {writableCalendars.map((cal) => (
                  <option
                    key={cal.id}
                    value={cal.id}
                    className="bg-white dark:bg-neutral-900"
                  >
                    {cal.summary}
                    {cal.primary ? ' (Primary)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 4. Time & Length */}
          {!isReadOnlyEvent && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
                  Time · {currentDuration}m
                </span>
                <button
                  type="button"
                  onClick={handleSetStartNow}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#FF3B1D] hover:underline"
                >
                  <Play className="w-3 h-3 fill-current" />
                  Start now
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => handleStartChange(e.target.value)}
                  aria-label="Start time"
                  className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono-time text-sm"
                />
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  aria-label="End time"
                  className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 bg-transparent font-mono-time text-sm"
                />
              </div>

              <div className="flex gap-1.5">
                {DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setEndTime(addMinutesToTime(startTime, mins))}
                    className={`flex-1 py-1.5 text-xs font-mono-time border transition-colors ${
                      currentDuration === mins
                        ? 'border-[#FF3B1D] text-[#FF3B1D] font-semibold'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:border-neutral-400'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Layer 2 Toggle: Optional small goal & quick ideas */}
          <div>
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
            >
              {showMore ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>
                {showMore
                  ? 'Hide extras'
                  : isReadOnlyEvent
                    ? 'Add personal goal'
                    : 'Add small goal or pick an idea'}
              </span>
            </button>

            {showMore && (
              <div className="mt-3 space-y-3 pt-3 swiss-rule-t">
                {!isReadOnlyEvent && (
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_IDEAS[plannedDepth].map((idea) => (
                      <button
                        key={idea}
                        type="button"
                        onClick={() => setPlannedJob(idea)}
                        className="text-[11px] px-2.5 py-1 border border-neutral-200 dark:border-neutral-800 hover:border-neutral-500 transition-colors"
                      >
                        {idea}
                      </button>
                    ))}
                  </div>
                )}

                <input
                  type="text"
                  value={goalNote}
                  onChange={(e) => setGoalNote(e.target.value)}
                  placeholder="Small goal (e.g., finish 2 paragraphs)"
                  className="w-full bg-transparent border-b border-neutral-300 dark:border-neutral-700 py-1.5 text-xs placeholder:text-neutral-400 focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-100"
                />
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between pt-3 swiss-rule-t">
            {initialBlock && onDelete && !isReadOnlyEvent ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(initialBlock.id);
                  onClose();
                }}
                title="Delete block"
                aria-label="Delete block"
                className="p-2 text-neutral-400 hover:text-[#FF3B1D] transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
              >
                Cancel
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
