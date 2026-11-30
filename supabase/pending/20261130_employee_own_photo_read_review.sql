-- PENDING REVIEW: employee self-service photo read access.
-- Do NOT execute in production until Owner approves this isolated RLS change,
-- backup is verified, and role tests prove isolation (employee A cannot read B).
--
-- Existing Owner policies are retained; add only least-privilege SELECT access
-- for a currently active employee's own profile / stored portrait.
BEGIN;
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
COMMIT;

-- Review-only rollback:
-- DROP POLICY "Karyawan lihat foto sendiri" ON storage.objects;
-- DROP POLICY "Karyawan lihat profil sendiri" ON public.employee_profiles;
-- No permissions are extended to anon and no broad bucket public access.
