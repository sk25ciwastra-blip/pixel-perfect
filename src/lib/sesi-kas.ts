import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { rpc, useTable } from '@/lib/data-live';
import { usePeran } from '@/lib/peran';
import { wibCalendarDate, watchWibCalendar } from '@/lib/maintenance-calendar';

const ACTIVE_SESSION_KEY = 'baturaden25.active_finance_session_id';
const SESSION_CONTEXT_CHANGE = 'baturaden25:sesi-kas-konteks';

export function setSesiKasKonteks(sessionId: string | null) {
  if (typeof window === 'undefined') return;
  if (sessionId) {
    window.sessionStorage.setItem(ACTIVE_SESSION_KEY, sessionId);
  } else {
    window.sessionStorage.removeItem(ACTIVE_SESSION_KEY);
  }
  // Native storage events do not fire in the same tab that makes the change.
  window.dispatchEvent(new Event(SESSION_CONTEXT_CHANGE));
}

function bacaSesiKasKonteks() {
  if (typeof window === 'undefined') return '';
  return window.sessionStorage.getItem(ACTIVE_SESSION_KEY) ?? '';
}

export function useSesiKasKonteks() {
  const { posisiKode, training } = usePeran();
  const sessions = useTable('finance_cash_sessions');
  const [userId, setUserId] = useState('');
  const [assistedSessionId, setAssistedSessionId] = useState(bacaSesiKasKonteks);
  const [hariWib, setHariWib] = useState(() => wibCalendarDate());
  // Exact midnight WIB + focus/pageshow/visibility repair across suspended PWAs.
  useEffect(() => watchWibCalendar(setHariWib, {
    now: Date.now,
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: id => window.clearTimeout(id),
    window, document,
  }), []);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => {
      setUserId(data.user?.id ?? '');
    });
  }, []);

  useEffect(() => {
    const sync = () => setAssistedSessionId(bacaSesiKasKonteks());
    const handleStorage = (event: StorageEvent) => {
      if (event.key === ACTIVE_SESSION_KEY || event.key === null) sync();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener(SESSION_CONTEXT_CHANGE, sync);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(SESSION_CONTEXT_CHANGE, sync);
    };
  }, []);

  const openSessions = useMemo(
    () => sessions.rows.filter((session) => session.status === 'OPEN'),
    [sessions.rows],
  );
  const ownSession = training.is_training
    ? undefined
    : openSessions.find((session) => session.opened_by === userId);
  const isSessionHelper = posisiKode === 'owner' || posisiKode === 'supervisor';
  const assistedSession = isSessionHelper
    ? openSessions.find((session) => session.id === assistedSessionId)
    : undefined;
  const onlyOpenSession = isSessionHelper && openSessions.length === 1
    ? openSessions[0]
    : undefined;
  const trainingSession = training.is_training && training.session_id
    ? openSessions.find((session) => session.id === training.session_id)
    : undefined;
  // An explicit Owner/Supervisor selection wins over an owned session.
  // If that selection closes, never silently switch the operator to another cash drawer.
  const activeSession = training.is_training
    ? trainingSession
    : isSessionHelper && assistedSessionId
      ? assistedSession
      : ownSession ?? onlyOpenSession;
  const needsAssistedContext = training.is_training
    ? !trainingSession
    : isSessionHelper && !activeSession && (openSessions.length > 0 || Boolean(assistedSessionId));

  // Owner authorized one special continuation for the *current* cash-session
  // UUID. It is stored and expires server-side, not in localStorage or a
  // global role bypass. Errors fail closed to the ordinary midnight rule.
  const continuation = useQuery({
    queryKey: ['finance-session-continuation', activeSession?.id ?? ''],
    enabled: Boolean(activeSession?.id) && !training.is_training,
    queryFn: async () => {
      if (!activeSession?.id) return null;
      const { data, error } = await rpc('read_finance_session_continuation', { _session_id: activeSession.id });
      if (error) throw new Error(error.message);
      const day = data?.continue_through_wib;
      return typeof day === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day) ? day : null;
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const continuationUntilWib = continuation.isSuccess ? continuation.data : null;
  const continuedForToday = Boolean(
    activeSession && activeSession.operational_date < hariWib &&
    continuationUntilWib && hariWib <= continuationUntilWib
  );
  const pastMidnight = Boolean(
    activeSession && activeSession.operational_date < hariWib && !continuedForToday
  );
  return {
    // Temporary continuation is valid only until the SERVER-approved cutoff;
    // once it expires, the old-session ID is blocked and FINAL is mandatory.
    sessionId: pastMidnight ? '' : activeSession?.id ?? '',
    pastMidnight,
    continuationUntilWib: continuedForToday ? continuationUntilWib : null,
    hariWib,
    activeSession,
    openSessions,
    ownSession,
    refreshSessions: sessions.refresh,
    assistedSessionId: isSessionHelper ? assistedSessionId : '',
    selectAssistedSession: (sessionId: string | null) => {
      if (!isSessionHelper || training.is_training) return false;
      if (sessionId && !openSessions.some((session) => session.id === sessionId)) return false;
      setSesiKasKonteks(sessionId);
      return true;
    },
    isSessionHelper,
    isTraining: training.is_training,
    trainingStatus: training.status,
    trainingSupervisorId: training.supervisor_user_id,
    canOpenSession: !training.is_training,
    needsAssistedContext,
    loading: sessions.loading || !userId,
    error: sessions.error,
  };
}
