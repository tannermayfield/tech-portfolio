# Session TV on GitHub Pages

The portfolio remains a Next.js static export at `/`. The existing Session TV frontend is vendored in `session-tv/public` and copied by `scripts/package-session-tv.mjs` into `out/session-tv/` after every `npm run build`. Its Node server and local AI companion are not hosted by Pages. No second domain is needed.

The deployment workflow `.github/workflows/deploy.yml` runs type checking and the combined build, uploads `out`, and deploys that single artifact to GitHub Pages. `public/CNAME` still supplies `tannermayfield.dev`; `.nojekyll` preserves Next's `_next` asset directory. Keep the repository's Pages source set to GitHub Actions.

Configure these **repository variables** under Settings → Secrets and variables → Actions → Variables before enabling the private cloud workspace:

- `SESSION_TV_SUPABASE_URL`: the Supabase project's public HTTPS URL.
- `SESSION_TV_SUPABASE_PUBLISHABLE_KEY`: its public publishable key (a legacy `anon` key is also accepted).

These values are public by design. The build writes them to `out/session-tv/js/config.js` as `window.SessionTVConfig`. Never use a service-role key or database password. The build rejects keys other than publishable/anon credentials. RLS and migrations must be applied in the Supabase project before using private data. The supplied public project configuration in session-tv/public/js/config.js is the default when variables are unset. Repository variables override it. Private sign-in requires the database migration and Auth email template.

Run `node scripts/sync-session-tv.mjs` from the portfolio folder to sync the standalone source before building. The script also accepts a source-folder argument. Never copy `.env`, `node_modules`, private backups, browser profiles, or credentials. Only `session-tv/public` is published.

Run `npm run typecheck`, `npm run test:e2e`, and `npm run build` before deploying. Inspect `out/session-tv/index.html`, its relative assets, and the generated public config. The authentic project preview lives at `public/images/session-tv.png`. Session TV owns its interface navigation below its base URL; do not add Next dynamic routes or server handlers for it.

## The room's basketball leaderboards

The 3D room (`room/`) keeps its basketball leaderboards (Timed, Moving, Around the world) in the same Supabase project, through `session-tv/supabase/migrations/20261212000001_hoop_leaderboard.sql`. The scores live in `private.hoop_scores`, closed to the public API; visitors read and write only through `public.hoop_leaderboard` and `public.submit_hoop_score`, which check the game, three clean initials, a playable score, and allow five scores a minute per address (the one Supabase's own proxies saw) twenty per network (IPv4 /24, IPv6 /64) and forty per IPv6 /48, all stored only as hashes. No limit is shared by everyone, so one caller can't lock others out; instead the table keeps only each board's top 50 and the last minute's scores. Apply it with `supabase db push` from `session-tv/`. Until it is applied, the room shows each visitor the scores kept on their own device. The room's build reads the same `SESSION_TV_SUPABASE_URL` and `SESSION_TV_SUPABASE_PUBLISHABLE_KEY` variables, falling back to the public project in `room/src/config.js`. `session-tv/supabase/tests/hoop_leaderboard.sql` checks the functions (it passed on PGlite, as in `docs/CLOUD.md`).
