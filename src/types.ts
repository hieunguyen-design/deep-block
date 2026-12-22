export type WorkDepth = 'deep' | 'shallow' | 'break';

export type OutcomeMatch = 'matched' | 'partial' | 'pivoted' | 'unlogged';

export type DerailReason =
  | 'interruption'
  | 'distraction'
  | 'overestimated'
  | 'low_energy'
  | 'reprioritized';

export interface TimeBlock {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm (24h)
  endTime: string; // HH:mm (24h)
  durationMinutes: number;

  // Original plan preservation
  originalStartTime?: string;
  originalEndTime?: string;
  revisionCount?: number;

  // Planned job
  plannedJob: string;
  plannedDepth: WorkDepth;
  goalNote?: string;

  // Actual logged execution
  outcome: OutcomeMatch;
  actualDone?: string;
  actualDepth?: WorkDepth;
  derailReason?: DerailReason;
  loggedAt?: string;

  // Notification tracking
  notifiedAt?: string;

  // Offline demo flag
  isSample?: boolean;

  // Google Calendar unified event fields
  googleEventId?: string;
  googleCalendarId?: string;
  googleCalendarName?: string;
  googleCalendarColor?: string;
  googleReadOnly?: boolean;
  googleHtmlLink?: string;
  googleUpdated?: string;
  syncSource?: 'local' | 'gcal';
}

export interface BlockLocalOverlay {
  key: string; // `${canonicalCalendarId}:${googleEventId}`
  originalStartTime?: string;
  originalEndTime?: string;
  revisionCount?: number;
  notifiedAt?: string;
  plannedDepth?: WorkDepth;
  goalNote?: string;
  outcome?: OutcomeMatch;
  actualDone?: string;
  actualDepth?: WorkDepth;
  derailReason?: DerailReason;
  loggedAt?: string;
}

export interface GoogleAccountHint {
  email?: string;
  name?: string;
  picture?: string;
}

export interface ParkingLotItem {
  id: string;
  text: string;
  createdAt: string;
  capturedDuringBlockId?: string;
  capturedDuringJob?: string;
  resolved: boolean;
}

export interface DailyShutdown {
  date: string;
  unloggedReviewed: boolean;
  parkingLotTriaged: boolean;
  tomorrowTopJob?: string;
  reflectionNote?: string;
  completedAt?: string;
}

export interface AppSettings {
  theme: 'paper' | 'dark';
  soundEnabled: boolean;
  use24Hour: boolean;
  googleClientId?: string;
  googleEnabledCalendarIds?: string[];
  googleDefaultCalendarId: string;
  lastSyncedAt?: string;
}

export const DEPTH_META: Record<
  WorkDepth,
  {
    label: string;
    shortLabel: string;
    hint: string;
    dotClass: string;
  }
> = {
  deep: {
    label: 'Focus',
    shortLabel: 'Focus',
    hint: 'One main task, no distractions',
    dotClass: 'bg-[#FF3B1D]',
  },
  shallow: {
    label: 'Quick Tasks',
    shortLabel: 'Tasks',
    hint: 'Messages, emails, meetings, small errands',
    dotClass: 'bg-amber-500',
  },
  break: {
    label: 'Break',
    shortLabel: 'Break',
    hint: 'Rest, walk, water, or food',
    dotClass: 'bg-emerald-500',
  },
};

export const DERAIL_REASONS: Record<DerailReason, { label: string }> = {
  interruption: { label: 'Interrupted' },
  distraction: { label: 'Distracted' },
  overestimated: { label: 'Took longer' },
  low_energy: { label: 'Low energy' },
  reprioritized: { label: 'Urgent task' },
};
