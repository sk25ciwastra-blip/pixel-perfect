# Private repository readiness — 14 December 2026
Supersedes first-party asset plan: anonymous requests to app.baturaden25.com returned HTTP 401, even though Cloudflare and Google DNS checks passed. Do not loosen application access.
## Dedicated public brand repository
Owner created sk25ciwastra-blip/baturaden25-public-assets and granted selected repository access. Two existing PNGs copied byte-for-byte (Git blob identity verified); only README and the two brand files. Asset commit a499e6faba2fc19b5c3300361fa4295f7b124558.
- Auto Reply DAILY & WEEKLY: https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/a499e6faba2fc19b5c3300361fa4295f7b124558/email/b25-daily-weekly.png
- Signature Management and app emails: https://raw.githubusercontent.com/sk25ciwastra-blip/baturaden25-public-assets/a499e6faba2fc19b5c3300361fa4295f7b124558/email/b25-management-clean.png
Pin the immutable asset commit, not main. Keep branding repository public. Application templates use the pinned URL; original bundled images remain as verification baselines. Preserve logo dimensions and HTML.
## Release gate
1. Require anonymous HTTPS 200, image/png and exact SHA256 for both images, then green app tests and merge/sync. No LIVE deploy implied.
2. Replace only image src in Hostinger Auto Reply and Signature, preserving existing HTML and dimensions; test newly delivered messages in light/dark clients. External settings not changed by GitHub.
3. Historical messages referencing the old raw application repository may lose images after privatization; caching is not guaranteed. Owner must accept this tradeoff.
4. Owner explicitly approves application repository visibility change only after external email tests, GitHub Actions quota/branch protection and integration review. Do not rename, transfer, disconnect or modify authentication. Keep public branding repo public.
5. Recheck Lovable sync, app login, email delivery and public image URLs after visibility change.
No DNS edits, email sends, LIVE database changes, publication or paid activation. Seven official Lovable activation items unchanged.
