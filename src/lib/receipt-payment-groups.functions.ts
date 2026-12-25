import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { SupabaseClient } from '@supabase/supabase-js';

export const listReceiptPaymentGroups = createServerFn({method:'POST'})
  .middleware([requireSupabaseAuth])
  .validator(z.object({paymentIds:z.array(z.string().uuid()).min(1).max(100)}).strict())
  .handler(async ({data,context})=>{
    const {resolvePaymentReceiptGroups}=await import('./receipt-payment-groups.server');
    const {groups}=await resolvePaymentReceiptGroups(context.supabase as unknown as SupabaseClient,data.paymentIds.map(id=>id.toLowerCase()));
    return groups;
  });
