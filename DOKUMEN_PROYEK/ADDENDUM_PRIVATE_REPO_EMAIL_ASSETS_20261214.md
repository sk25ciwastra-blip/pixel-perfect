# Private repository readiness — 14 December 2026
Source-only change, no publication, no DNS changes, no secret access, no email sent. The repository remains public until Owner approves the visibility change.
## First-party logo paths
- Auto Reply DAILY & WEEKLY: https://app.baturaden25.com/assets/email/b25-daily-weekly.png
- Signature Management and app emails: https://app.baturaden25.com/assets/email/b25-management-clean.png
These PNG assets already exist in public/assets/email. App template source now references the first-party URL instead of a raw GitHub URL; layout and dimensions are unchanged. Hostinger's stored HTML is external configuration and is not modified by GitHub.
## Release gate (must not skip)
1. Merge only after CI. Verify Lovable source sync; if assets are not already deployed, Owner can publish an audited snapshot after reviewing all included changes and default-off email guards. Source sync is not deployment.
2. Verify both assets without cookies/login from an independent network. Run node scripts/b25-check-public-email-assets.mjs from a trusted checkout: requires exact PNG bytes and anonymous HTTP 200. Browser screenshot alone does not prove MIME/hash. If blocked or access protection is enabled, stop; use a separate public static-asset host restricted to branding files, not a public database bucket or bypass of app login.
3. In Hostinger Auto Reply and Signature Management source HTML, replace ONLY the existing logo src with the matching first-party path if the old src points to GitHub. Preserve all other content, image dimensions and HTML. Verify fresh mail from both modes (light/dark, Gmail and external client). Do not claim historical emails using raw URLs will continue to show images after visibility changes; Gmail caches are not guaranteed. Leave repository public until Owner accepts this limitation.
4. Before visibility change, audit secrets/history and Actions usage/branch protection implications. Private is not credential rotation; old copies may persist. Preserve Lovable GitHub integration and repository path. Owner changes visibility in GitHub Settings only after the above tests and explicit approval. Do not rename, transfer, delete, or disconnect.
5. Recheck GitHub/Lovable sync, app login, public image access, Hostinger send/receive and fresh logo rendering after transition.
## Status
Code-level prep only. Public image access, Hostinger HTML replacement, external mail UAT and visibility change not verified. No new official Lovable-only activation item: these are active code checks or Owner settings. Existing seven remain unchanged.
