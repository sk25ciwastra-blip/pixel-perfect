import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

/** Read-only employee login EMAIL for Owner. Never return Auth passwords/hash/tokens. */
export const getEmployeeAccountEmail = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { employeeId: string }) => {
    if (!/^[a-f0-9-]{36}$/i.test(input.employeeId)) throw new Error('ID karyawan tidak valid.');
    return input;
  })
  .handler(async ({ data, context }) => {
    const { data: isOwner, error: roleError } = await context.supabase.rpc('has_role', {
      _user_id: context.userId, _role: 'owner',
    });
    if (roleError || !isOwner) throw new Error('Akses ditolak.');

    const { data: employee, error: lookupError } = await context.supabase
      .from('employees').select('user_id').eq('id', data.employeeId).single();
    if (lookupError || !employee) throw new Error('Karyawan tidak ditemukan.');

    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: account, error: accountError } = await supabaseAdmin.auth.admin.getUserById(employee.user_id);
    if (accountError || !account.user) throw new Error('Email akun tidak tersedia.');

    // Explicit return allowlist: NEVER include account.user in the response.
    return { email: account.user.email ?? null };
  });
