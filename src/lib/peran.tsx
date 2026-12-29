import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { deferredRefresh } from './read-lifecycle';
import { supabase } from '@/integrations/supabase/client';
import { getTrainingContext, NO_TRAINING_CONTEXT, type TrainingContext } from '@/lib/training';

export type Peran = 'owner' | 'karyawan';
export type PosisiKaryawan =
  | 'receptionist'
  | 'housekeeping'
  | 'supervisor'
  | 'inspector'
  | 'investor';

export type PosisiAkses = 'owner' | PosisiKaryawan | null;

const labelPosisi: Record<Exclude<PosisiAkses, null>, string> = {
  owner: 'Owner',
  receptionist: 'Resepsionis',
  housekeeping: 'Petugas Kebersihan',
  supervisor: 'Supervisor',
  inspector: 'Inspector',
  investor: 'Investor',
};

type Access = {
  peran: Peran;
  nama: string;
  posisi: string;
  posisiKode: PosisiAkses;
  siap: boolean;
  masuk: boolean;
  training: TrainingContext;
  keluar: () => Promise<void>;
};

const PeranContext = createContext<Access>({
  peran: 'karyawan',
  nama: '',
  posisi: '',
  posisiKode: null,
  siap: false,
  masuk: false,
  training: NO_TRAINING_CONTEXT,
  keluar: async () => {},
});

export function PeranProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<Access, 'keluar'>>({
    peran: 'karyawan',
    nama: '',
    posisi: '',
    posisiKode: null,
    siap: false,
    masuk: false,
    training: NO_TRAINING_CONTEXT,
  });

  useEffect(() => {
    async function refresh(current: () => boolean) {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!current()) return;

      if (!user) {
        setState({
          peran: 'karyawan',
          nama: '',
          posisi: '',
          posisiKode: null,
          siap: true,
          masuk: false,
          training: NO_TRAINING_CONTEXT,
        });
        return;
      }

      const { data: role, error: roleError } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!current()) return;

      if (roleError) throw roleError;
      if (role?.role === 'owner') {
        setState({
          peran: 'owner',
          nama: 'Pemilik',
          posisi: 'Owner',
          posisiKode: 'owner',
          siap: true,
          masuk: true,
          training: NO_TRAINING_CONTEXT,
        });
        return;
      }

      const { data: employee, error: employeeError } = await supabase
        .from('employees')
        .select('name, position, active, deleted_at')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!current()) return;

      if (employeeError) throw employeeError;
      const posisiKode = (employee?.position ?? null) as PosisiKaryawan | null;
      const training = role?.role === 'employee' && employee?.active
        ? await getTrainingContext().catch(() => NO_TRAINING_CONTEXT)
        : NO_TRAINING_CONTEXT;

      if (!current()) return;

      setState({
        peran: 'karyawan',
        nama: employee?.name ?? '',
        posisi: posisiKode ? labelPosisi[posisiKode] : '',
        posisiKode,
        siap: true,
        masuk: role?.role === 'employee' && !!employee?.active && !employee?.deleted_at,
        training,
      });
    }

    const refreshQueue = deferredRefresh(refresh, () => {
      setState({ peran: 'karyawan', nama: '', posisi: '', posisiKode: null,
        siap: true, masuk: false, training: NO_TRAINING_CONTEXT });
    });
    refreshQueue.schedule();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED') {
        refreshQueue.schedule();
      }
    });

    // Revalidate an already-open staff session after Owner changes access.
    const recheck=()=>{if(document.visibilityState==='visible')refreshQueue.schedule();};
    const timer=window.setInterval(recheck,15000);
    window.addEventListener('focus',recheck);
    document.addEventListener('visibilitychange',recheck);
    return () => {
      window.clearInterval(timer);window.removeEventListener('focus',recheck);document.removeEventListener('visibilitychange',recheck);
      refreshQueue.dispose();
      subscription.unsubscribe();
    };
  }, []);

  const keluar = async () => {
    await supabase.auth.signOut();
    setState({
      peran: 'karyawan',
      nama: '',
      posisi: '',
      posisiKode: null,
      siap: true,
      masuk: false,
      training: NO_TRAINING_CONTEXT,
    });
  };

  return (
    <PeranContext.Provider value={{ ...state, keluar }}>
      {children}
    </PeranContext.Provider>
  );
}

export function usePeran() {
  return useContext(PeranContext);
}
