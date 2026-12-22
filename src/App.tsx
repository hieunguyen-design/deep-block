import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Download,
  HelpCircle,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Sun,
  Target,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { ActiveFocusBanner } from './components/ActiveFocusBanner';
import { BlockComposerModal } from './components/BlockComposerModal';
import { CalendarSyncModal } from './components/CalendarSyncModal';
import { CalendarsSidebarPanel } from './components/CalendarsSidebarPanel';
import { CheckInModal } from './components/CheckInModal';
import { ParkingLotPanel } from './components/ParkingLotPanel';
import { RealityScoreSidebar } from './components/RealityScoreSidebar';
import { ScheduleRecoveryBar } from './components/ScheduleRecoveryBar';
import { ShutdownRitualModal } from './components/ShutdownRitualModal';
import { SplitDayTimeline } from './components/SplitDayTimeline';
import { useWorkerClock } from './hooks/useWorkerClock';
import {
  DuplicateCandidate,
  GoogleAuthExpiredError,
  GoogleAuthSession,
  GoogleCalendarOption,
  createGoogleCalendarEvent,
  deleteDuplicateEvents,
  deleteGoogleCalendarEvent,
  fetchRangeEventsFromCalendars,
  fetchUserCalendars,
  getConfiguredClientId,
  getDefaultEnabledCalendarIds,
  getDefaultWritableCalendarId,
  isCalendarWritable,
  loadGoogleSession,
  resolveCanonicalCalendarId,
  scanDeepBlockDuplicates,
  signInWithGoogle,
  signOutFromGoogle,
  updateGoogleCalendarEvent,
} from './services/googleCalendar';
import {
  NotificationPermissionState,
  getNotificationPermissionState,
  requestBrowserNotificationPermission,
  triggerBlockEndNotification,
} from './services/notifications';
import {
  buildSampleDayAroundNow,
  createId,
  ensureInitialized,
  exportAllDataJson,
  extractOverlayFromBlock,
  getConfiguredFeedbackUrl,
  loadBlockOverlays,
  loadGoogleAccountHint,
  loadSettings,
  loadShutdowns,
  makeOverlayKey,
  markDayInitializedEmpty,
  saveBlockOverlays,
  saveBlocks,
  saveParkingLot,
  saveSettings,
  saveShutdowns,
} from './services/storage';
import {
  AppSettings,
  BlockLocalOverlay,
  DailyShutdown,
  DerailReason,
  GoogleAccountHint,
  OutcomeMatch,
  ParkingLotItem,
  TimeBlock,
  WorkDepth,
} from './types';
import {
  addDaysToDateKey,
  addMinutesToTime,
  calculateDayMetrics,
  computeDurationMinutes,
  formatReadableDate,
  getBlockStatus,
  minutesToTime,
  parseTimeToMinutes,
  snapMinutes,
} from './utils/time';

export const App: React.FC = () => {
  const clock = useWorkerClock();

  // Offline / signed-out blocks
  const [offlineBlocks, setOfflineBlocks] = useState<TimeBlock[]>(
    () => ensureInitialized().blocks
  );
  // Live Google Calendar blocks keyed by YYYY-MM-DD (Single Source of Truth when signed in)
  const [googleBlocksByDate, setGoogleBlocksByDate] = useState<
    Record<string, TimeBlock[]>
  >({});
  // Local ADHD check-in & notification overlay keyed by `${calendarId}:${eventId}`
  const [overlays, setOverlays] = useState<Record<string, BlockLocalOverlay>>(
    () => loadBlockOverlays()
  );

  const [parkingItems, setParkingItems] = useState<ParkingLotItem[]>(
    () => ensureInitialized().parking
  );
  const [shutdowns, setShutdowns] = useState<Record<string, DailyShutdown>>(
    () => loadShutdowns()
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(
    () => clock.nowDateKey
  );
  const [notifPermission, setNotifPermission] =
    useState<NotificationPermissionState>(() =>
      getNotificationPermissionState()
    );

  // Modals & Layers
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<TimeBlock | null>(null);
  const [suggestedStart, setSuggestedStart] = useState<string | undefined>(
    undefined
  );
  const [checkInBlockId, setCheckInBlockId] = useState<string | null>(null);
  const [shutdownModalOpen, setShutdownModalOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);

  // Google Auth & Multi-Calendar State
  const [gcalSession, setGcalSession] = useState<GoogleAuthSession | null>(() =>
    loadGoogleSession()
  );
  const [accountHint, setAccountHint] = useState<GoogleAccountHint | null>(() =>
    loadGoogleAccountHint()
  );
  const [gcalCalendars, setGcalCalendars] = useState<GoogleCalendarOption[]>(
    []
  );
  const [isFetchingCalendars, setIsFetchingCalendars] = useState(false);
  const [gcalError, setGcalError] = useState<string | null>(null);

  const overlaysRef = useRef(overlays);
  useEffect(() => {
    overlaysRef.current = overlays;
    saveBlockOverlays(overlays);
  }, [overlays]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveBlocks(offlineBlocks);
  }, [offlineBlocks]);

  useEffect(() => {
    saveParkingLot(parkingItems);
  }, [parkingItems]);

  useEffect(() => {
    saveShutdowns(shutdowns);
  }, [shutdowns]);

  // Monitor OAuth access token expiry
  useEffect(() => {
    if (!gcalSession) return;
    if (Date.now() >= gcalSession.expiresAt - 15_000) {
      setGcalSession(null);
      setGcalError('Google session expired. Reconnect to continue.');
    }
  }, [gcalSession, clock.now]);

  const writableCalendars = useMemo(
    () => gcalCalendars.filter((c) => isCalendarWritable(c)),
    [gcalCalendars]
  );

  const enabledCalendarIds = useMemo(() => {
    if (settings.googleEnabledCalendarIds) {
      return settings.googleEnabledCalendarIds;
    }
    return getDefaultEnabledCalendarIds(gcalCalendars);
  }, [settings.googleEnabledCalendarIds, gcalCalendars]);

  const defaultWritableCalendarId = useMemo(
    () =>
      getDefaultWritableCalendarId(
        settings.googleDefaultCalendarId,
        gcalCalendars
      ),
    [settings.googleDefaultCalendarId, gcalCalendars]
  );

  // Unified blocks view: Google Calendar events when signed in, offline blocks when signed out
  const allActiveBlocks = useMemo(() => {
    if (!gcalSession) return offlineBlocks;
    return Object.values(googleBlocksByDate).flat();
  }, [gcalSession, googleBlocksByDate, offlineBlocks]);

  const upsertBlockOverlay = useCallback(
    (block: TimeBlock, removeOldKey?: string) => {
      setOverlays((prev) => {
        const next = { ...prev };
        if (removeOldKey && removeOldKey !== `${block.googleCalendarId}:${block.googleEventId}`) {
          delete next[removeOldKey];
        }
        const extracted = extractOverlayFromBlock(
          block,
          block.googleCalendarId && block.googleEventId
            ? prev[makeOverlayKey(block.googleCalendarId, block.googleEventId)]
            : undefined
        );
        if (extracted) {
          next[extracted.key] = extracted;
        }
        return next;
      });
    },
    []
  );

  const updateGoogleBlockInState = useCallback(
    (blockId: string, updater: (b: TimeBlock) => TimeBlock | null) => {
      setGoogleBlocksByDate((prev) => {
        const next: Record<string, TimeBlock[]> = {};
        for (const [dk, list] of Object.entries(prev)) {
          const updatedList: TimeBlock[] = [];
          for (const item of list) {
            if (item.id === blockId) {
              const res = updater(item);
              if (res) updatedList.push(res);
            } else {
              updatedList.push(item);
            }
          }
          updatedList.sort((a, b) => a.startTime.localeCompare(b.startTime));
          next[dk] = updatedList;
        }
        return next;
      });
    },
    []
  );

  // Pure Read-Only Multi-Calendar Fetch (covers 7-day history + selectedDateKey + today)
  const refreshGoogleEvents = useCallback(
    async (options?: {
      sessionOverride?: GoogleAuthSession;
      calendarsOverride?: GoogleCalendarOption[];
      enabledIdsOverride?: string[];
      centerDateOverride?: string;
    }) => {
      const activeSession = options?.sessionOverride ?? gcalSession;
      const activeCalendars = options?.calendarsOverride ?? gcalCalendars;
      if (!activeSession || activeCalendars.length === 0) return;

      const activeEnabled =
        options?.enabledIdsOverride ??
        settings.googleEnabledCalendarIds ??
        getDefaultEnabledCalendarIds(activeCalendars);

      const centerDate = options?.centerDateOverride ?? selectedDateKey;
      const minDate =
        centerDate < clock.nowDateKey
          ? addDaysToDateKey(centerDate, -6)
          : addDaysToDateKey(clock.nowDateKey, -6);
      const maxDate =
        centerDate > clock.nowDateKey
          ? addDaysToDateKey(centerDate, 1)
          : addDaysToDateKey(clock.nowDateKey, 1);

      setIsFetchingCalendars(true);
      setGcalError(null);

      try {
        const fetchedByDate = await fetchRangeEventsFromCalendars({
          accessToken: activeSession.accessToken,
          calendars: activeCalendars,
          enabledCalendarIds: activeEnabled,
          startDateKey: minDate,
          endDateKey: maxDate,
          overlays: overlaysRef.current,
        });

        setGoogleBlocksByDate((prev) => ({
          ...prev,
          ...fetchedByDate,
        }));
        setSettings((s) => ({
          ...s,
          lastSyncedAt: new Date().toISOString(),
        }));
      } catch (err) {
        if (err instanceof GoogleAuthExpiredError) {
          setGcalSession(null);
          setGcalError(err.message);
        } else {
          setGcalError(
            err instanceof Error
              ? err.message
              : 'Could not load Google Calendar events.'
          );
        }
      } finally {
        setIsFetchingCalendars(false);
      }
    },
    [
      gcalSession,
      gcalCalendars,
      settings.googleEnabledCalendarIds,
      selectedDateKey,
      clock.nowDateKey,
    ]
  );

  // Initialize calendar list + initial multi-calendar pull whenever session becomes active
  useEffect(() => {
    if (!gcalSession) {
      setGcalCalendars([]);
      setGoogleBlocksByDate({});
      return;
    }

    let cancelled = false;
    setIsFetchingCalendars(true);

    fetchUserCalendars(gcalSession.accessToken)
      .then((cals) => {
        if (cancelled) return;
        setGcalCalendars(cals);

        const validIds = new Set(cals.map((c) => c.id));
        const savedEnabled = settings.googleEnabledCalendarIds
          ?.map((id) => resolveCanonicalCalendarId(id, cals))
          .filter((id) => validIds.has(id));

        const initialEnabled =
          savedEnabled && savedEnabled.length > 0
            ? savedEnabled
            : getDefaultEnabledCalendarIds(cals);

        const initialDefaultWrite = getDefaultWritableCalendarId(
          settings.googleDefaultCalendarId,
          cals
        );

        setSettings((s) => ({
          ...s,
          googleEnabledCalendarIds: initialEnabled,
          googleDefaultCalendarId: initialDefaultWrite,
        }));

        return refreshGoogleEvents({
          sessionOverride: gcalSession,
          calendarsOverride: cals,
          enabledIdsOverride: initialEnabled,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setIsFetchingCalendars(false);
        if (err instanceof GoogleAuthExpiredError) {
          setGcalSession(null);
          setGcalError(err.message);
        } else {
          setGcalError(
            err instanceof Error ? err.message : 'Could not load calendars.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
    // Intentionally run when session token changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gcalSession?.accessToken]);

  // Fetch when selectedDateKey or enabledCalendarIds changes while signed in
  useEffect(() => {
    if (!gcalSession || gcalCalendars.length === 0) return;
    void refreshGoogleEvents();
  }, [
    selectedDateKey,
    enabledCalendarIds,
    gcalSession,
    gcalCalendars.length,
    refreshGoogleEvents,
  ]);

  // Notion Calendar style: refresh automatically on tab focus & every 90s
  useEffect(() => {
    if (!gcalSession || gcalCalendars.length === 0) return;

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshGoogleEvents();
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshGoogleEvents();
      }
    }, 90_000);

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [gcalSession, gcalCalendars.length, refreshGoogleEvents]);

  const dayBlocks = useMemo(
    () =>
      allActiveBlocks
        .filter((b) => b.date === selectedDateKey)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [allActiveBlocks, selectedDateKey]
  );

  const todayBlocks = useMemo(
    () =>
      allActiveBlocks
        .filter((b) => b.date === clock.nowDateKey)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [allActiveBlocks, clock.nowDateKey]
  );

  const activeTodayBlock = useMemo(
    () =>
      todayBlocks.find(
        (b) =>
          getBlockStatus(b, clock.nowDateKey, clock.nowMinutesExact) === 'active'
      ) || null,
    [todayBlocks, clock.nowDateKey, clock.nowMinutesExact]
  );

  const nextTodayBlock = useMemo(
    () =>
      todayBlocks.find(
        (b) =>
          getBlockStatus(b, clock.nowDateKey, clock.nowMinutesExact) ===
          'upcoming'
      ) || null,
    [todayBlocks, clock.nowDateKey, clock.nowMinutesExact]
  );

  const unloggedPastOnSelectedDay = useMemo(
    () =>
      dayBlocks.filter(
        (b) =>
          b.outcome === 'unlogged' &&
          getBlockStatus(b, clock.nowDateKey, clock.nowMinutesExact) === 'past'
      ),
    [dayBlocks, clock.nowDateKey, clock.nowMinutesExact]
  );

  const upcomingMovableOnSelectedDay = useMemo(
    () =>
      dayBlocks.filter(
        (b) =>
          !b.googleReadOnly &&
          getBlockStatus(b, clock.nowDateKey, clock.nowMinutesExact) ===
            'upcoming'
      ),
    [dayBlocks, clock.nowDateKey, clock.nowMinutesExact]
  );

  const dayMetrics = useMemo(
    () =>
      calculateDayMetrics(dayBlocks, clock.nowDateKey, clock.nowMinutesExact),
    [dayBlocks, clock.nowDateKey, clock.nowMinutesExact]
  );

  // Detect block finish transition & send notification
  const prevActiveIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const currentlyActiveIds = new Set(
      todayBlocks
        .filter(
          (b) =>
            getBlockStatus(b, clock.nowDateKey, clock.nowMinutesExact) ===
            'active'
        )
        .map((b) => b.id)
    );

    for (const prevId of prevActiveIdsRef.current) {
      if (!currentlyActiveIds.has(prevId)) {
        const finishedBlock = todayBlocks.find((b) => b.id === prevId);
        if (
          finishedBlock &&
          finishedBlock.outcome === 'unlogged' &&
          !finishedBlock.notifiedAt &&
          getBlockStatus(
            finishedBlock,
            clock.nowDateKey,
            clock.nowMinutesExact
          ) === 'past'
        ) {
          const nowIso = new Date().toISOString();
          const markedBlock: TimeBlock = {
            ...finishedBlock,
            notifiedAt: nowIso,
          };

          if (gcalSession) {
            updateGoogleBlockInState(finishedBlock.id, () => markedBlock);
            upsertBlockOverlay(markedBlock);
          } else {
            setOfflineBlocks((prev) =>
              prev.map((item) =>
                item.id === finishedBlock.id ? markedBlock : item
              )
            );
          }

          triggerBlockEndNotification(finishedBlock, {
            soundEnabled: settings.soundEnabled,
            onNotificationClick: (b) => {
              setSelectedDateKey(b.date);
              setCheckInBlockId(b.id);
            },
          });
          setCheckInBlockId(finishedBlock.id);
        }
      }
    }

    prevActiveIdsRef.current = currentlyActiveIds;
  }, [
    todayBlocks,
    clock.nowDateKey,
    clock.nowMinutesExact,
    settings.soundEnabled,
    gcalSession,
    updateGoogleBlockInState,
    upsertBlockOverlay,
  ]);

  useEffect(() => {
    const unloggedTodayCount = todayBlocks.filter(
      (b) =>
        b.outcome === 'unlogged' &&
        getBlockStatus(b, clock.nowDateKey, clock.nowMinutesExact) === 'past'
    ).length;

    if (checkInBlockId || unloggedTodayCount > 0) {
      document.title = `(${unloggedTodayCount || 1}) Log Block · DeepBlock`;
    } else if (activeTodayBlock) {
      const remMins = Math.max(
        1,
        Math.ceil(
          parseTimeToMinutes(activeTodayBlock.endTime) - clock.nowMinutesExact
        )
      );
      document.title = `${remMins}m · ${activeTodayBlock.plannedJob}`;
    } else {
      document.title = 'DeepBlock';
    }
  }, [
    todayBlocks,
    activeTodayBlock,
    checkInBlockId,
    clock.nowDateKey,
    clock.nowMinutesExact,
  ]);

  const handleOpenAddBlock = useCallback((suggested?: string) => {
    setEditingBlock(null);
    setSuggestedStart(suggested);
    setComposerOpen(true);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        composerOpen ||
        checkInBlockId ||
        shutdownModalOpen ||
        helpOpen ||
        calendarModalOpen
      ) {
        return;
      }
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        handleOpenAddBlock();
      } else if (e.key === 'l' || e.key === 'L') {
        if (unloggedPastOnSelectedDay.length > 0) {
          e.preventDefault();
          setCheckInBlockId(unloggedPastOnSelectedDay[0].id);
        }
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        setCalendarModalOpen(true);
      } else if (e.key === '?') {
        e.preventDefault();
        setHelpOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    composerOpen,
    checkInBlockId,
    shutdownModalOpen,
    helpOpen,
    calendarModalOpen,
    handleOpenAddBlock,
    unloggedPastOnSelectedDay,
  ]);

  // Direct 1:1 Create / Modify / Move Event
  const handleSaveBlock = async (data: {
    id?: string;
    date: string;
    startTime: string;
    endTime: string;
    plannedJob: string;
    plannedDepth: WorkDepth;
    goalNote?: string;
    calendarId?: string;
  }) => {
    const durationMinutes = computeDurationMinutes(data.startTime, data.endTime);

    if (!gcalSession) {
      // Offline mode
      if (data.id) {
        setOfflineBlocks((prev) =>
          prev.map((b) => {
            if (b.id !== data.id) return b;
            const timeChanged =
              b.startTime !== data.startTime || b.endTime !== data.endTime;
            return {
              ...b,
              startTime: data.startTime,
              endTime: data.endTime,
              durationMinutes,
              plannedJob: data.plannedJob,
              plannedDepth: data.plannedDepth,
              goalNote: data.goalNote,
              isSample: false,
              originalStartTime: b.originalStartTime ?? b.startTime,
              originalEndTime: b.originalEndTime ?? b.endTime,
              revisionCount: timeChanged
                ? (b.revisionCount || 0) + 1
                : b.revisionCount,
            };
          })
        );
      } else {
        const newBlock: TimeBlock = {
          id: createId(),
          date: data.date,
          startTime: data.startTime,
          endTime: data.endTime,
          originalStartTime: data.startTime,
          originalEndTime: data.endTime,
          durationMinutes,
          plannedJob: data.plannedJob,
          plannedDepth: data.plannedDepth,
          goalNote: data.goalNote,
          outcome: 'unlogged',
          syncSource: 'local',
        };
        setOfflineBlocks((prev) => [...prev, newBlock]);
      }
      return;
    }

    // Signed-in mode: Google Calendar = Single Source of Truth
    if (data.id) {
      const existing = allActiveBlocks.find((b) => b.id === data.id);
      if (!existing) return;

      const timeChanged =
        existing.startTime !== data.startTime ||
        existing.endTime !== data.endTime;

      const optimisticBlock: TimeBlock = {
        ...existing,
        startTime: existing.googleReadOnly ? existing.startTime : data.startTime,
        endTime: existing.googleReadOnly ? existing.endTime : data.endTime,
        durationMinutes: existing.googleReadOnly
          ? existing.durationMinutes
          : durationMinutes,
        plannedJob: existing.googleReadOnly
          ? existing.plannedJob
          : data.plannedJob,
        plannedDepth: data.plannedDepth,
        goalNote: data.goalNote,
        originalStartTime: existing.originalStartTime ?? existing.startTime,
        originalEndTime: existing.originalEndTime ?? existing.endTime,
        revisionCount:
          !existing.googleReadOnly && timeChanged
            ? (existing.revisionCount || 0) + 1
            : existing.revisionCount,
      };

      const oldOverlayKey =
        existing.googleCalendarId && existing.googleEventId
          ? makeOverlayKey(existing.googleCalendarId, existing.googleEventId)
          : undefined;

      updateGoogleBlockInState(existing.id, () => optimisticBlock);
      upsertBlockOverlay(optimisticBlock);

      if (
        !existing.googleReadOnly &&
        existing.googleEventId &&
        existing.googleCalendarId
      ) {
        const targetCal = writableCalendars.find(
          (c) => c.id === (data.calendarId || existing.googleCalendarId)
        );
        try {
          const updatedRemote = await updateGoogleCalendarEvent({
            accessToken: gcalSession.accessToken,
            block: optimisticBlock,
            sourceCalendarId: existing.googleCalendarId,
            targetCalendar: targetCal,
          });
          updateGoogleBlockInState(existing.id, () => updatedRemote);
          upsertBlockOverlay(updatedRemote, oldOverlayKey);
        } catch (err) {
          if (err instanceof GoogleAuthExpiredError) {
            setGcalSession(null);
            setGcalError(err.message);
          } else {
            setGcalError(
              err instanceof Error
                ? err.message
                : 'Could not update Google Calendar event.'
            );
          }
        }
      }
    } else {
      const chosenCal =
        writableCalendars.find((c) => c.id === data.calendarId) ||
        writableCalendars.find((c) => c.id === defaultWritableCalendarId) ||
        writableCalendars[0];

      if (!chosenCal) {
        setGcalError('No writable Google Calendar available.');
        return;
      }

      // Ensure chosen calendar is visible on timeline
      if (!enabledCalendarIds.includes(chosenCal.id)) {
        setSettings((s) => ({
          ...s,
          googleEnabledCalendarIds: [...enabledCalendarIds, chosenCal.id],
        }));
      }

      const tempBlock: TimeBlock = {
        id: createId(),
        date: data.date,
        startTime: data.startTime,
        endTime: data.endTime,
        originalStartTime: data.startTime,
        originalEndTime: data.endTime,
        durationMinutes,
        plannedJob: data.plannedJob,
        plannedDepth: data.plannedDepth,
        goalNote: data.goalNote,
        outcome: 'unlogged',
        googleCalendarId: chosenCal.id,
        googleCalendarName: chosenCal.summary,
        googleCalendarColor: chosenCal.backgroundColor,
        googleReadOnly: false,
        syncSource: 'local',
      };

      setGoogleBlocksByDate((prev) => ({
        ...prev,
        [data.date]: [...(prev[data.date] || []), tempBlock].sort((a, b) =>
          a.startTime.localeCompare(b.startTime)
        ),
      }));

      try {
        const createdRemote = await createGoogleCalendarEvent({
          accessToken: gcalSession.accessToken,
          calendar: chosenCal,
          block: tempBlock,
        });
        updateGoogleBlockInState(tempBlock.id, () => createdRemote);
        upsertBlockOverlay(createdRemote);
      } catch (err) {
        // Roll back optimistic insert on failure
        updateGoogleBlockInState(tempBlock.id, () => null);
        if (err instanceof GoogleAuthExpiredError) {
          setGcalSession(null);
          setGcalError(err.message);
        } else {
          setGcalError(
            err instanceof Error
              ? err.message
              : 'Could not create Google Calendar event.'
          );
        }
      }
    }
  };

  // Direct 1:1 Delete Event
  const handleDeleteBlock = async (id: string) => {
    if (!gcalSession) {
      setOfflineBlocks((prev) => prev.filter((b) => b.id !== id));
      return;
    }

    const target = allActiveBlocks.find((b) => b.id === id);
    if (!target || target.googleReadOnly) return;

    updateGoogleBlockInState(id, () => null);

    if (target.googleEventId && target.googleCalendarId) {
      try {
        await deleteGoogleCalendarEvent({
          accessToken: gcalSession.accessToken,
          calendarId: target.googleCalendarId,
          eventId: target.googleEventId,
        });
      } catch (err) {
        if (err instanceof GoogleAuthExpiredError) {
          setGcalSession(null);
          setGcalError(err.message);
        } else {
          setGcalError(
            err instanceof Error
              ? err.message
              : 'Could not delete Google Calendar event.'
          );
          void refreshGoogleEvents();
        }
      }
    }
  };

  // Direct 1:1 Log Check-In Outcome
  const handleSubmitCheckIn = async (
    blockId: string,
    payload: {
      outcome: OutcomeMatch;
      actualDone: string;
      actualDepth: WorkDepth;
      derailReason?: DerailReason;
    }
  ) => {
    const nowIso = new Date().toISOString();
    const existing = allActiveBlocks.find((b) => b.id === blockId);

    const remainingOther = unloggedPastOnSelectedDay.filter(
      (b) => b.id !== blockId
    );
    if (remainingOther.length > 0) {
      setCheckInBlockId(remainingOther[0].id);
    } else {
      setCheckInBlockId(null);
    }

    if (!existing) return;

    const updatedBlock: TimeBlock = {
      ...existing,
      outcome: payload.outcome,
      actualDone: payload.actualDone,
      actualDepth: payload.actualDepth,
      derailReason: payload.derailReason,
      loggedAt: nowIso,
      notifiedAt: existing.notifiedAt || nowIso,
      isSample: false,
    };

    if (!gcalSession) {
      setOfflineBlocks((prev) =>
        prev.map((b) => (b.id === blockId ? updatedBlock : b))
      );
      return;
    }

    updateGoogleBlockInState(blockId, () => updatedBlock);
    upsertBlockOverlay(updatedBlock);

    if (
      !existing.googleReadOnly &&
      existing.googleEventId &&
      existing.googleCalendarId
    ) {
      try {
        const synced = await updateGoogleCalendarEvent({
          accessToken: gcalSession.accessToken,
          block: updatedBlock,
          sourceCalendarId: existing.googleCalendarId,
        });
        updateGoogleBlockInState(blockId, () => synced);
        upsertBlockOverlay(synced);
      } catch (err) {
        if (err instanceof GoogleAuthExpiredError) {
          setGcalSession(null);
          setGcalError(err.message);
        }
      }
    }
  };

  const handleExtendBlock15m = async (blockId: string) => {
    const target = allActiveBlocks.find((b) => b.id === blockId);
    if (!target || target.googleReadOnly) return;
    const oldEndMins = parseTimeToMinutes(target.endTime);
    const modifiedBlocks: TimeBlock[] = [];

    const transformBlock = (b: TimeBlock): TimeBlock => {
      if (b.date !== target.date || b.googleReadOnly) return b;
      if (b.id === blockId) {
        const newEnd = addMinutesToTime(b.endTime, 15);
        const updated: TimeBlock = {
          ...b,
          endTime: newEnd,
          durationMinutes: computeDurationMinutes(b.startTime, newEnd),
          originalStartTime: b.originalStartTime ?? b.startTime,
          originalEndTime: b.originalEndTime ?? b.endTime,
          notifiedAt: undefined,
        };
        modifiedBlocks.push(updated);
        return updated;
      }
      if (parseTimeToMinutes(b.startTime) >= oldEndMins) {
        const newStart = addMinutesToTime(b.startTime, 15);
        const newEnd = addMinutesToTime(b.endTime, 15);
        const updated: TimeBlock = {
          ...b,
          startTime: newStart,
          endTime: newEnd,
          durationMinutes: computeDurationMinutes(newStart, newEnd),
          originalStartTime: b.originalStartTime ?? b.startTime,
          originalEndTime: b.originalEndTime ?? b.endTime,
          revisionCount: (b.revisionCount || 0) + 1,
        };
        modifiedBlocks.push(updated);
        return updated;
      }
      return b;
    };

    if (!gcalSession) {
      setOfflineBlocks((prev) => prev.map(transformBlock));
      return;
    }

    setGoogleBlocksByDate((prev) => ({
      ...prev,
      [target.date]: (prev[target.date] || [])
        .map(transformBlock)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    }));

    for (const mod of modifiedBlocks) {
      upsertBlockOverlay(mod);
      if (mod.googleEventId && mod.googleCalendarId) {
        try {
          const synced = await updateGoogleCalendarEvent({
            accessToken: gcalSession.accessToken,
            block: mod,
            sourceCalendarId: mod.googleCalendarId,
          });
          updateGoogleBlockInState(mod.id, () => synced);
          upsertBlockOverlay(synced);
        } catch (err) {
          if (err instanceof GoogleAuthExpiredError) {
            setGcalSession(null);
            setGcalError(err.message);
            break;
          }
        }
      }
    }
  };

  const handleShiftUpcoming = async (deltaMinutes: number) => {
    const upcomingIds = new Set(upcomingMovableOnSelectedDay.map((b) => b.id));
    const modifiedBlocks: TimeBlock[] = [];

    const transformBlock = (b: TimeBlock): TimeBlock => {
      if (!upcomingIds.has(b.id) || b.googleReadOnly) return b;
      const newStart = addMinutesToTime(b.startTime, deltaMinutes);
      const newEnd = addMinutesToTime(b.endTime, deltaMinutes);
      const updated: TimeBlock = {
        ...b,
        startTime: newStart,
        endTime: newEnd,
        durationMinutes: computeDurationMinutes(newStart, newEnd),
        originalStartTime: b.originalStartTime ?? b.startTime,
        originalEndTime: b.originalEndTime ?? b.endTime,
        revisionCount: (b.revisionCount || 0) + 1,
      };
      modifiedBlocks.push(updated);
      return updated;
    };

    if (!gcalSession) {
      setOfflineBlocks((prev) => prev.map(transformBlock));
      return;
    }

    setGoogleBlocksByDate((prev) => ({
      ...prev,
      [selectedDateKey]: (prev[selectedDateKey] || [])
        .map(transformBlock)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    }));

    for (const mod of modifiedBlocks) {
      upsertBlockOverlay(mod);
      if (mod.googleEventId && mod.googleCalendarId) {
        try {
          const synced = await updateGoogleCalendarEvent({
            accessToken: gcalSession.accessToken,
            block: mod,
            sourceCalendarId: mod.googleCalendarId,
          });
          updateGoogleBlockInState(mod.id, () => synced);
          upsertBlockOverlay(synced);
        } catch (err) {
          if (err instanceof GoogleAuthExpiredError) {
            setGcalSession(null);
            setGcalError(err.message);
            break;
          }
        }
      }
    }
  };

  const handleSimulateFinish = (block: TimeBlock) => {
    triggerBlockEndNotification(block, {
      soundEnabled: settings.soundEnabled,
      onNotificationClick: (b) => setCheckInBlockId(b.id),
    });
    setCheckInBlockId(block.id);
  };

  const handleAddParkingThought = (text: string, duringBlock?: TimeBlock) => {
    const newItem: ParkingLotItem = {
      id: createId(),
      text,
      createdAt: new Date().toISOString(),
      capturedDuringBlockId: duringBlock?.id,
      capturedDuringJob: duringBlock?.plannedJob,
      resolved: false,
    };
    setParkingItems((prev) => [newItem, ...prev]);
  };

  const handleScheduleParkedItem = (item: ParkingLotItem) => {
    const lastEnd = dayBlocks[dayBlocks.length - 1]?.endTime;
    const defaultStart =
      lastEnd ||
      minutesToTime(snapMinutes(Math.round(clock.nowMinutesExact), 15));
    const endTime = addMinutesToTime(defaultStart, 30);

    void handleSaveBlock({
      date: selectedDateKey,
      startTime: defaultStart,
      endTime,
      plannedJob: item.text,
      plannedDepth: 'shallow',
      goalNote: 'From Brain Dump',
      calendarId: defaultWritableCalendarId,
    });

    setParkingItems((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, resolved: true } : p))
    );
  };

  const handleResetDemoDay = () => {
    if (gcalSession) return;
    const sample = buildSampleDayAroundNow(selectedDateKey);
    setOfflineBlocks((prev) => [
      ...prev.filter((b) => b.date !== selectedDateKey),
      ...sample.blocks,
    ]);
    setParkingItems(sample.parkingItems);
    setHelpOpen(false);
  };

  const handleStartEmptyDay = () => {
    if (gcalSession) return;
    markDayInitializedEmpty();
    const sampleIds = new Set(
      offlineBlocks.filter((b) => b.isSample).map((b) => b.id)
    );
    setOfflineBlocks((prev) =>
      prev.filter((b) => !b.isSample && b.date !== selectedDateKey)
    );
    setParkingItems((prev) =>
      prev.filter(
        (item) =>
          !item.capturedDuringBlockId ||
          !sampleIds.has(item.capturedDuringBlockId)
      )
    );
    setHelpOpen(false);
  };

  const feedbackUrl = useMemo(() => getConfiguredFeedbackUrl(), []);

  const handleExportJson = () => {
    const json = exportAllDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deepblock-${selectedDateKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRequestNotifications = async () => {
    const res = await requestBrowserNotificationPermission();
    setNotifPermission(res);
  };

  const handleConnectGoogle = async (
    clientIdOverride?: string,
    forceSelectAccount?: boolean
  ) => {
    setGcalError(null);
    const cid =
      clientIdOverride || getConfiguredClientId(settings.googleClientId);
    if (!cid) {
      setCalendarModalOpen(true);
      return;
    }
    try {
      const session = await signInWithGoogle(cid, {
        forceAccountSelect: forceSelectAccount,
        loginHint: accountHint?.email,
      });
      setGcalSession(session);
      setAccountHint({
        email: session.email,
        name: session.name,
        picture: session.picture,
      });
      setCalendarModalOpen(false);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not sign in with Google.';
      setGcalError(message);
      if (message !== 'Sign-in window closed before finishing.') {
        setCalendarModalOpen(true);
      }
    }
  };

  const handleTopBarSignInClick = () => {
    const cid = getConfiguredClientId(settings.googleClientId);
    if (cid) {
      void handleConnectGoogle(cid);
    } else {
      setCalendarModalOpen(true);
    }
  };

  const handleDisconnectGoogle = () => {
    signOutFromGoogle(gcalSession);
    setGcalSession(null);
    setGcalCalendars([]);
    setGoogleBlocksByDate({});
    setGcalError(null);
  };

  const handleToggleCalendar = (calendarId: string) => {
    const canonical = resolveCanonicalCalendarId(calendarId, gcalCalendars);
    const currentSet = new Set(
      enabledCalendarIds.map((id) =>
        resolveCanonicalCalendarId(id, gcalCalendars)
      )
    );
    if (currentSet.has(canonical)) {
      currentSet.delete(canonical);
    } else {
      currentSet.add(canonical);
    }
    const nextEnabled = Array.from(currentSet);
    setSettings((s) => ({
      ...s,
      googleEnabledCalendarIds: nextEnabled,
    }));
  };

  const handleScanDuplicates = async (): Promise<DuplicateCandidate[]> => {
    if (!gcalSession) return [];
    return scanDeepBlockDuplicates({
      accessToken: gcalSession.accessToken,
      calendars: gcalCalendars,
      centerDateKey: selectedDateKey,
      preferredCalendarId: defaultWritableCalendarId,
    });
  };

  const handleDeleteDuplicates = async (
    candidates: DuplicateCandidate[]
  ): Promise<number> => {
    if (!gcalSession) return 0;
    const removed = await deleteDuplicateEvents({
      accessToken: gcalSession.accessToken,
      candidates,
    });
    await refreshGoogleEvents();
    return removed;
  };

  const checkInBlock = useMemo(
    () => allActiveBlocks.find((b) => b.id === checkInBlockId) || null,
    [allActiveBlocks, checkInBlockId]
  );

  return (
    <div className="min-h-screen transition-colors">
      {/* Swiss Editorial Masthead */}
      <header className="sticky top-0 z-30 swiss-rule-b bg-[#f6f5f0]/95 dark:bg-[#0d0d0d]/95 backdrop-blur-xs">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Wordmark */}
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 bg-[#FF3B1D] inline-block" />
            <h1 className="text-sm font-semibold uppercase tracking-widest">
              DeepBlock
            </h1>
          </div>

          {/* Date Selector */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setSelectedDateKey((d) => addDaysToDateKey(d, -1))
              }
              title="Previous day"
              aria-label="Previous day"
              className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDateKey(clock.nowDateKey)}
              title="Back to today"
              className="px-2 py-1 text-xs font-mono-time uppercase tracking-wider hover:text-[#FF3B1D] transition-colors"
            >
              {formatReadableDate(selectedDateKey)}
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedDateKey((d) => addDaysToDateKey(d, 1))
              }
              title="Next day"
              aria-label="Next day"
              className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Minimal Toolbar + Prominent Google Sign-In */}
          <div className="flex items-center gap-1">
            {!gcalSession ? (
              <button
                type="button"
                onClick={handleTopBarSignInClick}
                title="Sign in with Google Calendar (C)"
                className="mr-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:border-neutral-900 dark:hover:border-neutral-100 transition-colors"
              >
                <Calendar className="w-3.5 h-3.5 text-[#FF3B1D]" />
                <span>Sign in</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCalendarModalOpen(true)}
                title={`Google Calendar: ${gcalSession.email || 'Connected'} (C)`}
                className="mr-1 inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-neutral-800 hover:border-neutral-500 transition-colors text-xs"
              >
                {isFetchingCalendars ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#FF3B1D]" />
                ) : gcalSession.picture ? (
                  <img
                    src={gcalSession.picture}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full"
                  />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                )}
                <span className="hidden md:inline font-mono-time text-[11px] max-w-28 truncate">
                  {gcalSession.email?.split('@')[0] || 'Synced'}
                </span>
              </button>
            )}

            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={handleRequestNotifications}
                title="Turn on browser notifications"
                aria-label="Enable notifications"
                className="p-2 text-[#FF3B1D] hover:bg-neutral-200/50 dark:hover:bg-neutral-800"
              >
                <Bell className="w-4 h-4" />
              </button>
            )}
            {notifPermission === 'denied' && (
              <span
                title="Browser notifications blocked — in-app sound & popup will still work"
                className="p-2 text-neutral-400"
              >
                <BellOff className="w-4 h-4" />
              </span>
            )}

            <button
              type="button"
              onClick={() =>
                setSettings((s) => ({ ...s, soundEnabled: !s.soundEnabled }))
              }
              title={settings.soundEnabled ? 'Sound on' : 'Sound muted'}
              aria-label="Toggle sound"
              className="p-2 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
            >
              {settings.soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4 text-neutral-400" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setSettings((s) => ({
                  ...s,
                  theme: s.theme === 'dark' ? 'paper' : 'dark',
                }))
              }
              title={
                settings.theme === 'dark' ? 'Light paper mode' : 'Dark mode'
              }
              aria-label="Toggle dark mode"
              className="p-2 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              title="How it works, legend & tools (?)"
              aria-label="Open guide and tools"
              className="p-2 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => handleOpenAddBlock()}
              title="Plan a block (N)"
              className="ml-1 inline-flex items-center gap-1 px-3 py-1.5 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold uppercase tracking-wider hover:opacity-90 transition-opacity"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Plan</span>
            </button>
          </div>
        </div>
      </header>

      {/* Swiss Asymmetric Editorial Grid */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <ActiveFocusBanner
          activeBlock={activeTodayBlock}
          nextBlock={nextTodayBlock}
          nowSecondsOfDay={clock.nowSecondsOfDay}
          isToday={selectedDateKey === clock.nowDateKey}
          use24Hour={settings.use24Hour}
          onQuickStartNow={() => {
            const exactStart = minutesToTime(
              clock.now.getHours() * 60 + clock.now.getMinutes()
            );
            handleOpenAddBlock(exactStart);
          }}
          onCheckInBlock={(b) => setCheckInBlockId(b.id)}
          onSimulateFinish={handleSimulateFinish}
          onAddParkingThought={handleAddParkingThought}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 8 Columns: Today's Plan */}
          <section className="lg:col-span-8 space-y-3">
            {!gcalSession && dayBlocks.some((b) => b.isSample) && (
              <div className="swiss-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-neutral-600 dark:text-neutral-300">
                  Viewing a <strong>sample day</strong> so you can try features right away.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStartEmptyDay}
                    className="px-2.5 py-1 border border-neutral-300 dark:border-neutral-700 hover:border-neutral-900 dark:hover:border-neutral-100 font-medium transition-colors"
                  >
                    Start empty
                  </button>
                  <button
                    type="button"
                    onClick={handleTopBarSignInClick}
                    className="px-2.5 py-1 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 font-medium hover:opacity-90 transition-opacity"
                  >
                    Sign in
                  </button>
                </div>
              </div>
            )}

            <ScheduleRecoveryBar
              unloggedPastCount={unloggedPastOnSelectedDay.length}
              upcomingCount={upcomingMovableOnSelectedDay.length}
              onCatchUpUnlogged={() => {
                if (unloggedPastOnSelectedDay[0]) {
                  setCheckInBlockId(unloggedPastOnSelectedDay[0].id);
                }
              }}
              onShiftUpcoming={handleShiftUpcoming}
            />

            <SplitDayTimeline
              blocks={dayBlocks}
              dateKey={selectedDateKey}
              nowDateKey={clock.nowDateKey}
              nowMinutesExact={clock.nowMinutesExact}
              use24Hour={settings.use24Hour}
              onAddBlock={(start) => handleOpenAddBlock(start)}
              onEditBlock={(b) => {
                setEditingBlock(b);
                setComposerOpen(true);
              }}
              onLogBlock={(b) => setCheckInBlockId(b.id)}
            />
          </section>

          {/* Right 4 Columns: Calendars, Numbers & Brain Dump */}
          <aside className="lg:col-span-4 space-y-5">
            <CalendarsSidebarPanel
              session={gcalSession}
              accountHint={accountHint}
              calendars={gcalCalendars}
              enabledCalendarIds={enabledCalendarIds}
              defaultCalendarId={defaultWritableCalendarId}
              isFetching={isFetchingCalendars}
              onSignInClick={handleTopBarSignInClick}
              onRefresh={() => void refreshGoogleEvents()}
              onOpenSettings={() => setCalendarModalOpen(true)}
              onToggleCalendar={handleToggleCalendar}
            />

            <RealityScoreSidebar
              metrics={dayMetrics}
              allBlocks={allActiveBlocks}
              currentDateKey={selectedDateKey}
              nowDateKey={clock.nowDateKey}
              nowMinutesExact={clock.nowMinutesExact}
              isShutdownComplete={Boolean(
                shutdowns[selectedDateKey]?.completedAt
              )}
              onOpenShutdownRitual={() => setShutdownModalOpen(true)}
            />

            <ParkingLotPanel
              items={parkingItems}
              onAdd={(txt) =>
                handleAddParkingThought(txt, activeTodayBlock ?? undefined)
              }
              onToggle={(id) =>
                setParkingItems((prev) =>
                  prev.map((item) =>
                    item.id === id
                      ? { ...item, resolved: !item.resolved }
                      : item
                  )
                )
              }
              onDelete={(id) =>
                setParkingItems((prev) => prev.filter((item) => item.id !== id))
              }
              onScheduleAsShallow={handleScheduleParkedItem}
            />
          </aside>
        </div>

        {/* Quiet Footer for Testers: Privacy & Feedback */}
        <footer className="pt-6 swiss-rule-t flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono-time text-neutral-400">
          <span>
            Private by design — calendar data stays between your browser and Google.
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
            >
              Guide &amp; Shortcuts
            </button>
            {feedbackUrl && (
              <a
                href={feedbackUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-neutral-600 dark:text-neutral-300 hover:text-[#FF3B1D] transition-colors"
              >
                <MessageSquare className="w-3 h-3" />
                <span>Send feedback</span>
              </a>
            )}
          </div>
        </footer>
      </main>

      {/* Progressive Disclosure Layer: Guide, Icon Key & Data Tools */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md swiss-card shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 swiss-rule-b">
              <h2 className="font-editorial text-xl">Guide & Tools</h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
              <p>
                Pick a block of time and give it <strong>one clear job</strong>.
                When time is up, we&apos;ll nudge you to log what actually
                happened — no guilt if plans changed.
              </p>

              <div className="space-y-2 pt-3 swiss-rule-t">
                <div className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
                  Symbol Key
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-[#FF3B1D]" />
                    <span>Focus</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-500" />
                    <span>Quick tasks</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Coffee className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Break</span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 pt-3 swiss-rule-t">
                <div className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
                  Shortcuts
                </div>
                <div className="flex flex-wrap gap-4 font-mono-time">
                  <span>[N] New block</span>
                  <span>[L] Log block</span>
                  <span>[C] Calendars</span>
                  <span>[?] Guide</span>
                </div>
              </div>

              <div className="space-y-1.5 pt-3 swiss-rule-t">
                <div className="text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
                  Privacy
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  DeepBlock runs 100% in your browser. Your Google Calendar events sync directly with Google and are never sent to third-party servers.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 swiss-rule-t">
                {!gcalSession ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetDemoDay}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Sample day
                    </button>
                    <button
                      type="button"
                      onClick={handleStartEmptyDay}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear day
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-mono-time text-neutral-400">
                    Live Google Calendar mode
                  </span>
                )}
                <div className="flex items-center gap-2">
                  {feedbackUrl && (
                    <a
                      href={feedbackUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Feedback
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Backup
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <BlockComposerModal
        isOpen={composerOpen}
        dateKey={selectedDateKey}
        initialBlock={editingBlock}
        suggestedStartTime={suggestedStart}
        writableCalendars={gcalSession ? writableCalendars : []}
        defaultCalendarId={defaultWritableCalendarId}
        onClose={() => {
          setComposerOpen(false);
          setEditingBlock(null);
        }}
        onSave={(data) => {
          void handleSaveBlock(data);
        }}
        onDelete={(id) => {
          void handleDeleteBlock(id);
        }}
      />

      <CheckInModal
        block={checkInBlock}
        pendingCount={unloggedPastOnSelectedDay.length}
        use24Hour={settings.use24Hour}
        onClose={() => setCheckInBlockId(null)}
        onSubmitLog={(id, payload) => {
          void handleSubmitCheckIn(id, payload);
        }}
        onExtendBlock15m={(id) => {
          void handleExtendBlock15m(id);
        }}
      />

      <ShutdownRitualModal
        isOpen={shutdownModalOpen}
        dateKey={selectedDateKey}
        metrics={dayMetrics}
        openParkingCount={parkingItems.filter((i) => !i.resolved).length}
        existing={shutdowns[selectedDateKey]}
        onClose={() => setShutdownModalOpen(false)}
        onSaveShutdown={(record) =>
          setShutdowns((prev) => ({ ...prev, [record.date]: record }))
        }
      />

      <CalendarSyncModal
        isOpen={calendarModalOpen}
        session={gcalSession}
        calendars={gcalCalendars}
        enabledCalendarIds={enabledCalendarIds}
        defaultCalendarId={defaultWritableCalendarId}
        savedClientId={settings.googleClientId}
        lastSyncedAt={settings.lastSyncedAt}
        isFetching={isFetchingCalendars}
        errorMessage={gcalError}
        onClose={() => setCalendarModalOpen(false)}
        onSaveClientId={(cid) =>
          setSettings((s) => ({ ...s, googleClientId: cid }))
        }
        onConnect={handleConnectGoogle}
        onDisconnect={handleDisconnectGoogle}
        onToggleCalendar={handleToggleCalendar}
        onSelectDefaultCalendar={(calId) =>
          setSettings((s) => ({ ...s, googleDefaultCalendarId: calId }))
        }
        onRefreshNow={() => refreshGoogleEvents()}
        onScanDuplicates={handleScanDuplicates}
        onDeleteDuplicates={handleDeleteDuplicates}
      />
    </div>
  );
};

export default App;
