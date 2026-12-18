# No-credit activation checkpoint — 18 Dec 2026

This handoff does not execute a LIVE migration, create a stay/payment, change authentication, or publish. The only LIVE write during preparation was the existing Housekeeping policy flag (verified ON at 15:20 WIB after 34/34 real inspections, no legacy checklist, no room CLEANING). All inspection rows preserved.

## Walk-in limited duration
Owner rules remain unchanged: no buffer/minimum positive duration, full package price including guests, guest approval before payment, earliest next Booking as checkout cutoff, no double occupancy. Existing form gates the path using limited_walkin_ready; legacy normal checkout, Booking and reservations remain strict.

The former review-only SQL is registered as native migration 0030 (0028 already belongs to POS58; 0029 belongs to PIN). Outer transaction owned by the native runner; explicit indexed journal entry; initial flag OFF. Review source retained. Do not run the raw REVIEW ONLY file in LIVE or manually rewrite the migration journal. Catalog hash preflight on 18 Dec 2026 matched all three reservation/calculator pins and the three finance runtime fixture hashes. No independent LIVE Supabase project is exposed via the Supabase connector (STAGING only); use Lovable's supported tracked migration path, not untracked DDL. Do not use paid Lovable agent credits without Owner permission.

Release order:
1. Verify preflight hashes and no existing b25_limited_walkin namespace; run tracked 0030 in supported transactional runner. Stop on any drift. Verify journal entry and flag false, grants and private tables.
2. Verify deployed current web form and receipt actual ends_at, Owner/receptionist/training access, split tender, commission, quote expiry, conflicting Booking/room change/Extend, retry and audit using isolated data. DO NOT create financial test stays in production.
3. Enable only after coordinated UAT. Flag update is separate and demonstrably reversible; disabling must preserve existing consumed quote audit and conflict protection. For rollback disable flag, never delete consumed audit.

## Owner PIN
Native 0029 and current UI are already present. Verified anonymous RPC execution denied and private pins table not readable by anon/authenticated. No Owner PIN has been configured. Owner must create own six-digit PIN in Pengaturan → Keamanan; never send PIN to chat or store in repository. No finance or checkout operation performed as a test in LIVE. Previous owner-pin fixture exercises role denial, invalid PIN lockout, settlement, and single audited waiver.

## Email application
Existing templates, signed webhook handler and default OFF gates preserved. Sender delegation alone is not activation. Actual managed authentication hook binding, sender verification, secret presence and isolated delivery tests must be confirmed in provider settings; don't replace current Auth transport or enable B25_AUTH_EMAIL_ENABLED / B25_WELCOME_EMAIL_ENABLED speculatively. Don't send test email to real guests. Standard mailbox hello@ is separate. No credentials stored or requested; no Lovable credits spent.
