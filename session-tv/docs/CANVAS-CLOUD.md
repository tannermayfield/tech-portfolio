# Hosted Canvas sync

The existing Supabase project runs one job named `sessiontv-canvas-daily`. It checks the two possible UTC times and dispatches only at 6:30 a.m. America/Denver. The owner can also trigger the hosted job with **Sync now** in Canvas settings. **Sync from companion** remains available for a paired companion and uses that companion’s own credential.

## Canvas access

Ask BYU Provo’s Canvas administrator whether a personal access token may be used for an unattended, private integration in hosted Supabase. If approved, use a token you obtain directly from BYU Canvas. Leave the companion’s stored token alone.

In the existing Supabase project, open **Edge Functions → Secrets**. Enter `SESSIONTV_CANVAS_ACCESS_TOKEN` in **Key**, paste the credential in **Value**, and select **Save**. The next invocation picks it up. No credentials belong in Git, SessionTV settings, or ChatGPT.

If BYU requires OAuth, ask the Canvas administrator to issue and enable a scoped API Developer Key for SessionTV. The key needs a registered HTTPS callback and these scopes:

- `url:GET|/api/v1/users/:user_id/profile` for the signed-in student's profile
- `url:GET|/api/v1/courses` for active student enrollments
- `url:GET|/api/v1/courses/:course_id/assignments` for assignments and deadlines
- `url:GET|/api/v1/courses/:course_id/students/submissions` for that student's own submissions, published grades and visible comments
- `url:GET|/api/v1/announcements` for announcements in the student's active courses
- `url:GET|/api/v1/courses/:course_id/modules` and `url:GET|/api/v1/courses/:course_id/modules/:module_id/items` for available course material links

After approval, SessionTV would need a backend OAuth callback, authorization-code exchange, and private refresh-token storage. The current function supports the approved personal token path.

## Summary and verification

The signed-in owner can use `/session-tv/academic-summary.html` or the `sessiontv_canvas_summary` Supabase RPC. Other accounts cannot read the summary. It includes assignment titles, course labels, links, Canvas status, priorities, and the last successful refresh time. The response excludes instructions, grades, feedback, announcement text and credentials.

A scheduled ChatGPT task needs its own supported private connection. Confirm that the scheduled environment can read the owner-only summary before changing the Morning briefing. Use missing work, work due today, and the next seven days in that order. Label stale data, and preserve the other briefing sections and its 7 a.m. schedule.
