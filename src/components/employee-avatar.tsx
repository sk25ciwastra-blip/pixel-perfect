import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

const SIGNED_URL_SECONDS = 600;

/** One reusable avatar. Only reads photos already permitted by Supabase RLS/Storage policies. */
export function EmployeeAvatar({ employeeId, name, className = '' }: {
  employeeId?: string | null | undefined;
  name: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const photo = useQuery({
    queryKey: ['employee-avatar', employeeId],
    enabled: Boolean(employeeId),
    // Refresh before the signed URL expires.
    staleTime: (SIGNED_URL_SECONDS - 120) * 1000,
    refetchInterval: (SIGNED_URL_SECONDS - 120) * 1000,
    retry: 2,
    queryFn: async () => {
      if (!employeeId) return null;
      const { data, error } = await supabase.from('employee_profiles')
        .select('photo_path').eq('employee_id', employeeId).maybeSingle();
      if (error) throw error;
      if (!data?.photo_path) return null; // genuinely no photo
      const signed = await supabase.storage.from('employee-photos').createSignedUrl(data.photo_path, SIGNED_URL_SECONDS);
      if (signed.error || !signed.data?.signedUrl) throw signed.error ?? new Error('Signed URL kosong');
      return signed.data.signedUrl;
    },
  });
  useEffect(() => setFailed(false), [photo.data]);
  useEffect(() => {
    if (photo.error) console.warn('Foto karyawan gagal dimuat', photo.error);
  }, [photo.error]);
  const initial = name.trim().charAt(0).toUpperCase() || '•';
  return <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full ${className}`}
    title={photo.error ? 'Foto gagal dimuat' : undefined}>
    {photo.data && !failed
      ? <img src={photo.data} alt={`Foto ${name}`} className="h-full w-full object-cover"
          onError={() => { setFailed(true); void photo.refetch(); }} />
      : initial}
  </span>;
}
