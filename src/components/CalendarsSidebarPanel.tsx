import React from 'react';
import {
  Calendar,
  Check,
  Lock,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import {
  GoogleAuthSession,
  GoogleCalendarOption,
  isCalendarWritable,
  resolveCanonicalCalendarId,
} from '../services/googleCalendar';
import { GoogleAccountHint } from '../types';

interface CalendarsSidebarPanelProps {
  session: GoogleAuthSession | null;
  accountHint: GoogleAccountHint | null;
  calendars: GoogleCalendarOption[];
  enabledCalendarIds: string[];
  defaultCalendarId: string;
  isFetching: boolean;
  onSignInClick: () => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onToggleCalendar: (calendarId: string) => void;
}

export const CalendarsSidebarPanel: React.FC<CalendarsSidebarPanelProps> = ({
  session,
  accountHint,
  calendars,
  enabledCalendarIds,
  defaultCalendarId,
  isFetching,
  onSignInClick,
  onRefresh,
  onOpenSettings,
  onToggleCalendar,
}) => {
  const canonicalDefault = resolveCanonicalCalendarId(
    defaultCalendarId,
    calendars
  );
  const enabledSet = new Set(
    enabledCalendarIds.map((id) => resolveCanonicalCalendarId(id, calendars))
  );

  return (
    <div className="swiss-card">
      {/* Header */}
      <div className="px-5 py-3.5 swiss-rule-b flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <Calendar className="w-3.5 h-3.5 text-[#FF3B1D] shrink-0" />
          <h3 className="text-xs font-semibold uppercase tracking-widest truncate">
            Calendars
          </h3>
        </div>

        {session && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isFetching}
              title="Refresh calendars"
              aria-label="Refresh calendars"
              className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-[#FF3B1D]' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Calendar settings & cleanup"
              aria-label="Calendar settings"
              className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {!session ? (
        <div className="p-5 space-y-3">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
            {accountHint?.email
              ? `Reconnect ${accountHint.email} to view and update your Google Calendars live.`
              : 'Sign in with Google to view all your calendars and keep events in sync.'}
          </p>
          <button
            type="button"
            onClick={onSignInClick}
            className="w-full py-2 px-3 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold uppercase tracking-wider hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>
              {accountHint?.email ? 'Reconnect Google' : 'Sign in with Google'}
            </span>
          </button>
        </div>
      ) : (
        <div className="p-4 space-y-2.5">
          {/* Account line */}
          <div className="flex items-center gap-2 text-[11px] font-mono-time text-neutral-400 pb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">{session.email || 'Connected'}</span>
          </div>

          {/* Multi-Calendar Checklist */}
          {calendars.length === 0 ? (
            <div className="text-xs text-neutral-400 py-2 font-mono-time">
              {isFetching ? 'Loading calendars...' : 'No calendars found'}
            </div>
          ) : (
            <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
              {calendars.map((cal) => {
                const checked = enabledSet.has(cal.id);
                const color = cal.backgroundColor || '#FF3B1D';
                const writable = isCalendarWritable(cal);
                const isDefault = cal.id === canonicalDefault && writable;

                return (
                  <button
                    key={cal.id}
                    type="button"
                    onClick={() => onToggleCalendar(cal.id)}
                    className="w-full flex items-center justify-between gap-2 py-1.5 px-2 text-left text-xs hover:bg-neutral-900/[0.04] dark:hover:bg-white/[0.04] transition-colors group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 flex items-center justify-center shrink-0 border transition-colors"
                        style={{
                          backgroundColor: checked ? color : 'transparent',
                          borderColor: color,
                        }}
                      >
                        {checked && (
                          <Check className="w-2.5 h-2.5 text-white stroke-[3]" />
                        )}
                      </span>
                      <span
                        className={`truncate ${
                          checked
                            ? 'text-neutral-900 dark:text-neutral-100 font-medium'
                            : 'text-neutral-400'
                        }`}
                      >
                        {cal.summary}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isDefault && (
                        <span
                          title="Default calendar for new blocks"
                          className="text-[9px] font-mono-time uppercase tracking-wider px-1.5 py-0.5 border border-neutral-300 dark:border-neutral-700 text-neutral-500"
                        >
                          Default
                        </span>
                      )}
                      {!writable && (
                        <span title="Read-only calendar">
                          <Lock className="w-3 h-3 text-neutral-400" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
