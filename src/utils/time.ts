import { DerailReason, TimeBlock } from '../types';

export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return toDateKey(dt);
}

export function formatReadableDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const todayKey = toDateKey(new Date());
  const prefix =
    dateKey === todayKey
      ? 'Today · '
      : dateKey === addDaysToDateKey(todayKey, -1)
        ? 'Yesterday · '
        : dateKey === addDaysToDateKey(todayKey, 1)
          ? 'Tomorrow · '
          : '';
  return (
    prefix +
    dt.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    })
  );
}

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  return Math.max(0, Math.min(24 * 60, h * 60 + m));
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function computeDurationMinutes(startTime: string, endTime: string): number {
  return Math.max(5, parseTimeToMinutes(endTime) - parseTimeToMinutes(startTime));
}

export function addMinutesToTime(hhmm: string, delta: number): string {
  return minutesToTime(parseTimeToMinutes(hhmm) + delta);
}

export function formatTimeDisplay(hhmm: string, use24Hour = false): string {
  if (use24Hour) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr) || 0;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${period}`;
}

export function formatDuration(mins: number): string {
  if (mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function formatCountdown(remainingSeconds: number): string {
  const safe = Math.max(0, Math.floor(remainingSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getNowMinutesExact(now: Date = new Date()): number {
  return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
}

export function snapMinutes(mins: number, step = 15): number {
  return Math.round(mins / step) * step;
}

export type BlockTemporalStatus = 'past' | 'active' | 'upcoming';

export function getBlockStatus(
  block: TimeBlock,
  nowDateKey: string,
  nowMinutesExact: number
): BlockTemporalStatus {
  if (block.date < nowDateKey) return 'past';
  if (block.date > nowDateKey) return 'upcoming';

  const start = parseTimeToMinutes(block.startTime);
  const end = parseTimeToMinutes(block.endTime);
  if (nowMinutesExact >= end) return 'past';
  if (nowMinutesExact >= start && nowMinutesExact < end) return 'active';
  return 'upcoming';
}

export interface DayMetrics {
  totalBlocks: number;
  loggedBlocks: number;
  unloggedPastBlocks: number;
  totalPlannedMinutes: number;
  totalLoggedMinutes: number;
  adherencePercent: number | null; // null when nothing logged yet
  plannedDeepMinutes: number;
  actualDeepMinutes: number;
  plannedShallowMinutes: number;
  actualShallowMinutes: number;
  matchedCount: number;
  partialCount: number;
  pivotedCount: number;
  derailCounts: Record<DerailReason, number>;
}

export function calculateDayMetrics(
  blocks: TimeBlock[],
  nowDateKey: string,
  nowMinutesExact: number
): DayMetrics {
  let totalPlannedMinutes = 0;
  let totalLoggedMinutes = 0;
  let weightedMatchedMinutes = 0;
  let plannedDeepMinutes = 0;
  let actualDeepMinutes = 0;
  let plannedShallowMinutes = 0;
  let actualShallowMinutes = 0;
  let loggedBlocks = 0;
  let unloggedPastBlocks = 0;
  let matchedCount = 0;
  let partialCount = 0;
  let pivotedCount = 0;

  const derailCounts: Record<DerailReason, number> = {
    interruption: 0,
    distraction: 0,
    overestimated: 0,
    low_energy: 0,
    reprioritized: 0,
  };

  for (const b of blocks) {
    const dur = b.durationMinutes;
    totalPlannedMinutes += dur;

    if (b.plannedDepth === 'deep') plannedDeepMinutes += dur;
    if (b.plannedDepth === 'shallow') plannedShallowMinutes += dur;

    const status = getBlockStatus(b, nowDateKey, nowMinutesExact);

    if (b.outcome === 'unlogged') {
      if (status === 'past') {
        unloggedPastBlocks += 1;
      }
      continue;
    }

    loggedBlocks += 1;
    totalLoggedMinutes += dur;

    if (b.outcome === 'matched') {
      matchedCount += 1;
      weightedMatchedMinutes += dur * 1.0;
      const depth = b.actualDepth ?? b.plannedDepth;
      if (depth === 'deep') actualDeepMinutes += dur;
      if (depth === 'shallow') actualShallowMinutes += dur;
    } else if (b.outcome === 'partial') {
      partialCount += 1;
      weightedMatchedMinutes += dur * 0.5;
      const depth = b.actualDepth ?? b.plannedDepth;
      if (depth === 'deep') actualDeepMinutes += Math.round(dur * 0.5);
      if (depth === 'shallow') actualShallowMinutes += Math.round(dur * 0.5);
    } else if (b.outcome === 'pivoted') {
      pivotedCount += 1;
      const depth = b.actualDepth;
      if (depth === 'deep') actualDeepMinutes += dur;
      if (depth === 'shallow') actualShallowMinutes += dur;
    }

    if (b.derailReason) {
      derailCounts[b.derailReason] = (derailCounts[b.derailReason] || 0) + 1;
    }
  }

  const adherencePercent =
    totalLoggedMinutes > 0
      ? Math.round((weightedMatchedMinutes / totalLoggedMinutes) * 100)
      : null;

  return {
    totalBlocks: blocks.length,
    loggedBlocks,
    unloggedPastBlocks,
    totalPlannedMinutes,
    totalLoggedMinutes,
    adherencePercent,
    plannedDeepMinutes,
    actualDeepMinutes,
    plannedShallowMinutes,
    actualShallowMinutes,
    matchedCount,
    partialCount,
    pivotedCount,
    derailCounts,
  };
}
