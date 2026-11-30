import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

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
    staleTime: 3 * 60_000,
    queryFn: async () => {
      if (!employeeId) return null;
      const { data, error } = await supabase.from('employee_profiles')
        .select('photo_path').eq('employee_id', employeeId).maybeSingle();
      if (error || !data?.photo_path) return null;
      const signed = await supabase.storage.from('employee-photos').createSignedUrl(data.photo_path, 300);
      return signed.data?.signedUrl ?? null;
    },
  });
  useEffect(() => setFailed(false), [photo.data]);
  const initial = name.trim().charAt(0).toUpperCase() || '•';
  return <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full ${className}`}>
    {photo.data && !failed
      ? <img src={photo.data} alt={`Foto ${name}`} className="h-full w-full object-cover" onError={() => setFailed(true)} />
      : initial}
  </span>;
}
