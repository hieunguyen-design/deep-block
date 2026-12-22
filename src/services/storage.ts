import {
  AppSettings,
  BlockLocalOverlay,
  DailyShutdown,
  GoogleAccountHint,
  ParkingLotItem,
  TimeBlock,
} from '../types';
import {
  computeDurationMinutes,
  minutesToTime,
  snapMinutes,
  toDateKey,
} from '../utils/time';

const KEYS = {
  BLOCKS: 'deepblock_v1_blocks',
  OVERLAYS: 'deepblock_v2_overlays',
  ACCOUNT_HINT: 'deepblock_v2_gcal_account_hint',
  PARKING: 'deepblock_v1_parking',
  SHUTDOWNS: 'deepblock_v1_shutdowns',
  SETTINGS: 'deepblock_v1_settings',
  INITIALIZED: 'deepblock_v1_initialized',
};

function safeGetItem(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `db_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function makeOverlayKey(calendarId: string, eventId: string): string {
  return `${calendarId}:${eventId}`;
}

export function loadBlockOverlays(): Record<string, BlockLocalOverlay> {
  try {
    const raw = safeGetItem(KEYS.OVERLAYS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveBlockOverlays(
  overlays: Record<string, BlockLocalOverlay>
): void {
  safeSetItem(KEYS.OVERLAYS, JSON.stringify(overlays));
}

export function extractOverlayFromBlock(
  block: TimeBlock,
  existing?: BlockLocalOverlay
): BlockLocalOverlay | null {
  if (!block.googleCalendarId || !block.googleEventId) return null;
  const key = makeOverlayKey(block.googleCalendarId, block.googleEventId);
  return {
    ...existing,
    key,
    originalStartTime: block.originalStartTime ?? existing?.originalStartTime,
    originalEndTime: block.originalEndTime ?? existing?.originalEndTime,
    revisionCount: block.revisionCount ?? existing?.revisionCount,
    notifiedAt: block.notifiedAt ?? existing?.notifiedAt,
    plannedDepth: block.plannedDepth,
    goalNote: block.goalNote,
    outcome: block.outcome,
    actualDone: block.actualDone,
    actualDepth: block.actualDepth,
    derailReason: block.derailReason,
    loggedAt: block.loggedAt ?? existing?.loggedAt,
  };
}

export function loadGoogleAccountHint(): GoogleAccountHint | null {
  try {
    const raw = safeGetItem(KEYS.ACCOUNT_HINT);
    if (!raw) return null;
    return JSON.parse(raw) as GoogleAccountHint;
  } catch {
    return null;
  }
}

export function saveGoogleAccountHint(hint: GoogleAccountHint | null): void {
  safeSetItem(KEYS.ACCOUNT_HINT, hint ? JSON.stringify(hint) : null);
}

export function loadBlocks(): TimeBlock[] {
  try {
    const raw = safeGetItem(KEYS.BLOCKS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveBlocks(blocks: TimeBlock[]): void {
  safeSetItem(KEYS.BLOCKS, JSON.stringify(blocks));
}

export function loadParkingLot(): ParkingLotItem[] {
  try {
    const raw = safeGetItem(KEYS.PARKING);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveParkingLot(items: ParkingLotItem[]): void {
  safeSetItem(KEYS.PARKING, JSON.stringify(items));
}

export function loadShutdowns(): Record<string, DailyShutdown> {
  try {
    const raw = safeGetItem(KEYS.SHUTDOWNS);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export function saveShutdowns(shutdowns: Record<string, DailyShutdown>): void {
  safeSetItem(KEYS.SHUTDOWNS, JSON.stringify(shutdowns));
}

export function loadSettings(): AppSettings {
  const defaults: AppSettings = {
    theme: 'paper',
    soundEnabled: true,
    use24Hour: false,
    googleDefaultCalendarId: 'primary',
  };
  try {
    const raw = safeGetItem(KEYS.SETTINGS);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings> & {
      googleCalendarId?: string;
    };
    return {
      ...defaults,
      ...parsed,
      googleDefaultCalendarId:
        parsed.googleDefaultCalendarId ||
        parsed.googleCalendarId ||
        'primary',
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  safeSetItem(KEYS.SETTINGS, JSON.stringify(settings));
}

export function buildSampleDayAroundNow(targetDateKey?: string): {
  blocks: TimeBlock[];
  parkingItems: ParkingLotItem[];
} {
  const now = new Date();
  const dateKey = targetDateKey ?? toDateKey(now);
  const nowMins = snapMinutes(now.getHours() * 60 + now.getMinutes(), 15);
  const anchor = Math.max(9 * 60, Math.min(20 * 60, nowMins));

  const mkBlock = (
    startMins: number,
    endMins: number,
    partial: Omit<
      TimeBlock,
      'id' | 'date' | 'startTime' | 'endTime' | 'durationMinutes'
    >
  ): TimeBlock => {
    const startTime = minutesToTime(startMins);
    const endTime = minutesToTime(endMins);
    return {
      id: createId(),
      date: dateKey,
      startTime,
      endTime,
      originalStartTime: startTime,
      originalEndTime: endTime,
      durationMinutes: computeDurationMinutes(startTime, endTime),
      isSample: true,
      ...partial,
    };
  };

  const activeBlock = mkBlock(anchor - 15, anchor + 45, {
    plannedJob: 'Write project draft',
    plannedDepth: 'deep',
    goalNote: 'Finish the first two sections with phone put away',
    outcome: 'unlogged',
  });

  const blocks: TimeBlock[] = [
    mkBlock(anchor - 180, anchor - 90, {
      plannedJob: 'Design main page layout',
      plannedDepth: 'deep',
      goalNote: 'Sketch clean wireframe and pick colors',
      outcome: 'matched',
      actualDone: 'Finished wireframe and color palette',
      actualDepth: 'deep',
      loggedAt: new Date(now.getTime() - 90 * 60000).toISOString(),
    }),
    mkBlock(anchor - 90, anchor - 60, {
      plannedJob: 'Reply to emails & messages',
      plannedDepth: 'shallow',
      goalNote: 'Clear inbox in 30 minutes',
      outcome: 'partial',
      actualDone: 'Replied to 4 messages, then got sidetracked reading links',
      actualDepth: 'shallow',
      derailReason: 'distraction',
      loggedAt: new Date(now.getTime() - 60 * 60000).toISOString(),
    }),
    mkBlock(anchor - 60, anchor - 15, {
      plannedJob: 'Fix login form bug',
      plannedDepth: 'deep',
      goalNote: 'Test password reset step',
      outcome: 'unlogged',
    }),
    activeBlock,
    mkBlock(anchor + 45, anchor + 60, {
      plannedJob: 'Short walk + water',
      plannedDepth: 'break',
      goalNote: 'Step away from screens',
      outcome: 'unlogged',
    }),
    mkBlock(anchor + 60, anchor + 120, {
      plannedJob: 'Review work & test app',
      plannedDepth: 'deep',
      goalNote: 'Run through the checklist once',
      outcome: 'unlogged',
    }),
  ];

  const parkingItems: ParkingLotItem[] = [
    {
      id: createId(),
      text: 'Buy a new charger cable',
      createdAt: new Date(now.getTime() - 40 * 60000).toISOString(),
      capturedDuringBlockId: activeBlock.id,
      capturedDuringJob: activeBlock.plannedJob,
      resolved: false,
    },
    {
      id: createId(),
      text: 'Text Alex about Tuesday lunch',
      createdAt: new Date(now.getTime() - 12 * 60000).toISOString(),
      capturedDuringBlockId: activeBlock.id,
      capturedDuringJob: activeBlock.plannedJob,
      resolved: false,
    },
  ];

  return { blocks, parkingItems };
}

export function ensureInitialized(): {
  blocks: TimeBlock[];
  parking: ParkingLotItem[];
} {
  const existingBlocks = loadBlocks();
  const existingParking = loadParkingLot();
  if (safeGetItem(KEYS.INITIALIZED) || existingBlocks.length > 0) {
    return { blocks: existingBlocks, parking: existingParking };
  }
  const sample = buildSampleDayAroundNow();
  saveBlocks(sample.blocks);
  saveParkingLot(sample.parkingItems);
  safeSetItem(KEYS.INITIALIZED, '1');
  return { blocks: sample.blocks, parking: sample.parkingItems };
}

export function markDayInitializedEmpty(): void {
  safeSetItem(KEYS.INITIALIZED, '1');
}

export function getConfiguredFeedbackUrl(): string {
  const metaEnv = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  ).env;
  const fromEnv = metaEnv?.VITE_FEEDBACK_URL?.trim();
  if (fromEnv) return fromEnv;

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host.endsWith('.github.io')) {
      const owner = host.slice(0, -'.github.io'.length);
      const repo = window.location.pathname.split('/').filter(Boolean)[0];
      if (owner && repo) {
        return `https://github.com/${owner}/${repo}/issues/new?template=tester-feedback.yml`;
      }
    }
  }
  return '';
}

export function exportAllDataJson(): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 2,
      blocks: loadBlocks(),
      overlays: loadBlockOverlays(),
      parkingLot: loadParkingLot(),
      shutdowns: loadShutdowns(),
      settings: loadSettings(),
    },
    null,
    2
  );
}
