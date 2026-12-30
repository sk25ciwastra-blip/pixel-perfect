import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { boundedRead } from './read-lifecycle';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { bacaTransaksiOperasional } from './demo-archive';
export type Room = Database['public']['Tables']['rooms']['Row'];
export type Package = Database['public']['Tables']['packages']['Row'];
export type PackageRoomTypePrice = Database['public']['Tables']['package_room_type_prices']['Row'];
export type Guest = Database['public']['Tables']['guests']['Row'];
export type RoomType = Database['public']['Tables']['room_types']['Row'];
export type Employee = Database['public']['Tables']['employees']['Row'];
export type HousekeepingHistory = Database['public']['Tables']['housekeeping_history']['Row'];
export type HousekeepingChecklist = Database['public']['Tables']['housekeeping_checklists']['Row'];
export type HousekeepingMaintenance = Database['public']['Tables']['housekeeping_maintenance']['Row'];
type Tabel = Database['public']['Tables'];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BarisLonggar = any;
type Baris<T extends string> = T extends keyof Tabel ? Tabel[T]['Row'] : BarisLonggar;

/** Pemanggil fungsi database untuk fungsi yang belum tercantum di definisi tipe. */
export const rpc = ((fn: string, args?: Record<string, unknown>) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (supabase.rpc as any)(fn, args)) as (
  fn: string,
  args?: Record<string, unknown>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
) => Promise<{ data: any; error: { message: string } | null }>;

export function useTransaksiOperasional() {
  return useTable('transactions', true, undefined, true);
}

export function useTable<T extends string>(
  table: T,
  enabled = true,
  scope?: { column: string; value: string },
  transaksiOperasional = false,
  readAllPages = false,
) {
  const scopeColumn = scope?.column;
  const scopeValue = scope?.value;
  const [rows, setRows] = useState<
    Baris<T>[]
  >([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  const active = useRef(true);

  const refresh = useCallback(async (options?: { throwOnError?: boolean }) => {
    const id = ++generation.current;
    if (!enabled) {
      setRows([]);
      setError('');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    const read = (signal: AbortSignal) => {
      const baca = (filterArsip: boolean, offset?: number) => {
        // SupabaseClient.from uses this.rest; preserve its client receiver.
        let query = (supabase.from as unknown as (name: string) => BarisLonggar)(table).select('*');
        if (table === 'guest_profile_history') query = query.order('changed_at', { ascending: true });
        else if (table !== 'finance_settings') query = query.order('created_at', { ascending: true });
        if (scopeColumn && scopeValue) query = query.eq(scopeColumn, scopeValue);
        if (filterArsip) query = query.is('demo_archived_at', null);
        if (offset !== undefined) query = query.order(table === 'finance_closing_identifiers' ? 'session_id' : 'id', { ascending: true }).range(offset, offset + 499);
        return query.abortSignal(signal);
      };
      // Opt-in for dashboard expenses: avoid silently truncating the most
      // recent records at the Data API's default row limit. RLS stays in force.
      const pages = async () => {
        if (!readAllPages) return transaksiOperasional ? bacaTransaksiOperasional(baca) : baca(false);
        const all: Baris<T>[] = [];
        for (let offset = 0; ; offset += 500) {
          const page = await baca(false, offset);
          if (page.error) return { data: null, error: page.error };
          const batch = (page.data ?? []) as unknown as Baris<T>[];
          all.push(...batch);
          if (batch.length < 500) return { data: all, error: null };
        }
      };
      return pages().then(async result => {
        if (table !== 'finance_cash_sessions' || result.error || !result.data?.length) return result;
        // Overlay only a server-recorded, audited correction; original FINAL
        // snapshots are never updated. The pending migration may not exist yet.
        const rows = result.data as unknown as Database['public']['Tables']['finance_cash_sessions']['Row'][];
        const ids = rows.filter(row=>row.status==='FINAL').map(row=>row.id);
        const corrected = new Map<string, Database['public']['Tables']['finance_cash_sessions']['Row']['closing_snapshot']>();
        for (let i=0; i<ids.length; i+=100) {
          const response = await (supabase.from as unknown as (name:string)=>BarisLonggar)('finance_closing_corrections')
            .select('session_id,corrected_snapshot').in('session_id',ids.slice(i,i+100)).abortSignal(signal);
          if (response.error) {
            if (['42P01','PGRST205'].includes(response.error.code)) return result;
            return {data:null,error:response.error};
          }
          for (const record of response.data ?? []) corrected.set(record.session_id,record.corrected_snapshot);
        }
        return {data: rows.map(row=>corrected.has(row.id)?{...row,closing_snapshot:corrected.get(row.id)!}:row) as unknown as Baris<T>[],error:null};
      });
    };
    const { data, error: failure } = await boundedRead<Baris<T>[]>(read);
    if (!active.current || id !== generation.current) return;

    setRows(
      (data ?? []) as unknown as Baris<T>[],
    );
    setError(failure?.message ?? '');
    setLoading(false);
    if (failure && options?.throwOnError) throw new Error(failure.message);
  }, [table, enabled, scopeColumn, scopeValue, transaksiOperasional, readAllPages]);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; generation.current++; };
  }, [refresh]);

  useEffect(() => {
    if (!enabled) {
      setRows([]);
      setError('');
      setLoading(false);
      return;
    }

    void refresh();
  }, [enabled, refresh]);
  const channelId = useId();

  useEffect(() => {
    if (!enabled) return;

    const channel = supabase
      .channel(`table-${String(table)}-${channelId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: String(table),
        },
        () => {
          void refresh();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [table, refresh, channelId, enabled]);

  return { rows, error, loading, refresh };
}
