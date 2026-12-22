import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  DuplicateCandidate,
  GoogleAuthSession,
  GoogleCalendarOption,
  getConfiguredClientId,
  hasEnvClientId,
  isCalendarWritable,
  resolveCanonicalCalendarId,
} from '../services/googleCalendar';

interface CalendarSyncModalProps {
  isOpen: boolean;
  session: GoogleAuthSession | null;
  calendars: GoogleCalendarOption[];
  enabledCalendarIds: string[];
  defaultCalendarId: string;
  savedClientId?: string;
  lastSyncedAt?: string;
  isFetching: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSaveClientId: (clientId: string) => void;
  onConnect: (
    clientIdOverride?: string,
    forceSelectAccount?: boolean
  ) => Promise<void>;
  onDisconnect: () => void;
  onToggleCalendar: (calendarId: string) => void;
  onSelectDefaultCalendar: (calendarId: string) => void;
  onRefreshNow: () => Promise<void>;
  onScanDuplicates: () => Promise<DuplicateCandidate[]>;
  onDeleteDuplicates: (candidates: DuplicateCandidate[]) => Promise<number>;
}

export const CalendarSyncModal: React.FC<CalendarSyncModalProps> = ({
  isOpen,
  session,
  calendars,
  enabledCalendarIds,
  defaultCalendarId,
  savedClientId,
  lastSyncedAt,
  isFetching,
  errorMessage,
  onClose,
  onSaveClientId,
  onConnect,
  onDisconnect,
  onToggleCalendar,
  onSelectDefaultCalendar,
  onRefreshNow,
  onScanDuplicates,
  onDeleteDuplicates,
}) => {
  const envClientIdPresent = hasEnvClientId();
  const effectiveClientId = getConfiguredClientId(savedClientId);
  const [clientIdInput, setClientIdInput] = useState(savedClientId || '');
  const [showClientIdEdit, setShowClientIdEdit] = useState(!effectiveClientId);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [showDevOptions, setShowDevOptions] = useState(!envClientIdPresent);
  const [isConnecting, setIsConnecting] = useState(false);
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  // Duplicate cleanup progressive disclosure state
  const [showCleanup, setShowCleanup] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isDeletingDups, setIsDeletingDups] = useState(false);
  const [dupCandidates, setDupCandidates] = useState<
    DuplicateCandidate[] | null
  >(null);
  const [selectedDupKeys, setSelectedDupKeys] = useState<Set<string>>(
    new Set()
  );
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const currentEffective = getConfiguredClientId(savedClientId);
    setClientIdInput(savedClientId || currentEffective);
    setShowClientIdEdit(!currentEffective);
    setShowDevOptions(!hasEnvClientId());
    setDupCandidates(null);
    setCleanupNotice(null);
  }, [isOpen, savedClientId]);

  if (!isOpen) return null;

  const originUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'http://localhost:5173';

  const writableCalendars = calendars.filter((c) => isCalendarWritable(c));
  const canonicalDefault = resolveCanonicalCalendarId(
    defaultCalendarId,
    calendars
  );
  const enabledSet = new Set(
    enabledCalendarIds.map((id) => resolveCanonicalCalendarId(id, calendars))
  );

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(originUrl);
      setCopiedOrigin(true);
      setTimeout(() => setCopiedOrigin(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = clientIdInput.trim() || effectiveClientId;
    if (!trimmed) return;
    if (clientIdInput.trim() && clientIdInput.trim() !== savedClientId) {
      onSaveClientId(clientIdInput.trim());
    }
    setIsConnecting(true);
    try {
      await onConnect(trimmed, Boolean(errorMessage));
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSwitchAccountClick = async () => {
    const trimmed = clientIdInput.trim() || effectiveClientId;
    if (!trimmed) return;
    setIsConnecting(true);
    try {
      await onConnect(trimmed, true);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleScanClick = async () => {
    setIsScanning(true);
    setCleanupNotice(null);
    try {
      const found = await onScanDuplicates();
      setDupCandidates(found);
      setSelectedDupKeys(new Set(found.map((d) => d.key)));
      if (found.length === 0) {
        setCleanupNotice('No duplicate events found (±14 days).');
      }
    } finally {
      setIsScanning(false);
    }
  };

  const handleDeleteSelectedDups = async () => {
    if (!dupCandidates) return;
    const toRemove = dupCandidates.filter((d) => selectedDupKeys.has(d.key));
    if (toRemove.length === 0) return;
    setIsDeletingDups(true);
    try {
      const removed = await onDeleteDuplicates(toRemove);
      setDupCandidates((prev) =>
        prev ? prev.filter((d) => !selectedDupKeys.has(d.key)) : null
      );
      setSelectedDupKeys(new Set());
      setCleanupNotice(
        `Removed ${removed} duplicate ${removed === 1 ? 'event' : 'events'}.`
      );
    } finally {
      setIsDeletingDups(false);
    }
  };

  const formattedLastSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-md swiss-card shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 swiss-rule-b sticky top-0 bg-[var(--bg-surface)] z-10">
          <div className="flex items-center gap-2.5">
            <Calendar className="w-4 h-4 text-[#FF3B1D]" />
            <h2 className="font-editorial text-xl">Google Calendar</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs">
          {/* Error Banner */}
          {errorMessage && (
            <div className="flex items-start gap-2 p-3 border border-[#FF3B1D]/40 bg-[#FF3B1D]/5 text-[#FF3B1D]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {!session ? (
            /* SIGNED-OUT VIEW */
            <form onSubmit={handleConnectSubmit} className="space-y-4">
              <p className="text-neutral-600 dark:text-neutral-300 leading-relaxed">
                Sign in with your Google account so your calendars and DeepBlock act as one — view multiple calendars and create, edit, or delete events directly.
              </p>

              {(showClientIdEdit || !effectiveClientId) && (
                <div className="space-y-2">
                  <label className="block text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
                    Google OAuth Client ID
                  </label>
                  <input
                    type="text"
                    required={!effectiveClientId}
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    placeholder="123456789-abc.apps.googleusercontent.com"
                    className="w-full bg-transparent border border-neutral-300 dark:border-neutral-700 px-3 py-2 font-mono-time text-xs placeholder:text-neutral-400 focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-100"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={
                  isConnecting || (!clientIdInput.trim() && !effectiveClientId)
                }
                className="w-full py-2.5 px-4 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold uppercase tracking-wider hover:opacity-90 disabled:opacity-40 transition-opacity flex items-center justify-center gap-2"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  {isConnecting ? 'Opening Google...' : 'Sign in with Google'}
                </span>
              </button>

              {effectiveClientId && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() => void handleSwitchAccountClick()}
                    className="text-[11px] text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 underline underline-offset-2 transition-colors"
                  >
                    Choose another Google account
                  </button>
                </div>
              )}

              {/* Client-side Privacy Reassurance */}
              <div className="flex items-start gap-2 pt-3 swiss-rule-t text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Your events sync directly between your browser and Google Calendar. DeepBlock runs locally with no tracking servers.
                </span>
              </div>

              {/* Progressive Disclosure Controls */}
              {envClientIdPresent && !showDevOptions ? (
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowDevOptions(true)}
                    className="text-[11px] text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors"
                  >
                    Custom Client ID
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between pt-2 swiss-rule-t text-neutral-500">
                  {effectiveClientId && (
                    <button
                      type="button"
                      onClick={() => setShowClientIdEdit((v) => !v)}
                      className="hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
                    >
                      {showClientIdEdit ? 'Hide Client ID' : 'Edit Client ID'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowSetupGuide((v) => !v)}
                    className="inline-flex items-center gap-1 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors ml-auto"
                  >
                    {showSetupGuide ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    <span>Need a Client ID?</span>
                  </button>
                </div>
              )}

              {/* Layer 2: Friendly Setup Steps */}
              {showSetupGuide && (
                <div className="p-3.5 border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 space-y-2.5 text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  <ol className="list-decimal list-inside space-y-1.5">
                    <li>
                      Enable <strong>Google Calendar API</strong> in Google Cloud Console.
                    </li>
                    <li>
                      Create an <strong>OAuth 2.0 Client ID</strong> (Web application).
                    </li>
                    <li>
                      Add this URL under <strong>Authorized JavaScript origins</strong>:
                    </li>
                  </ol>
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 font-mono-time text-[11px]">
                    <span className="truncate">{originUrl}</span>
                    <button
                      type="button"
                      onClick={handleCopyOrigin}
                      title="Copy URL"
                      className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 shrink-0"
                    >
                      {copiedOrigin ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] text-neutral-400">
                    Tip: You can also set <code>VITE_GOOGLE_CLIENT_ID</code> in{' '}
                    <code>.env.local</code>.
                  </p>
                </div>
              )}
            </form>
          ) : (
            /* SIGNED-IN VIEW */
            <div className="space-y-5">
              {/* Connected Account Bar */}
              <div className="flex items-center justify-between py-2.5 px-3 border border-neutral-200 dark:border-neutral-800">
                <div className="flex items-center gap-2.5 min-w-0">
                  {session.picture ? (
                    <img
                      src={session.picture}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full shrink-0"
                    />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    {session.name && (
                      <div className="font-medium truncate">{session.name}</div>
                    )}
                    <div className="font-mono-time text-[11px] text-neutral-500 truncate">
                      {session.email || 'Google account connected'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onDisconnect}
                  title="Sign out"
                  aria-label="Sign out of Google"
                  className="p-1.5 text-neutral-400 hover:text-[#FF3B1D] transition-colors shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>

              {/* Default Write Calendar Picker */}
              {writableCalendars.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
                    Default calendar for new blocks
                  </label>
                  <select
                    value={canonicalDefault}
                    onChange={(e) => onSelectDefaultCalendar(e.target.value)}
                    className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-medium focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-100"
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

              {/* Visible Calendars Multi-Select */}
              <div className="space-y-2">
                <span className="block text-[10px] font-mono-time uppercase tracking-widest text-neutral-400">
                  Displayed calendars
                </span>
                <div className="border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-200 dark:divide-neutral-800 max-h-44 overflow-y-auto">
                  {calendars.map((cal) => {
                    const checked = enabledSet.has(cal.id);
                    const color = cal.backgroundColor || '#FF3B1D';
                    const writable = isCalendarWritable(cal);
                    return (
                      <button
                        key={cal.id}
                        type="button"
                        onClick={() => onToggleCalendar(cal.id)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 flex items-center justify-center shrink-0 border"
                            style={{
                              backgroundColor: checked ? color : 'transparent',
                              borderColor: color,
                            }}
                          >
                            {checked && (
                              <Check className="w-2.5 h-2.5 text-white stroke-[3]" />
                            )}
                          </span>
                          <span className="truncate font-medium">
                            {cal.summary}
                          </span>
                        </div>
                        {!writable && (
                          <span
                            title="Read-only"
                            className="inline-flex items-center gap-1 text-[10px] font-mono-time text-neutral-400 shrink-0"
                          >
                            <Lock className="w-3 h-3" />
                            Read-only
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Refresh Button + Timestamp */}
              <div className="space-y-2 pt-2 swiss-rule-t">
                <button
                  type="button"
                  disabled={isFetching}
                  onClick={() => void onRefreshNow()}
                  className="w-full py-2 px-4 border border-neutral-900 dark:border-neutral-100 text-xs font-semibold uppercase tracking-wider hover:bg-neutral-900 hover:text-white dark:hover:bg-neutral-100 dark:hover:text-neutral-950 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {isFetching ? 'Refreshing...' : 'Refresh Calendars'}
                  </span>
                </button>
                {formattedLastSync && (
                  <div className="text-[11px] font-mono-time text-neutral-400">
                    Updated {formattedLastSync}
                  </div>
                )}
              </div>

              {/* Progressive Disclosure: Safe Duplicate Cleanup Tool */}
              <div className="pt-2 swiss-rule-t space-y-3">
                <button
                  type="button"
                  onClick={() => setShowCleanup((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
                >
                  {showCleanup ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>Clean up old duplicate events</span>
                </button>

                {showCleanup && (
                  <div className="p-3.5 border border-neutral-200 dark:border-neutral-800 space-y-3 bg-neutral-50/50 dark:bg-neutral-900/30">
                    <p className="text-[11px] text-neutral-500 leading-relaxed">
                      Finds extra copies created earlier by DeepBlock (±14 days). Your original meetings are never touched.
                    </p>

                    <button
                      type="button"
                      disabled={isScanning || isDeletingDups}
                      onClick={() => void handleScanClick()}
                      className="px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:border-neutral-900 dark:hover:border-neutral-100 transition-colors"
                    >
                      {isScanning ? 'Scanning...' : 'Scan for duplicates'}
                    </button>

                    {cleanupNotice && (
                      <div className="text-[11px] font-mono-time text-emerald-700 dark:text-emerald-400">
                        {cleanupNotice}
                      </div>
                    )}

                    {dupCandidates && dupCandidates.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="max-h-36 overflow-y-auto border border-neutral-200 dark:border-neutral-800 divide-y divide-neutral-200 dark:divide-neutral-800 bg-[var(--bg-surface)]">
                          {dupCandidates.map((dup) => {
                            const checked = selectedDupKeys.has(dup.key);
                            return (
                              <label
                                key={dup.key}
                                className="flex items-start gap-2 p-2 cursor-pointer text-[11px]"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    setSelectedDupKeys((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(dup.key)) next.delete(dup.key);
                                      else next.add(dup.key);
                                      return next;
                                    });
                                  }}
                                  className="mt-0.5 accent-[#FF3B1D]"
                                />
                                <div className="min-w-0">
                                  <div className="font-medium truncate">
                                    {dup.summary}
                                  </div>
                                  <div className="font-mono-time text-[10px] text-neutral-400">
                                    {dup.dateKey} · {dup.startTime}–{dup.endTime} ·{' '}
                                    {dup.calendarName}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          disabled={
                            isDeletingDups || selectedDupKeys.size === 0
                          }
                          onClick={() => void handleDeleteSelectedDups()}
                          className="w-full py-2 px-3 bg-[#FF3B1D] text-white text-xs font-semibold uppercase tracking-wider hover:opacity-90 disabled:opacity-40 transition-opacity flex items-center justify-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>
                            {isDeletingDups
                              ? 'Removing...'
                              : `Remove ${selectedDupKeys.size} duplicate${
                                  selectedDupKeys.size === 1 ? '' : 's'
                                }`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
