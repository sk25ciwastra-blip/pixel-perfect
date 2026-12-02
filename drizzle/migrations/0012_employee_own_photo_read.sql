CREATE POLICY "Karyawan lihat profil sendiri"
ON public.employee_profiles
FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.employees e
  WHERE e.id = employee_profiles.employee_id
    AND e.user_id = auth.uid()
    AND e.active = true
));

CREATE POLICY "Karyawan lihat foto sendiri"
ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'employee-photos' AND EXISTS (
    SELECT 1
    FROM public.employee_profiles p
    JOIN public.employees e ON e.id = p.employee_id
    WHERE p.photo_path = storage.objects.name
      AND e.user_id = auth.uid()
      AND e.active = true
  )
);