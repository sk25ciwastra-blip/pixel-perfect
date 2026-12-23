# Native Auth Email — activation handoff (24 Dec 2026 WIB)

Scope: code preparation only, not a production activation or publish approval. Baseline main 121a9993a30e5455dffdef96aa240a8f12c80c09. Separate staging project has successfully delivered signup and password-recovery emails from the verified sender; other four actions have template-level tests only. Native setup remains project-specific.

## GitHub preparation
- Six native-compatible templates copied from staging (production site name and staff-access wording adapted); shared pinned public logo and Indonesian copy.
- Existing signed SDK handler updated to native field mapping, including senderDomain, original provider link/code, old/new email fields. Existing reply-to and default-OFF gate remain. Existing app notification registry, login, recovery UI, finance and booking are untouched.
- Auth preview endpoint follows the native staging interface with API-key authorization and fixed synthetic sample values, no sending; no real email addresses/tokens stored.
- CI adds six render checks and guard contracts; CI success is required before merge. No new dependency or migration. This document is not evidence of successful deployment.

## One activation request to Lovable (only after Owner authorizes credit)
Use the supported More → Emails → Customize auth emails flow for this LIVE project, with existing verified sender notify.baturaden25.com. Reuse the prepared native templates, preview and signed webhook. Do not regenerate branding, routes or unrelated app code. Retain existing project user/auth settings, login, password recovery redirect, employee roles, transactional sender and operational data. Keep B25_WELCOME_EMAIL_ENABLED unchanged. Confirm native provider registration and the secure server configuration (never share secret values). B25_AUTH_EMAIL_ENABLED must remain OFF until the managed binding is ready for coordinated publication; if native flow cannot safely respect the gate, stop and report the exact required change rather than blindly publishing. No unsupported manual hook workaround. No publish before separate Owner approval.

## Release and rollback
1. Review PR and successful CI; inspect merged source sync, then verify baseline sender/settings. Confirm provider binding is native and signed, that no staging project identifier or URLs appear in live delivery, and that the existing redirect /reset-password?flow=recovery remains unchanged.
2. Coordinate explicit Owner permission before activating the gate/publishing. Confirm settings and go/no-go; if backend cannot assure safe sequencing, stop.
3. Use only a designated isolated test account with Owner permission. Verify default login, signup/verification if appropriate, recovery link and password update/login, sender + SPF/DKIM/DMARC, HTML language and logo. Other native types need real delivery tests where supported; do not send mail to guests or modify existing staff credentials. Record status separately.
4. On delivery failure or login regression, use Lovable's supported rollback to default Auth delivery. Support indicated Disable emails also stops project transactional mail; therefore do not toggle it blindly, coordinate rollback with Owner and verify both Auth and transactional mail. Do not disable the local gate while the provider is still bound to it (would return 503). Preserve user accounts and business data.
5. The separate app welcome/security notifications are outside this activation. Their gates and unsupported event integrations remain unchanged until explicitly verified.

No Lovable credit used for this GitHub preparation. Actual native registration and LIVE UAT still pending.

## Verified checkpoint after merge — 24 Dec 2026 WIB
- PR #490 merged: 83f7a8ff161fdebd002c4739334313a2fa249606; 22/22 PR workflow runs SUCCESS including Email Preparation Gate run 51415448387, native render/validation and TypeScript. GitHub test coverage is not real LIVE delivery.
- Lovable project metadata confirmed synced to that application commit and ready. No agent message, credit expenditure, production publish, auth config/flag change or live account/data mutation was performed in this preparation.
- Next: Owner's explicit permission for credit-spending native activation only, then separate publish/UAT decision. Existing previously published application remains in service; production delivery not verified in this preparation.

## Native activation attempt — 24 Dec 2026 WIB
- Lovable agent used 0.7 credits; it stopped without invoking a native scaffold or modifying configuration, because it could not verify safe binding/publish sequencing. Reported “No authentication emails yet”.
- Direct editor observation afterward contradicts the agent report for template discovery: More > Emails > Auth emails visibly lists all six native template tabs, including the production Indonesian signup preview, and sender noreply@notify.baturaden25.com. No Customize button was visible. Do not regenerate templates based solely on the agent report.
- Official panel Send test to a designated test address succeeded at 02:17 WIB. Gmail received [Test] Confirm your email, containing the Baturaden 25 Management copy and pinned logo; SPF, DKIM, DMARC PASS. Sender display name still defaults to the Lovable project name for the sample. This is a preview test without a real token; not evidence of the production managed Auth hook binding or actual signup/recovery delivery.
- Visible remaining workspace balance after the attempt: 2.01 credits; panel test did not visibly reduce it. No production publish, gate changes, actual auth request, user mutation, or transaction mutation performed. Next: confirm supported native binding and safe gate/publish sequencing with explicit Owner approval, then isolated real Auth UAT. Do not spend remaining credits on regenerating templates.
