# CodeSense

CodeSense is a browser-based C++ logic analysis mentor for students and professionals. This CS Expo source submission contains a React frontend, an Express analysis API, and automated tests with SQL fixtures. It requires internet access and a provisioned Supabase project for the full application; it is not a self-contained offline DVD application.

## Main features

Separate Word manuals are available in [Codebase User Manual](manuals/CodeSense_Codebase_User_Manual.docx) and [Website User Manual](manuals/CodeSense_Website_User_Manual.docx).

- C++ lexical and syntax analysis, type checks, control-flow graphs, symbolic execution, complexity scores, and explanations.
- A sandbox with Monaco code editing, token/AST/flow visualization, and XP rewards.
- Campaign lessons, hints, quizzes, matching, ordering, code-fill, and balloon-pop games.
- Player accounts, profiles, progress, leaderboards, and notifications.
- Student and Professional guidance in signup, the welcome page and tour. Signup opens the Home Dashboard; users choose Campaign or Sandbox from the existing mode cards. The profile preference can be changed in settings.
- Shared signup, recovery and password-change requirements: at least eight characters, spaces/passphrases allowed, common-password rejection and free breached-password checks.
- Administrator-assisted password recovery without SMTP, alongside administrator-access applications on a shared Admin Notifications board.
- Optional professor-managed sections with independent student progress, XP, records, section leaderboards, enrollment codes, and read-only term archives. See the section setup and lifecycle instructions below.
- Administrator tools for users, Professional admin-access requests, quests (including PDF text import), announcements, settings, audits, consent-based live learner help, and Analyzer Studio for testing and publishing compatible grammar revisions.

## Technologies

- Frontend: React 19, TypeScript 5.9, Vite 7, React Router 7, Monaco Editor, React Flow (@xyflow/react), CSS/PostCSS/Autoprefixer, and PDF.js.
- Backend: Node.js, Express 5, TypeScript, Peggy 3 (C++ grammar), and Standard Webhooks (registration signature verification).
- Services: Supabase Auth, PostgreSQL, Storage, and Realtime; Google reCAPTCHA v3; the free Pwned Passwords range API; optional Sentry error reporting and source-map uploads.
- Checks: ESLint, TypeScript, Node's test runner, jsdom/Vite component tests, and PGlite PostgreSQL integration tests.

Exact dependency versions are recorded in the three package-lock.json files. There is no C++ compiler dependency: the backend analyzes the supported grammar rather than compiling arbitrary C++ programs. Unsupported C++ syntax may be rejected.

## Project structure and entry points

```text
.github/workflows/check.yml   CI installation, secret scan, lint, build, backend/security tests
package.json                 root verification/build scripts and PGlite test dependency
backend/
  .env.example               backend configuration template
  database/                  additive administrator-request and classroom migrations
  grammar/cpp.pegjs           C++ parser grammar (source of parser.js)
  src/server.ts              Express API entry point and serverless app export
  src/instrument.ts          optional Sentry initialization
  src/analysis/              lexer, generated parser, CFG, scoring, translation, checks
  src/gamification/          XP and rewards
  src/routes/                analysis, player login, and registration hook endpoints
  src/types/                 analysis data types
  tests/                     backend API integration tests (use built dist/)
frontend/
  .env.example               frontend and optional source-map upload configuration
  index.html                 HTML entry point
  netlify.toml               frontend build and SPA redirects
  vite.config.ts             React plugin, @ alias, API proxy, chunks, optional Sentry upload
  public/CodeSense.png        application logo/favicon
  src/main.tsx               React entry point
  src/App.tsx                lazy routes and route guards
  src/pages/{public,app,admin}/
  src/components/            shared UI, editor, visualizers, dashboards, live help
  src/services/              API, Supabase, data isolation, code generation, support
  src/admin/                 quest authoring, PDF extraction, and audit helpers
  src/campaign/              quest, hint, and XP helpers
  src/games/                 interactive quest games
  src/types/                 frontend data types
  tests/                     component and notification integration tests
scripts/scan-secrets.mjs      source secret-pattern scan (does not scan real local env files)
scripts/configure-password-policy.mjs  configure supported Supabase Free Auth password settings
tests/                       profile/admin access, classrooms, grammar and login limit tests
  fixtures/sql/              SQL required by the database integration tests
```

The frontend alias @ resolves to frontend/src. The generated backend/src/analysis/parser.js is intentionally included: analysis imports it and every backend build regenerates it from the grammar.

## Prerequisites and installation

Use Node.js 24 LTS (verified here with 24.13.0) and npm. Installed Vite/jsdom versions also accept Node 20.19+ or 22.12+ within their supported major versions. Git is only needed to clone the repository, not to run the extracted ZIP. There are three separate npm projects, not an npm workspace.

From the extracted project root:

```sh
npm ci
npm --prefix backend ci
npm --prefix frontend ci
```

Install root dependencies as well: the database integration tests need PGlite. Keep all three lockfiles. Dependency installation and remotely loaded browser resources require internet access.

## Environment setup

In PowerShell, copy the templates once, then edit the new files with your own project settings:

```powershell
Copy-Item backend/.env.example backend/.env.local
Copy-Item frontend/.env.example frontend/.env.local
```

On macOS/Linux use cp in place of Copy-Item. Do not overwrite existing local environment files. Placeholder values document the required configuration and do not provide a working account or service.

### Frontend variables

| Variable | Purpose |
| --- | --- |
| VITE_SUPABASE_URL | Required Supabase project URL; the client initializes even for guest pages. |
| VITE_SUPABASE_ANON_KEY | Required public anon/publishable client key; never a secret or service-role key. |
| VITE_API_BASE_URL | Backend origin without /api. The template uses http://localhost:3000. Required in production builds for analysis and player login; development can also use an empty value with Vite's /api proxy. |
| VITE_RECAPTCHA_SITE_KEY | Public Google reCAPTCHA v3 site key required for registration. |
| VITE_SUPPORT_ENABLED | Keep false unless support tables, RPCs, and private Realtime policies are provisioned. |
| VITE_CLASSROOMS_ENABLED | Set true only after the classroom SQL scripts below are installed. Enables section workspaces; personal practice keeps its global leaderboard. |
| VITE_SENTRY_DSN | Optional React Sentry DSN; leave empty to disable locally. |
| SENTRY_ORG, SENTRY_PROJECT, SENTRY_AUTH_TOKEN | Optional build-only source-map upload settings; provide all three together or leave all empty. The token must never use a VITE_ prefix. |

Vite embeds VITE_ values into browser assets at build time. Restart the dev server or rebuild after changing them. The code also recognizes VITE_API_URL as a legacy alias; use VITE_API_BASE_URL for new setup.

### Backend variables

| Variable | Purpose |
| --- | --- |
| PORT | Local listening port, default 3000. |
| CORS_ORIGINS | Additional comma-separated exact browser origins. Local ports 5173/4173 and existing deployment origins are already allowed in server.ts. Use exact trusted deployment origins, never wildcard hosting suffixes. |
| SUPABASE_URL, SUPABASE_SECRET_KEY | Required for player-name login; use a backend-only sb_secret_ API key and enable Supabase Auth IP Address Forwarding. |
| ANALYZER_STUDIO_ENABLED | Keep false until backend/grammar/analyzer_studio.sql is applied to the existing Supabase project. Set true to publish and restore grammar revisions from Admin → Analyzer Studio. Grammar edits preserve the installed analysis engine's scope; new semantic capabilities still require development. |
| AUTH_HOOK_SECRET | Supabase Before User Created HTTP hook signing secret, including its v1,whsec_ prefix. Required for registration verification. |
| PASSWORD_RECOVERY_REDIRECT_URL | Trusted frontend `/reset-password` URL for admin-generated reset links. HTTPS is required outside localhost. |
| RECAPTCHA_SECRET_KEY | Backend-only Google reCAPTCHA v3 secret required for registration. |
| RECAPTCHA_ALLOWED_HOSTNAMES | Required comma-separated frontend hostnames for registration, without schemes, ports, or paths. |
| RECAPTCHA_MIN_SCORE | Required registration threshold between 0 and 1; template uses 0.5. |
| LOG_ANALYSIS_REQUESTS | Defaults to false; true logs submitted source length, not source text. |
| RATE_LIMIT_WINDOW_MS | Positive integer rate-limit window; default 60000 milliseconds. |
| RATE_LIMIT_MAX_REQUESTS | Positive integer API limit per window; default 60. |
| RATE_LIMIT_MAX_ANALYZE_REQUESTS | Positive integer analysis limit per window; default 20. |
| ANALYSIS_MAX_CONCURRENT, ANALYSIS_MAX_QUEUED | Per-process analysis worker and waiting-request limits; defaults 2 and 48. CPU-heavy analysis runs outside the HTTP event loop. Excess work returns HTTP 503 with Retry-After. |
| ANALYSIS_TIMEOUT_MS, ANALYSIS_QUEUE_TIMEOUT_MS | Positive integer execution and queue deadlines; defaults 10000 and 15000 milliseconds. Analysis submissions are limited to 32000 UTF-8 bytes. Authenticated analysis uses a verified account quota; guest requests share an IP quota. |
| SENTRY_DSN | Optional Express Sentry DSN; leave empty to disable locally. |
| SENTRY_ENVIRONMENT, SENTRY_RELEASE | Optional Sentry environment and release metadata. |

Backend dev/start scripts load backend/.env.local when present. Hosting environments can supply variables directly. The analysis API can run without Supabase credentials; player login and registration cannot.

## Database and external services

**Database bootstrap is incomplete in this repository.** It assumes an existing Supabase application schema, policies, functions, triggers, and content. No full baseline schema or sanitized lesson/quest seed is supplied, so the SQL test fixtures alone cannot initialize the full application. Obtain a reviewed schema-only baseline and non-personal demonstration content from the project maintainers before attempting a new full installation. Do not use test fixture tables as the application schema.

Source references include users, player_profiles, quests, mission_progress, reports, activity_log, announcements, system_settings, level_info, admin_audit_log, notification_receipts, admin_access_requests, classroom tables, and support_sessions, plus related RPCs and policies. Profile media uses the Avatars Storage bucket. Accounts require Supabase Auth; frontend route guards must be backed by database RLS and Storage policies.

The tests/fixtures/sql directory contains the notification receipts and private-profile SQL needed by the retained PostgreSQL integration tests. These fixtures are executed only against the synthetic test databases; no supabase/ deployment folder is included. They do not supply the full application schema or provision a Supabase project.

Registration requires Google reCAPTCHA v3 keys registered for the frontend hosts and a Supabase **Before User Created** HTTP hook pointing to https://YOUR_BACKEND/api/auth/before-user-created. Supabase must reach this backend endpoint over HTTPS; localhost alone is not reachable from the hosted hook. Configure Supabase Auth site/redirect URLs for your local or deployed frontend. Account email verification and delivery depend on your Supabase Auth configuration, which is not included here.

Forgot-secret-code recovery uses an administrator-assisted request instead of SMTP. Apply [password_recovery_requests.sql](backend/database/password_recovery_requests.sql) after the existing private-profile security setup and admin_access_requests.sql. Set backend `PASSWORD_RECOVERY_REDIRECT_URL` to the trusted frontend `/reset-password` URL (for production: `https://pr-codesense.netlify.app/reset-password`). Backend `SUPABASE_URL` and `SUPABASE_SECRET_KEY` must be configured. Public submissions require player name and registered email, return the same acknowledgment for missing accounts, and are deduplicated and rate-limited in PostgreSQL. Email remains required account data; signup confirmation is independently controlled by Supabase's Confirm Email setting.

**Admin Notifications** combines password-recovery and administrator-access queues. Its pending indicator refreshes every minute and on window focus. For recovery, an active administrator verifies the owner using existing school records or a trusted contact channel, records a 20–500 character note and generates a reset link, or rejects the request. The backend uses Supabase Admin `generateLink` without sending email; the link's token is in a URL fragment, is shown only in the review dialog and is never stored in the request table. Administrators must share it privately with the verified owner and must not open it themselves. Supabase consumes the recovery token; expiration follows Auth's Email OTP expiry setting (configure a short interval such as 900 seconds). Only the original reviewer can regenerate an approved request using the recorded verification note. The user sets their own password under the shared password policy, then the app requests global sign-out before a fresh login. Local integration tests cover the HTTP/SQL/UI workflow with isolated Auth fixtures; deployed Supabase token behavior still requires acceptance testing.

Signup, password recovery and profile password changes share the password policy in [passwordPolicy.ts](frontend/src/services/passwordPolicy.ts). Passwords require at least eight Unicode characters and at most 72 UTF-8 bytes; spaces and passphrases are preserved. Signup and recovery show length, common-password and confirmation requirements while typing, with show/hide controls. Breach checks use the free Pwned Passwords range API at submission time and block submission if verification fails. Only the first five characters of a SHA-1 hash are sent; passwords and full hashes are not sent to this service. Supabase Free does not provide native leaked-password protection, so these application checks cannot prevent direct Auth API requests. To apply the supported Auth settings, set `SUPABASE_PROJECT_REF` and `SUPABASE_ACCESS_TOKEN` in your terminal session, then run `npm run auth:configure-passwords`. This sets the eight-character minimum and removes required character classes without enabling paid features. The access token is an administrative personal access token, separate from browser and backend API keys; never put it in frontend environment files.

Google Fonts, jsDelivr admin styling/icons, Google reCAPTCHA, and the Monaco loader's CDN resources require network access. Sentry is optional. Live support also requires database objects not fully defined by the SQL test fixtures.

Apply [admin_access_requests.sql](backend/database/admin_access_requests.sql) before deploying Professional administrator-access requests. It requires the existing private-profile security setup, including `codesense_private.is_admin()`. The migration stores request and review history, restricts request visibility, and grants administrator access atomically with an authorized approval. Professionals open **Request admin access** in the dashboard profile menu and submit a reason (20–1,000 characters). Existing administrators review requests under **Admin Notifications** and approve or reject with a note (5–500 characters); applicants cannot review their own requests. Applicants can refresh their status, view the review note and apply again after rejection. After approval, **Open admin panel** reloads the account session to recognize the new permission. This permission is separate from professor access.

Apply [profile_update_security.sql](backend/database/profile_update_security.sql) after the existing private-profile setup. Its update trigger reserves profile ownership, registered email, administrator/ban flags and account activation for active administrators or trusted server operations; ordinary profile edits and learning counters remain available. It preserves existing audit triggers. Apply [learning_data_access_security.sql](backend/database/learning_data_access_security.sql) to remove anonymous access and unnecessary TRUNCATE/TRIGGER/REFERENCES grants on personal learning records and limit those records to their owner and active administrators alongside existing policies. Apply [content_access_security.sql](backend/database/content_access_security.sql) to restrict internal settings to administrators, preserve public maintenance/Campaign XP settings, remove excess content/view privileges and require active administrators for content writes alongside existing policies. Professors can still retrieve recording budgets through the classroom manager RPC. Reapply [classroom_teaching.sql](backend/database/classroom_teaching.sql) to remove live viewer registrations when enrollment is removed or an account is banned, allowing the professor’s next viewer poll to close the media connection. Run [data_access_audit.sql](backend/database/data_access_audit.sql) to inspect deployed public-table policies, grants, view access and security-definer function permissions without reading user records.

### Sections and student records

On an existing application database, apply [classrooms.sql](backend/database/classrooms.sql) once, then [classroom_section_actions.sql](backend/database/classroom_section_actions.sql), [classroom_student_controls.sql](backend/database/classroom_student_controls.sql), [classroom_join_codes.sql](backend/database/classroom_join_codes.sql), [classroom_identity.sql](backend/database/classroom_identity.sql), [classroom_learning_insights.sql](backend/database/classroom_learning_insights.sql) and [classroom_teaching.sql](backend/database/classroom_teaching.sql). Apply these additions before deploying the frontend and backend. The identity migration shares the section owner's player name and email with authorized section viewers. Teaching requires Supabase Storage and Realtime, and creates a private recording bucket and directional signaling policies. These scripts extend the existing application schema rather than bootstrap an empty project. Set `VITE_CLASSROOMS_ENABLED=true` in the frontend environment and restart development or rebuild the preview/deployment.

Apply [classroom_professor_mode.sql](backend/database/classroom_professor_mode.sql) after the teaching migration to enable the Professional account toggle. Professionals use **Switch to Professor mode** in the dashboard profile menu or **Sections & records**, and press it again to return to Professional mode and personal practice. Switching off retains owned sections and student records, and requires stopping any live lesson first. A system administrator can also grant or revoke professor access using an existing account's player name. Professors manage their own sections without receiving global administrator access; system administrators can manage all sections. Students see joining and their own section access, without professor management controls.

The recording library's space warning requires [classroom_teaching_storage.sql](backend/database/classroom_teaching_storage.sql), applied after the teaching migration. Reapply it to existing installations to restrict storage totals to classroom managers and administrators; students do not request or receive these totals. It subtracts stored files across every bucket in this project from `system_settings.classroom_teaching_storage_budget_bytes`, initially 1,000,000,000 bytes. The display refreshes every five seconds and includes this classroom's recording usage. This is an estimated project budget, not the provider's organization-wide billing quota or a recording upload limit; pending uploads and other projects are excluded. Adjust the setting if the project has a different allocation. Missing file-size metadata produces an error rather than an invented free-space figure.

Create a fresh section with its block name and academic term, then share its six-character invitation code with the intended students. New codes use letters and numbers, omit ambiguous I/O/0/1, and accept either case. Existing 32-character codes remain valid. Joining a new section starts its campaign progress, XP and analysis counts fresh while retaining earlier section records. Sections share the lesson library; they do not create independent copies of campaign content. Open a section to use its progress and leaderboard, or choose **Switch to personal practice** in the profile menu to return to personal records and the global leaderboard. Professors can review section standings and authorized student records.

Each managed section card has **Preserve** and **Delete** actions. Preserve is archiving: it retains records and standings for review and stops new enrollment and activity saves. It does not delete data or reset students. Delete requires typing the section's exact name and permanently removes its enrollments, campaign progress, XP, standings and saved analyses. Student accounts, personal-practice records and other sections remain separate. Deleting the selected section returns the current workspace to personal practice. The database checks manager permissions and performs deletion in one transaction; a minimal deletion request receipt makes automatic retries idempotent.

In section standings, authorized professors can remove enrollment while preserving saved records, or use **Manage XP & leaderboard** to set section XP and hide or show a student in the section ranking. Level and rank follow section XP; individual ranks are not manually assigned. Adjustments require a reason and retain an audit history. Preserved sections and removed enrollment records are read-only. Personal practice and other sections remain separate.

Professors use **Progress** for Campaign topic coverage, average attempts and hints, and Sandbox practice during the last seven days. These insights include active learners hidden from the leaderboard and exclude removed enrollments. Individual learning records remain in the classroom roster. **Open teaching example** and Campaign lessons in a managed section open theory only, without loading student activity questions or answers. The separate **Demonstrate mini-games with sample content** link opens the existing game controls with food, weather and picnic examples. Demonstrations do not save progress or award XP.

From Sandbox or Campaign, enter a lesson title and choose **Start live lesson & recording**. The browser asks which screen or tab to share; microphone capture is optional. The selected screen or tab is fitted into a 1920×1080 output targeting 30 fps, preserving its proportions with padding where needed. The professor sees the source dimensions; smaller sources can look softer, and Full HD output cannot add detail missing from the shared source. Students use **Teaching** or the live-lesson notice to watch. The session stays active across Sandbox and Campaign navigation in the same tab. Successful Sandbox analyses save code snapshots; **Save this Campaign example** saves the lesson's theory snapshot. Students can review these examples and video replay in **Live lessons & recordings**, and open a copy of saved code in their own Sandbox. Stopping ends the broadcast immediately and finishes pending recording uploads. Keep the tab open while saving; closing the tab can interrupt the current part. Recordings are independently playable, automatically advancing one-minute parts with resumable uploads. An interrupted recording exposes only the parts that finished saving.

Classroom teaching adds no paid video provider or usage-billing integration. Native WebRTC sends encrypted video directly to each viewer; Supabase Realtime carries private connection signaling only. Actual received resolution and frame rate are displayed, and depend on both devices and the professor's upload bandwidth (up to 6 Mbps per viewer, plus recording uploads). Google STUN provides network discovery. Networks that block direct connections require an independently hosted open-source coturn relay: set backend `CLASSROOM_TURN_URLS` and `CLASSROOM_TURN_SECRET`, matching coturn's `use-auth-secret`/`static-auth-secret` configuration. The backend verifies classroom access before issuing four-hour relay credentials; the shared secret never enters browser builds. This project does not provision a relay or promise full-class 1080p performance on an unmeasured connection. Existing Supabase storage and egress quotas still apply. Recordings are private and can be deleted by classroom managers to free storage; delete those recordings before permanently deleting their classroom. Do not enable a paid plan or assume unlimited free video storage.

Sections isolate learning records, not computing resources. Analysis workers and queues still share backend capacity, and Supabase quotas still apply. Validate the intended class size against the deployed environment; creating more sections does not guarantee lower latency or prevent overload. Preserving sections keeps their data in storage.

### Admin live preview and help

The Users tab includes an offline read-only snapshot of learner profile, all
quest-progress rows, analysis reports (with saved code opened on demand), and
activity history. Live Preview & Help shows the learner's actual CodeSense tab
only after that learner approves sharing and control. The learner sees an admin
cursor and can stop the session at any time. Browser-protected password fields,
file pickers, and external links remain learner-only actions.

Live help requires deployed support tables and RPCs, private Realtime
authorization, and an action audit that records clicks, dropdown changes, and
text-field changes without storing typed text. Administrator read policies for
learner progress, reports, and activity must be configured on tables with
row-level security enabled. Review existing table grants and policies in
staging before enabling the feature. This deployment source assumes the
existing Supabase database is already provisioned.

Live help uses native WebRTC for encrypted tab video, cursor actions and chat.
The existing private Supabase Realtime channel carries connection descriptions,
ICE candidates and session heartbeats. Set `VITE_SUPPORT_ENABLED=true` in the
frontend build environment and deploy the updated backend too: its authenticated
`GET /api/live-support/:sessionId/ice` endpoint checks the caller's session access,
participant identity, active status and expiry before returning network settings.
No additional database migration or paid video provider is required.

Capture targets 1920×1080 at 30 fps while preserving the selected tab's native
aspect ratio. WebRTC targets up to 6 Mbps and preserves text resolution under
congestion; actual resolution and frame rate depend on the source, connection
and devices. The administrator sees received dimensions, frame rate, network
round trip and average video buffer. Network round trip is not a measurement of
total capture-to-display delay. Video bypasses Supabase's message and egress
allowances and is not saved as a recording. The self-hosted coturn configuration
described under classroom teaching is shared with live help when direct network
connections are blocked; help relay credentials expire with the session. There
is no automatic fallback to buffered video. Session expiry, failed authorization,
closing the help window or Stop Sharing ends the peer connection and control.
Use current desktop Chrome or Edge on both sides.

Test with separate admin and learner accounts over HTTPS: request help, accept
sharing the CodeSense tab, verify video/cursor/navigation and a harmless profile
edit, then stop sharing and confirm control ends. The learner must explicitly
choose the CodeSense browser tab; other tabs are not controllable. A current
browser that reports the selected tab as a browser capture surface is required.

## Run locally

Run in two terminals from the project root:

```sh
npm --prefix backend run dev
```

```sh
npm --prefix frontend run dev
```

Open http://localhost:5173 (or the URL Vite prints if that port is occupied). The backend defaults to http://localhost:3000; GET / returns an online message. Main API endpoints are POST /api/analyze, POST /api/auth/login, and POST /api/auth/before-user-created (signed Supabase hook only). No local database process is started by these commands.

For a production build and local preview:

```sh
npm run build
npm --prefix backend start
# In another terminal:
npm --prefix frontend run preview
```

Preview normally uses http://localhost:4173. Keep VITE_API_BASE_URL set to the running backend origin when building: the development proxy does not provide a backend for production assets. Vite preview is for inspection, not production hosting.

## Build and verification commands

| Command (from project root) | Effect |
| --- | --- |
| npm run check | Secret scan, frontend lint, frontend/backend builds (including TypeScript checks), backend API tests, security/database tests, and frontend tests. |
| npm run scan:secrets | Scan source for selected secret patterns; this is not a complete credential audit. |
| npm run lint | Frontend ESLint. No separate backend lint command is defined. |
| npm run build | Build frontend/dist and backend/dist, regenerating the parser. |
| npm run build:frontend | Frontend TypeScript project check and Vite production build. |
| npm run build:backend | Clean backend/dist, regenerate parser, compile TypeScript, and copy parser output. |
| npm --prefix backend test | Backend HTTP integration tests; build the backend first. |
| npm --prefix frontend test | Frontend component, Auth HTTP workflow, breached-password lookup, administrator-request and notification receipt tests. |
| npm run test:security | Profile isolation, admin-request permissions, login limits, classroom lifecycle and analyzer grammar PostgreSQL tests. |
| npm run auth:configure-passwords | Apply supported free-tier password settings using terminal-only Supabase management credentials. |
| npm --prefix backend run build:parser | Regenerate the committed parser from grammar/cpp.pegjs. |

Database tests use in-process PGlite with synthetic fixtures; no hosted Supabase credentials or running PostgreSQL server are needed. Frontend tests load placeholder configuration from frontend/.env.example; install backend dependencies as well for the local API workflow tests. Password tests require internet access to the real free Pwned Passwords API and do not create hosted accounts. The workflow tests replace browser-only editor/graph surfaces and simulate the authentication context; they do not verify a real browser or hosted login. These checks do not verify a deployed database, reCAPTCHA, email delivery, Storage, or live support. CI runs npm run check, including frontend tests. HTTP integration tests start local listeners, so those tests require permission to bind local ports.

The analyzer supports simple object-like numeric macros, not a complete C++ preprocessor. Numerical analysis uses a simplified model rather than a target compiler ABI. sizeof results remain symbolic with an explicit warning; no target-specific byte size is assumed.

## Deployment and client turnover

Client turnover covers the application source, user and technical manuals, deployment configuration, and the service access needed to operate and maintain CodeSense. The system requires internet access and a configured Supabase project. Confirm completion through a walkthrough with the receiving professor or authorized university representative, using the acceptance checks below.

Arrange client ownership or agreed administrative access for the Supabase project, frontend hosting, backend hosting, and any associated domain and email services. Record the deployed addresses, responsible accounts, environment variable names, installed database scripts, backup arrangements, and applicable service quotas or costs. The source does not include a complete database baseline or demonstration seed for a new Supabase project; continuing with the existing project or provisioning a replacement must be included in the turnover plan.

The frontend deployment configuration is in `frontend/netlify.toml`, with `frontend` as the build base, `dist` as the publish directory, and an SPA redirect. The backend entry point is `backend/src/server.ts`; it exports the Express application and listens when launched directly. Record the actual hosting dashboard settings and backend build/start configuration during turnover because the repository does not contain a complete backend hosting manifest. Changes to frontend environment variables require a rebuild.

Prepare the source archive with application source, the generated parser, required assets, package manifests and lockfiles, configuration, CI workflow, tests, database scripts, environment templates, README, and both Word manuals. Exclude installed dependencies, generated build output, caches, logs, real environment files, credentials, and student data. Install dependencies and build after extraction using the instructions above. Transfer any required credentials or approved database backups separately through the agreed secure channel.

Before signing off on turnover:

- Confirm that the client can access the agreed hosting and Supabase administration accounts and understands how to configure, build, start, and update the system.
- Demonstrate registration, player-name sign-in, administrator-assisted recovery, Sandbox analysis, campaign completion, saved progress, and the personal-practice global leaderboard on the target deployment.
- Verify the eight-character native Auth minimum, matching signup/recovery/password-change validation, email confirmation settings, and the Student/Professional starting recommendations.
- Demonstrate a Professional requesting administrator access and an existing administrator rejecting and approving disposable requests, with status updates and review notes.
- Demonstrate professor access, section creation and joining, fresh section progress, section standings, student record review, Preserve, and Delete. Use a disposable test section for permanent deletion.
- Verify student, professor, and administrator permissions using separate accounts, including database row-level security and Storage access.
- Run the documented automated checks and test the intended simultaneous classroom workload on the target deployment. Record results, unresolved issues, analyzer limitations, and any features that remain disabled.

Automated checks and local previews support the turnover review; hosted account flows, email delivery, permissions, and classroom capacity still require acceptance on the environment the client will use.
