import {
  BlockLocalOverlay,
  DEPTH_META,
  DERAIL_REASONS,
  DerailReason,
  OutcomeMatch,
  TimeBlock,
  WorkDepth,
} from '../types';
import { computeDurationMinutes, minutesToTime, toDateKey } from '../utils/time';
import { makeOverlayKey, saveGoogleAccountHint } from './storage';

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const SESSION_KEY = 'deepblock_v2_gcal_session';

const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
].join(' ');

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: string;
    hint?: string;
  }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: GisErrorResponse) => void;
          }) => GisTokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export interface GoogleAuthSession {
  accessToken: string;
  expiresAt: number; // epoch ms
  email?: string;
  name?: string;
  picture?: string;
}

export interface GoogleCalendarOption {
  id: string;
  summary: string;
  primary?: boolean;
  selected?: boolean;
  hidden?: boolean;
  deleted?: boolean;
  accessRole?: string;
  backgroundColor?: string;
}

interface GCalEventExtendedPrivate {
  deepblockId?: string;
  plannedJob?: string;
  plannedDepth?: string;
  outcome?: string;
  actualDone?: string;
  actualDepth?: string;
  derailReason?: string;
  goalNote?: string;
  loggedAt?: string;
}

interface GCalEventItem {
  id: string;
  status?: string;
  summary?: string;
  description?: string;
  htmlLink?: string;
  updated?: string;
  start?: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  end?: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  extendedProperties?: {
    private?: GCalEventExtendedPrivate;
  };
}

export interface DuplicateCandidate {
  key: string; // `${calendarId}:${eventId}`
  eventId: string;
  calendarId: string;
  calendarName: string;
  dateKey: string;
  startTime: string;
  endTime: string;
  summary: string;
  reason: string;
}

export class GoogleAuthExpiredError extends Error {
  constructor() {
    super('Google session expired. Sign in again to continue.');
    this.name = 'GoogleAuthExpiredError';
  }
}

export class GCalApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GCalApiError';
    this.status = status;
  }
}

export function getConfiguredClientId(settingsClientId?: string): string {
  const fromSettings = settingsClientId?.trim();
  if (fromSettings) return fromSettings;
  const metaEnv = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  ).env;
  return metaEnv?.VITE_GOOGLE_CLIENT_ID?.trim() || '';
}

export function hasEnvClientId(): boolean {
  const metaEnv = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  ).env;
  return Boolean(metaEnv?.VITE_GOOGLE_CLIENT_ID?.trim());
}

export function loadGoogleSession(): GoogleAuthSession | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleAuthSession;
    if (!parsed.accessToken || !parsed.expiresAt) return null;
    if (Date.now() >= parsed.expiresAt - 30_000) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveGoogleSession(session: GoogleAuthSession | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors
  }
}

let gisLoadPromise: Promise<void> | null = null;

export function loadGisScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(
      `script[src="${GIS_SCRIPT_SRC}"]`
    ) as HTMLScriptElement | null;

    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => {
        gisLoadPromise = null;
        reject(
          new Error(
            'Could not load Google Sign-In. Check your internet connection.'
          )
        );
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(
        new Error(
          'Could not load Google Sign-In. Check your internet connection.'
        )
      );
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function fetchUserProfile(accessToken: string): Promise<{
  email?: string;
  name?: string;
  picture?: string;
}> {
  try {
    const res = await fetch(USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return {};
    return (await res.json()) as {
      email?: string;
      name?: string;
      picture?: string;
    };
  } catch {
    return {};
  }
}

export async function signInWithGoogle(
  clientId: string,
  options?: { forceAccountSelect?: boolean; loginHint?: string }
): Promise<GoogleAuthSession> {
  const trimmedId = clientId.trim();
  if (!trimmedId) {
    throw new Error('Add your Google OAuth Client ID first.');
  }

  await loadGisScript();

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Sign-In is unavailable in this browser.');
  }

  return new Promise<GoogleAuthSession>((resolve, reject) => {
    let settled = false;

    const tokenClient = oauth2.initTokenClient({
      client_id: trimmedId,
      scope: SCOPES,
      hint: options?.loginHint,
      callback: async (response) => {
        if (settled) return;
        if (response.error || !response.access_token) {
          settled = true;
          const friendlyMessage =
            response.error === 'access_denied'
              ? 'Access denied. During beta testing, sign in with the Google email invited to test DeepBlock, or choose another account.'
              : response.error_description ||
                response.error ||
                'Google sign-in was cancelled.';
          reject(new Error(friendlyMessage));
          return;
        }

        settled = true;
        const expiresInSec = response.expires_in || 3599;
        const expiresAt = Date.now() + expiresInSec * 1000;
        const profile = await fetchUserProfile(response.access_token);
        const session: GoogleAuthSession = {
          accessToken: response.access_token,
          expiresAt,
          email: profile.email,
          name: profile.name,
          picture: profile.picture,
        };
        saveGoogleSession(session);
        if (profile.email || profile.name) {
          saveGoogleAccountHint({
            email: profile.email,
            name: profile.name,
            picture: profile.picture,
          });
        }
        resolve(session);
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        if (err.type === 'popup_closed') {
          reject(new Error('Sign-in window closed before finishing.'));
        } else if (err.type === 'popup_failed_to_open') {
          reject(
            new Error('Popup blocked by browser. Allow popups and try again.')
          );
        } else {
          reject(new Error(err.message || 'Could not open Google sign-in.'));
        }
      },
    });

    tokenClient.requestAccessToken({
      prompt: options?.forceAccountSelect ? 'select_account' : '',
      hint: options?.loginHint,
    });
  });
}

export function signOutFromGoogle(session: GoogleAuthSession | null): void {
  if (
    session?.accessToken &&
    typeof window !== 'undefined' &&
    window.google?.accounts?.oauth2
  ) {
    try {
      window.google.accounts.oauth2.revoke(session.accessToken);
    } catch {
      // Ignore network errors during revoke
    }
  }
  saveGoogleSession(null);
}

async function gcalFetch<T>(
  accessToken: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${CALENDAR_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    saveGoogleSession(null);
    throw new GoogleAuthExpiredError();
  }

  if (res.status === 204) {
    return undefined as T;
  }

  if (!res.ok) {
    let detail = `Google Calendar error (${res.status})`;
    try {
      const errJson = (await res.json()) as {
        error?: { message?: string };
      };
      if (errJson.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // Keep fallback detail
    }
    throw new GCalApiError(res.status, detail);
  }

  return (await res.json()) as T;
}

export function isCalendarWritable(
  cal?: GoogleCalendarOption | null
): boolean {
  return cal?.accessRole === 'owner' || cal?.accessRole === 'writer';
}

export function resolveCanonicalCalendarId(
  calendarId: string | undefined,
  calendars: GoogleCalendarOption[]
): string {
  const primaryCal = calendars.find((c) => c.primary);
  if (!calendarId || calendarId === 'primary') {
    return primaryCal?.id || 'primary';
  }
  return calendarId;
}

export function getDefaultEnabledCalendarIds(
  calendars: GoogleCalendarOption[]
): string[] {
  const checked = calendars
    .filter((c) => c.primary || c.selected !== false)
    .map((c) => c.id);
  return checked.length > 0 ? checked : calendars.map((c) => c.id);
}

export function getDefaultWritableCalendarId(
  preferredId: string | undefined,
  calendars: GoogleCalendarOption[]
): string {
  const resolved = resolveCanonicalCalendarId(preferredId, calendars);
  const exact = calendars.find((c) => c.id === resolved);
  if (exact && isCalendarWritable(exact)) {
    return exact.id;
  }
  const primaryCal = calendars.find((c) => c.primary && isCalendarWritable(c));
  if (primaryCal) return primaryCal.id;
  const anyWritable = calendars.find((c) => isCalendarWritable(c));
  return anyWritable?.id || 'primary';
}

export async function fetchUserCalendars(
  accessToken: string
): Promise<GoogleCalendarOption[]> {
  const data = await gcalFetch<{ items?: GoogleCalendarOption[] }>(
    accessToken,
    '/users/me/calendarList?maxResults=250'
  );
  const items = (data.items || []).filter(
    (cal) => !cal.deleted && (!cal.hidden || cal.selected || cal.primary)
  );
  return items.sort((a, b) => {
    if (a.primary && !b.primary) return -1;
    if (!a.primary && b.primary) return 1;
    const aWrite = isCalendarWritable(a) ? 0 : 1;
    const bWrite = isCalendarWritable(b) ? 0 : 1;
    if (aWrite !== bWrite) return aWrite - bWrite;
    return a.summary.localeCompare(b.summary);
  });
}

/**
 * Generates an RFC-2938 Base32Hex compliant Google Calendar event ID (`[a-v0-9]`, length 5..1024).
 * Lowercase hex `[0-9a-f]` is a strict subset of `[a-v0-9]`, guaranteeing protocol-level
 * idempotency (`409 Conflict` instead of duplicate creation if retried).
 */
export function toDeterministicGoogleEventId(blockId: string): string {
  const bytes = new TextEncoder().encode(blockId);
  let hex = '';
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, '0');
  }
  return `deepblock0${hex}`.slice(0, 512);
}

function localDateTime(dateKey: string, hhmm: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0);
}

export function stripStatusPrefix(summary: string): string {
  return summary.replace(/^(✓|◐|↪)\s+/, '').trim();
}

function buildEventSummary(block: TimeBlock): string {
  const cleanJob = stripStatusPrefix(block.plannedJob);
  if (block.outcome === 'matched') return `✓ ${cleanJob}`;
  if (block.outcome === 'partial') return `◐ ${cleanJob}`;
  if (block.outcome === 'pivoted') {
    return `↪ ${block.actualDone ? stripStatusPrefix(block.actualDone) : cleanJob}`;
  }
  return cleanJob;
}

function buildEventDescription(block: TimeBlock): string {
  const lines: string[] = [`Type: ${DEPTH_META[block.plannedDepth].label}`];
  if (block.goalNote) {
    lines.push(`Goal: ${block.goalNote}`);
  }
  if (block.outcome !== 'unlogged') {
    const statusText =
      block.outcome === 'matched'
        ? 'Done as planned'
        : block.outcome === 'partial'
          ? 'Partly done'
          : 'Changed plan';
    lines.push(`Status: ${statusText}`);
    if (block.actualDone) {
      lines.push(`What happened: ${block.actualDone}`);
    }
    if (block.derailReason) {
      lines.push(`Why: ${DERAIL_REASONS[block.derailReason].label}`);
    }
  }
  return lines.join('\n');
}

function buildEventPayload(
  block: TimeBlock,
  options?: { includeDescription?: boolean; customId?: string }
): Record<string, unknown> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const startDt = localDateTime(block.date, block.startTime);
  const rawEndDt = localDateTime(block.date, block.endTime);
  const safeEndDt =
    rawEndDt.getTime() > startDt.getTime()
      ? rawEndDt
      : new Date(
          startDt.getTime() + Math.max(5, block.durationMinutes) * 60_000
        );

  const payload: Record<string, unknown> = {
    summary: buildEventSummary(block),
    start: {
      dateTime: startDt.toISOString(),
      timeZone,
    },
    end: {
      dateTime: safeEndDt.toISOString(),
      timeZone,
    },
    extendedProperties: {
      private: {
        deepblockId: block.id,
        plannedJob: stripStatusPrefix(block.plannedJob),
        plannedDepth: block.plannedDepth,
        outcome: block.outcome,
        actualDone: block.actualDone || '',
        actualDepth: block.actualDepth || '',
        derailReason: block.derailReason || '',
        goalNote: block.goalNote || '',
        loggedAt: block.loggedAt || '',
      } satisfies GCalEventExtendedPrivate,
    },
  };

  if (options?.customId) {
    payload.id = options.customId;
  }

  if (options?.includeDescription) {
    payload.description = buildEventDescription(block);
  }

  return payload;
}

function inferDepthFromTitle(title: string): WorkDepth {
  const lower = title.toLowerCase();
  if (
    /\b(break|lunch|walk|coffee|rest|workout|gym|stretch|dinner)\b/.test(lower)
  ) {
    return 'break';
  }
  if (
    /\b(focus|deep work|write|writing|draft|study|code|coding|build|design|research)\b/.test(
      lower
    )
  ) {
    return 'deep';
  }
  return 'shallow';
}

function isValidDepth(val?: string): val is WorkDepth {
  return val === 'deep' || val === 'shallow' || val === 'break';
}

function isValidOutcome(val?: string): val is OutcomeMatch {
  return (
    val === 'matched' ||
    val === 'partial' ||
    val === 'pivoted' ||
    val === 'unlogged'
  );
}

function isValidDerail(val?: string): val is DerailReason {
  return (
    val === 'interruption' ||
    val === 'distraction' ||
    val === 'overestimated' ||
    val === 'low_energy' ||
    val === 'reprioritized'
  );
}

function mapGCalEventToTimeBlock(params: {
  ev: GCalEventItem;
  cal: GoogleCalendarOption;
  dateKey: string;
  dayStart: Date;
  dayEnd: Date;
  overlays: Record<string, BlockLocalOverlay>;
}): TimeBlock | null {
  const { ev, cal, dateKey, dayStart, dayEnd, overlays } = params;
  if (ev.status === 'cancelled' || !ev.start?.dateTime || !ev.end?.dateTime) {
    return null;
  }

  const rawStart = new Date(ev.start.dateTime);
  const rawEnd = new Date(ev.end.dateTime);
  const clampedStart = new Date(Math.max(dayStart.getTime(), rawStart.getTime()));
  const clampedEnd = new Date(Math.min(dayEnd.getTime(), rawEnd.getTime()));

  if (clampedEnd.getTime() - clampedStart.getTime() < 5 * 60_000) {
    return null;
  }

  const startTime = minutesToTime(
    clampedStart.getHours() * 60 + clampedStart.getMinutes()
  );
  const endTime = minutesToTime(
    clampedEnd.getHours() * 60 + clampedEnd.getMinutes()
  );
  const durationMinutes = computeDurationMinutes(startTime, endTime);

  const ext = ev.extendedProperties?.private;
  const overlay = overlays[makeOverlayKey(cal.id, ev.id)];
  const rawTitle = stripStatusPrefix(ev.summary?.trim() || 'Busy');

  const plannedDepth: WorkDepth =
    overlay?.plannedDepth ??
    (isValidDepth(ext?.plannedDepth)
      ? ext.plannedDepth
      : inferDepthFromTitle(rawTitle));

  const outcome: OutcomeMatch =
    overlay?.outcome && overlay.outcome !== 'unlogged'
      ? overlay.outcome
      : isValidOutcome(ext?.outcome)
        ? ext.outcome
        : overlay?.outcome ?? 'unlogged';

  const stableBlockId = ext?.deepblockId || `gcal:${cal.id}:${ev.id}`;

  return {
    id: stableBlockId,
    date: dateKey,
    startTime,
    endTime,
    originalStartTime: overlay?.originalStartTime || startTime,
    originalEndTime: overlay?.originalEndTime || endTime,
    revisionCount: overlay?.revisionCount,
    durationMinutes,
    plannedJob: ext?.plannedJob || rawTitle,
    plannedDepth,
    goalNote: overlay?.goalNote ?? (ext?.goalNote || undefined),
    outcome,
    actualDone: overlay?.actualDone ?? (ext?.actualDone || undefined),
    actualDepth:
      overlay?.actualDepth ??
      (isValidDepth(ext?.actualDepth) ? ext.actualDepth : undefined),
    derailReason:
      overlay?.derailReason ??
      (isValidDerail(ext?.derailReason) ? ext.derailReason : undefined),
    loggedAt: overlay?.loggedAt ?? (ext?.loggedAt || undefined),
    notifiedAt: overlay?.notifiedAt,
    googleEventId: ev.id,
    googleCalendarId: cal.id,
    googleCalendarName: cal.summary,
    googleCalendarColor: cal.backgroundColor,
    googleReadOnly: !isCalendarWritable(cal),
    googleHtmlLink: ev.htmlLink,
    googleUpdated: ev.updated,
    syncSource: ext?.deepblockId ? 'local' : 'gcal',
  };
}

/**
 * Pure Read-Only Multi-Calendar Fetch (Notion Calendar style):
 * Pulls timed events in parallel across all checked calendars for `dateKey`.
 * Never issues POST, PATCH, or DELETE calls.
 */
export async function fetchDayEventsFromCalendars(params: {
  accessToken: string;
  calendars: GoogleCalendarOption[];
  enabledCalendarIds: string[];
  dateKey: string;
  overlays: Record<string, BlockLocalOverlay>;
}): Promise<TimeBlock[]> {
  const { accessToken, calendars, enabledCalendarIds, dateKey, overlays } =
    params;

  const enabledCanonical = new Set(
    enabledCalendarIds.map((id) => resolveCanonicalCalendarId(id, calendars))
  );
  const targetCalendars = calendars.filter((c) => enabledCanonical.has(c.id));
  if (targetCalendars.length === 0) {
    return [];
  }

  const [y, m, d] = dateKey.split('-').map(Number);
  const dayStart = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
  const dayEnd = new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);

  const query = new URLSearchParams({
    timeMin: dayStart.toISOString(),
    timeMax: dayEnd.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });

  const settled = await Promise.allSettled(
    targetCalendars.map(async (cal) => {
      const data = await gcalFetch<{ items?: GCalEventItem[] }>(
        accessToken,
        `/calendars/${encodeURIComponent(cal.id)}/events?${query.toString()}`
      );
      return { cal, items: data.items || [] };
    })
  );

  const blocks: TimeBlock[] = [];
  const seenKeys = new Set<string>();

  for (const res of settled) {
    if (res.status === 'rejected') {
      if (res.reason instanceof GoogleAuthExpiredError) {
        throw res.reason;
      }
      continue;
    }

    const { cal, items } = res.value;
    for (const ev of items) {
      const uniqueKey = makeOverlayKey(cal.id, ev.id);
      if (seenKeys.has(uniqueKey)) continue;

      const mapped = mapGCalEventToTimeBlock({
        ev,
        cal,
        dateKey,
        dayStart,
        dayEnd,
        overlays,
      });
      if (!mapped) continue;

      seenKeys.add(uniqueKey);
      blocks.push(mapped);
    }
  }

  blocks.sort((a, b) => a.startTime.localeCompare(b.startTime));
  return blocks;
}

/**
 * Pure Read-Only Multi-Day Window Fetch:
 * Fetches a date window (e.g. 7-day history + selected date + today) in a single
 * parallel request per checked calendar. Never issues write calls.
 */
export async function fetchRangeEventsFromCalendars(params: {
  accessToken: string;
  calendars: GoogleCalendarOption[];
  enabledCalendarIds: string[];
  startDateKey: string;
  endDateKey: string;
  overlays: Record<string, BlockLocalOverlay>;
}): Promise<Record<string, TimeBlock[]>> {
  const {
    accessToken,
    calendars,
    enabledCalendarIds,
    startDateKey,
    endDateKey,
    overlays,
  } = params;

  const resultByDate: Record<string, TimeBlock[]> = {};
  const [sy, sm, sd] = startDateKey.split('-').map(Number);
  const [ey, em, ed] = endDateKey.split('-').map(Number);
  const rangeStart = new Date(sy, (sm || 1) - 1, sd || 1, 0, 0, 0, 0);
  const rangeEnd = new Date(ey, (em || 1) - 1, ed || 1, 23, 59, 59, 999);

  // Pre-seed every dateKey in the window with [] so empty days overwrite stale state
  const cursor = new Date(rangeStart);
  const dateKeysInRange: string[] = [];
  while (cursor.getTime() <= rangeEnd.getTime()) {
    const dk = toDateKey(cursor);
    resultByDate[dk] = [];
    dateKeysInRange.push(dk);
    cursor.setDate(cursor.getDate() + 1);
  }

  const enabledCanonical = new Set(
    enabledCalendarIds.map((id) => resolveCanonicalCalendarId(id, calendars))
  );
  const targetCalendars = calendars.filter((c) => enabledCanonical.has(c.id));
  if (targetCalendars.length === 0) {
    return resultByDate;
  }

  const query = new URLSearchParams({
    timeMin: rangeStart.toISOString(),
    timeMax: rangeEnd.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '500',
  });

  const settled = await Promise.allSettled(
    targetCalendars.map(async (cal) => {
      const data = await gcalFetch<{ items?: GCalEventItem[] }>(
        accessToken,
        `/calendars/${encodeURIComponent(cal.id)}/events?${query.toString()}`
      );
      return { cal, items: data.items || [] };
    })
  );

  for (const dk of dateKeysInRange) {
    const [y, m, d] = dk.split('-').map(Number);
    const dayStart = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
    const dayEnd = new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
    const seenKeys = new Set<string>();

    for (const res of settled) {
      if (res.status === 'rejected') {
        if (res.reason instanceof GoogleAuthExpiredError) {
          throw res.reason;
        }
        continue;
      }
      const { cal, items } = res.value;
      for (const ev of items) {
        const uniqueKey = `${dk}:${makeOverlayKey(cal.id, ev.id)}`;
        if (seenKeys.has(uniqueKey)) continue;

        const mapped = mapGCalEventToTimeBlock({
          ev,
          cal,
          dateKey: dk,
          dayStart,
          dayEnd,
          overlays,
        });
        if (!mapped) continue;

        seenKeys.add(uniqueKey);
        resultByDate[dk].push(mapped);
      }
    }

    resultByDate[dk].sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  return resultByDate;
}

/**
 * Direct 1:1 Create Event in Google Calendar:
 * Uses deterministic Base32Hex event ID so network retries recover via 409 -> PATCH
 * without ever creating a duplicate event.
 */
export async function createGoogleCalendarEvent(params: {
  accessToken: string;
  calendar: GoogleCalendarOption;
  block: TimeBlock;
}): Promise<TimeBlock> {
  const { accessToken, calendar, block } = params;
  const calId = calendar.id;
  const deterministicId = toDeterministicGoogleEventId(block.id);
  const insertPayload = buildEventPayload(block, {
    includeDescription: true,
    customId: deterministicId,
  });

  let savedEvent: GCalEventItem;

  try {
    savedEvent = await gcalFetch<GCalEventItem>(
      accessToken,
      `/calendars/${encodeURIComponent(calId)}/events`,
      {
        method: 'POST',
        body: JSON.stringify(insertPayload),
      }
    );
  } catch (err) {
    if (err instanceof GCalApiError && err.status === 409) {
      const patchPayload = buildEventPayload(block, {
        includeDescription: true,
      });
      patchPayload.status = 'confirmed';
      savedEvent = await gcalFetch<GCalEventItem>(
        accessToken,
        `/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(
          deterministicId
        )}`,
        {
          method: 'PATCH',
          body: JSON.stringify(patchPayload),
        }
      );
    } else {
      throw err;
    }
  }

  return {
    ...block,
    googleEventId: savedEvent.id,
    googleCalendarId: calId,
    googleCalendarName: calendar.summary,
    googleCalendarColor: calendar.backgroundColor,
    googleReadOnly: false,
    googleHtmlLink: savedEvent.htmlLink,
    googleUpdated: savedEvent.updated || new Date().toISOString(),
    syncSource: 'local',
    isSample: false,
  };
}

/**
 * Direct 1:1 Update (or Atomic Calendar Move + Update) on an existing Google Calendar event.
 * Never creates duplicate copies across calendars.
 */
export async function updateGoogleCalendarEvent(params: {
  accessToken: string;
  block: TimeBlock;
  sourceCalendarId: string;
  targetCalendar?: GoogleCalendarOption;
}): Promise<TimeBlock> {
  const { accessToken, block, sourceCalendarId, targetCalendar } = params;
  if (block.googleReadOnly || !block.googleEventId || !sourceCalendarId) {
    return block;
  }

  let activeCalId = sourceCalendarId;
  let activeEventId = block.googleEventId;
  let activeCalName = block.googleCalendarName;
  let activeCalColor = block.googleCalendarColor;

  if (
    targetCalendar &&
    targetCalendar.id !== sourceCalendarId &&
    isCalendarWritable(targetCalendar)
  ) {
    const moved = await gcalFetch<GCalEventItem>(
      accessToken,
      `/calendars/${encodeURIComponent(
        sourceCalendarId
      )}/events/${encodeURIComponent(
        activeEventId
      )}/move?destination=${encodeURIComponent(targetCalendar.id)}`,
      { method: 'POST' }
    );
    activeCalId = targetCalendar.id;
    activeEventId = moved.id || activeEventId;
    activeCalName = targetCalendar.summary;
    activeCalColor = targetCalendar.backgroundColor;
  }

  // Preserve original descriptions on external meetings (Zoom links, agendas);
  // only write description on DeepBlock-created blocks.
  const includeDescription = block.syncSource === 'local';
  const patchPayload = buildEventPayload(block, { includeDescription });

  try {
    const updated = await gcalFetch<GCalEventItem>(
      accessToken,
      `/calendars/${encodeURIComponent(activeCalId)}/events/${encodeURIComponent(
        activeEventId
      )}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patchPayload),
      }
    );

    return {
      ...block,
      googleEventId: updated.id || activeEventId,
      googleCalendarId: activeCalId,
      googleCalendarName: activeCalName,
      googleCalendarColor: activeCalColor,
      googleHtmlLink: updated.htmlLink || block.googleHtmlLink,
      googleUpdated: updated.updated || new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof GoogleAuthExpiredError) throw err;
    if (err instanceof GCalApiError && err.status === 403) {
      // Organizer-locked meeting: keep local overlay without failing UI
      return { ...block, googleReadOnly: true };
    }
    throw err;
  }
}

export async function deleteGoogleCalendarEvent(params: {
  accessToken: string;
  calendarId: string;
  eventId: string;
}): Promise<void> {
  const { accessToken, calendarId, eventId } = params;
  if (!calendarId || !eventId) return;

  try {
    await gcalFetch<void>(
      accessToken,
      `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(
        eventId
      )}`,
      { method: 'DELETE' }
    );
  } catch (err) {
    if (err instanceof GoogleAuthExpiredError) throw err;
    if (
      err instanceof GCalApiError &&
      (err.status === 404 || err.status === 410)
    ) {
      return;
    }
    throw err;
  }
}

/**
 * Safely scans writable calendars for redundant DeepBlock-tagged duplicate copies
 * (`extendedProperties.private.deepblockId` present). Never flags native Google Calendar events.
 */
export async function scanDeepBlockDuplicates(params: {
  accessToken: string;
  calendars: GoogleCalendarOption[];
  centerDateKey: string;
  preferredCalendarId: string;
  daysWindow?: number;
}): Promise<DuplicateCandidate[]> {
  const {
    accessToken,
    calendars,
    centerDateKey,
    preferredCalendarId,
    daysWindow = 14,
  } = params;

  const [y, m, d] = centerDateKey.split('-').map(Number);
  const startDt = new Date(y, (m || 1) - 1, (d || 1) - daysWindow, 0, 0, 0, 0);
  const endDt = new Date(
    y,
    (m || 1) - 1,
    (d || 1) + daysWindow,
    23,
    59,
    59,
    999
  );

  const query = new URLSearchParams({
    timeMin: startDt.toISOString(),
    timeMax: endDt.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });

  const settled = await Promise.allSettled(
    calendars.map(async (cal) => {
      const data = await gcalFetch<{ items?: GCalEventItem[] }>(
        accessToken,
        `/calendars/${encodeURIComponent(cal.id)}/events?${query.toString()}`
      );
      return { cal, items: data.items || [] };
    })
  );

  interface ScannedEntry {
    ev: GCalEventItem;
    cal: GoogleCalendarOption;
    dateKey: string;
    startTime: string;
    endTime: string;
    cleanTitle: string;
    signature: string;
    deepblockId?: string;
  }

  const nativeSignatures = new Set<string>();
  const deepblockEntries: ScannedEntry[] = [];

  for (const res of settled) {
    if (res.status === 'rejected') {
      if (res.reason instanceof GoogleAuthExpiredError) throw res.reason;
      continue;
    }

    const { cal, items } = res.value;
    for (const ev of items) {
      if (ev.status === 'cancelled' || !ev.start?.dateTime || !ev.end?.dateTime) {
        continue;
      }
      const sDt = new Date(ev.start.dateTime);
      const eDt = new Date(ev.end.dateTime);
      const dateKey = toDateKey(sDt);
      const startTime = minutesToTime(sDt.getHours() * 60 + sDt.getMinutes());
      const endTime = minutesToTime(eDt.getHours() * 60 + eDt.getMinutes());
      const cleanTitle = stripStatusPrefix(ev.summary?.trim() || 'Busy');
      const signature = `${dateKey}|${startTime}|${endTime}|${cleanTitle.toLowerCase()}`;
      const deepblockId = ev.extendedProperties?.private?.deepblockId;

      if (!deepblockId) {
        nativeSignatures.add(signature);
      } else if (isCalendarWritable(cal)) {
        deepblockEntries.push({
          ev,
          cal,
          dateKey,
          startTime,
          endTime,
          cleanTitle,
          signature,
          deepblockId,
        });
      }
    }
  }

  const duplicates = new Map<string, DuplicateCandidate>();

  // 1) Any DeepBlock-tagged copy that duplicates an existing native Google Calendar event
  for (const entry of deepblockEntries) {
    if (nativeSignatures.has(entry.signature)) {
      const key = makeOverlayKey(entry.cal.id, entry.ev.id);
      duplicates.set(key, {
        key,
        eventId: entry.ev.id,
        calendarId: entry.cal.id,
        calendarName: entry.cal.summary,
        dateKey: entry.dateKey,
        startTime: entry.startTime,
        endTime: entry.endTime,
        summary: entry.ev.summary || entry.cleanTitle,
        reason: 'Copy of existing calendar event',
      });
    }
  }

  // 2) Multiple DeepBlock-tagged copies with identical signature or identical deepblockId
  const groups = new Map<string, ScannedEntry[]>();
  for (const entry of deepblockEntries) {
    const key = makeOverlayKey(entry.cal.id, entry.ev.id);
    if (duplicates.has(key)) continue;
    const groupKey = entry.signature;
    const list = groups.get(groupKey) || [];
    list.push(entry);
    groups.set(groupKey, list);
  }

  const canonicalPreferred = resolveCanonicalCalendarId(
    preferredCalendarId,
    calendars
  );

  for (const list of groups.values()) {
    if (list.length <= 1) continue;
    const sorted = [...list].sort((a, b) => {
      const aPref = a.cal.id === canonicalPreferred ? 0 : 1;
      const bPref = b.cal.id === canonicalPreferred ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      const aLogged =
        a.ev.extendedProperties?.private?.outcome &&
        a.ev.extendedProperties.private.outcome !== 'unlogged'
          ? 0
          : 1;
      const bLogged =
        b.ev.extendedProperties?.private?.outcome &&
        b.ev.extendedProperties.private.outcome !== 'unlogged'
          ? 0
          : 1;
      if (aLogged !== bLogged) return aLogged - bLogged;
      return a.ev.id.localeCompare(b.ev.id);
    });

    // Keep sorted[0], flag sorted[1..] as duplicates
    for (let i = 1; i < sorted.length; i += 1) {
      const dup = sorted[i];
      const key = makeOverlayKey(dup.cal.id, dup.ev.id);
      duplicates.set(key, {
        key,
        eventId: dup.ev.id,
        calendarId: dup.cal.id,
        calendarName: dup.cal.summary,
        dateKey: dup.dateKey,
        startTime: dup.startTime,
        endTime: dup.endTime,
        summary: dup.ev.summary || dup.cleanTitle,
        reason: 'Duplicate block copy',
      });
    }
  }

  return Array.from(duplicates.values()).sort((a, b) =>
    `${a.dateKey} ${a.startTime}`.localeCompare(`${b.dateKey} ${b.startTime}`)
  );
}

export async function deleteDuplicateEvents(params: {
  accessToken: string;
  candidates: DuplicateCandidate[];
}): Promise<number> {
  const { accessToken, candidates } = params;
  let deleted = 0;
  for (const item of candidates) {
    await deleteGoogleCalendarEvent({
      accessToken,
      calendarId: item.calendarId,
      eventId: item.eventId,
    });
    deleted += 1;
  }
  return deleted;
}
