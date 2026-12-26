import { useEffect, useId, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { boundedRead } from './read-lifecycle';
import { completeSchedule } from './smart-room-allocation';
import type { RoomBlock } from './booking-slot-availability';

type Block = RoomBlock & { id: string };
type Snapshot = { key: string; rows: Block[]; complete: boolean };
const empty = (key: string): Snapshot => ({ key, rows: [], complete: false });
const unavailable = empty('');

/** Restricted to front-desk/owner roles with full operational read policy.
 * Never use a privileged credential or infer availability from a partial result.
 * No guest/payment columns are requested. No archive-column fallback for advice. */
export function useSmartRoomSchedule(enabled: boolean, roleKey: string) {
  const id = useId();
  const [snapshot, setSnapshot] = useState<Snapshot>(() => empty(''));
  useEffect(() => {
    setSnapshot(empty(roleKey));
    if (!enabled) return;
    let alive = true;
    let generation = 0;
    let connected = false;
    let authenticated = false;
    const invalidate = () => { generation++; if (alive) setSnapshot(empty(roleKey)); };
    const refresh = async () => {
      invalidate();
      const current = generation;
      if (!connected || !authenticated) return;
      const result = await boundedRead<Block[]>(async signal => {
        const {data, count, error} = await supabase.from('transactions')
          .select('id,room_id,status,started_at,ends_at,scheduled_check_in,scheduled_check_out,demo_archived_at', {count:'exact'})
          .in('status', ['booking', 'check_in']).is('demo_archived_at', null)
          .order('id').abortSignal(signal);
        return error ? {data:null,error} : completeSchedule(data,count)
          ? {data,error:null} : {data:null,error:{message:'Jadwal aktif belum lengkap'}};
      });
      if (alive && connected && authenticated && current === generation && !result.error && result.data)
        setSnapshot({key:roleKey, rows:result.data, complete:true});
    };
    const channel = supabase.channel('smart-room-schedule-' + id)
      .on('postgres_changes', {event:'*', schema:'public', table:'transactions'}, () => { void refresh(); })
      .subscribe(status => {
        connected = status === 'SUBSCRIBED';
        if (connected) void refresh(); else invalidate();
      });
    // Invalidate on identity/session transitions. Do not run another Supabase
    // request inside its auth callback; defer the refresh to the event loop.
    let authTimer: ReturnType<typeof setTimeout> | undefined;
    const {data: auth} = supabase.auth.onAuthStateChange((event, session) => {
      authenticated = Boolean(session) && event !== 'SIGNED_OUT';
      invalidate();
      clearTimeout(authTimer);
      if (event !== 'SIGNED_OUT' && session) authTimer = setTimeout(() => { void refresh(); }, 0);
    });
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(onFocus, 60_000);
    return () => {
      alive = false; generation++;
      clearTimeout(authTimer); auth.subscription.unsubscribe();
      window.clearInterval(timer); window.removeEventListener('focus', onFocus);
      void supabase.removeChannel(channel);
    };
  }, [enabled, roleKey, id]);
  return enabled && snapshot.key === roleKey ? snapshot : unavailable;
}
