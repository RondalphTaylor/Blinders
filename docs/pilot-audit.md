
# Blinders revival audit · 5 December 2026

## Decision for the ten-person pilot

Ship the shortest loop that tests the product claim. A student enters an objective, opens a relevant YouTube lecture, encounters an interruption on an unrelated video or Short, and can return, override or end the session. Measure whether the interruption was appropriate and whether the student voluntarily starts another session. Installation counts alone cannot answer either question.

## Repository at intake

The working tree was clean on main at 61d359d, aligned with the local origin/main reference. The 58 reachable commits move from scaffolding through account flows, token refresh and guardrail retrieval to per-user writes and dashboard display. The last commit is dated 15 February 2026. The repository contains three separate applications and two npm lockfiles.

| Area | Implemented and worth retaining | Gaps and concrete defects |
| --- | --- | --- |
| API | FastAPI routers for signup, login, logout, current user, refresh and Google OAuth. bcrypt passwords, JWT access cookies, hashed opaque refresh tokens. SQLAlchemy async sessions and PostgreSQL upserts. | Import needs database, JWT and Google configuration, even for local password auth. The root DB check returns exception text and HTTP 200 on error. Restrict diagnostics before hosting. |
| Data | User, RefreshToken, DomainGuardrail and GuardrailState models. Domain rules are unique per user/domain, with an integer rule, active flag and per-user revision. | Three Alembic revisions cover users, domain rules and revision state. They omit refresh_tokens and the Google profile columns, and the initial password_hash is non-nullable. A fresh migration cannot support the ORM contract. No focus or event model. |
| Guardrail API | Authenticated list, upsert, patch, delete and version lookup. Changes bump the revision in the write transaction. | No first-class path matcher, friction action semantics or local enforcement. PATCH references an unimported IntegrityError in its conflict handler. Exercise isolation and simultaneous edits before reviving sync. |
| Dashboard | Next 15.5.7, React 19.1, TypeScript, Tailwind 4. App Router landing, signup, login, dashboard and settings. Typed API helper retries once after refresh. | Dashboard reads rules. Settings is a shell. Failed fetch paths can read the response body twice. No session controls, intervention UI or analytics. Production build passes with existing lint warnings. |
| Extension | Vite 7, React 19, TypeScript, MV3. Keep the build, popup entry, Chrome types and installable manifest. The legacy worker implements authenticated fetch and a revisioned guardrail cache. | Original content script logged one message. Broad host access and scripting permission, login dependency, unscoped rule cache and an unhandled popup LOGOUT message. Vite env names omitted its default VITE_ prefix. No browsing enforcement existed. |
| Tests and docs | Four API tests cover signup, cookie issuance and authenticated/unauthenticated me. GitHub Actions imports the API, builds web and packages the extension. Auth notes describe the cookie flow. | Baseline CI did not run pytest, lint or behavior tests. pytest and pytest-asyncio are absent from requirements. The old root guide named nonexistent extension/infra paths, the wrong ASGI target and /health. The two frontend guides were templates. |

## Day-one implementation

The popup starts a timed session with objective and optional keyword phrases. The worker serializes writes to chrome.storage.local and uses absolute expiry plus a Chrome alarm. It reconciles persisted state on startup. Content scripts listen for storage changes, navigation completion and history traversal, with a 750 ms active-session check for late metadata or missed navigation. The classifier takes a typed page context and session and returns an explainable decision. An adapter could later supply a richer classifier behind this boundary.

A modal pauses playback, explains the decision and offers a single-visit override or a return to YouTube home. The pilot counts one displayed intervention per document visit and session, including deliberate revisits. The lifetime total has no per-video history. A reload is a fresh visit. Server-side domain settings do not govern this build.

## Verification on 5 December

| Check | Observed result |
| --- | --- |
| Extension | All 12 classifier cases, ESLint, TypeScript and Vite production build passed. The local pilot ZIP was read back and its manifest entry points verified. |
| Chromium with the production manifest | Offline fixture test passed for popup start/end, relevant content, stale metadata during same-document navigation, an unrelated title, keyboard override, Shorts, return, persisted session and count after full profile restart, and removal of session data at end. |
| Live desktop YouTube | An anonymous Chromium profile with the PostgreSQL keyword opened the PostgreSQL beginner course and then the Rick Astley music video. Observed counts were zero and one respectively. Real signed-in layouts, live Shorts scrolling, autoplay transitions, full-screen playback, timed alarm delivery and accessibility with assistive technology remain field checks. |
| Web | Production build including type checks passed. ESLint reported 15 warnings and zero errors. |
| API | Python compilation passed. All three migrations applied to a disposable PostgreSQL instance. Running the four auth tests with Python 3.12 produced one pass and three failures. Signup, login-cookie and authenticated-me tests all encountered the missing users.google_sub column. OAuth and guardrail CRUD were not integration-tested. |

## Competitors and positioning

| Product | Current overlap | Implication for launch |
| --- | --- | --- |
| one sec | Interruptions, reflection and breathing exercises at the moment of opening. [Product](https://one-sec.app/) | Borrow the deliberate choice. Test whether naming the current task makes the interruption feel justified. Defer the exercise library. |
| Freedom | Focus sessions, cross-device blocking and exceptions. [Product](https://freedom.to/) | Session setup is familiar. Cross-device sync adds little to the first test of lecture relevance. |
| Opal | Focus rules and timers alongside scores and rewards. [Product](https://opalapp.com/) | Give the timer a clear end. Defer scores, streaks and rewards until repeat use emerges. |
| Cold Turkey | Specific URLs, wildcards and YouTube channel restrictions. [Features](https://getcoldturkey.com/features/) | Section-level blocking already exists. Test the value of changing topics per study session. Defer app locks. |
| Unhook | Hides YouTube suggestions, Shorts and other surfaces. [Extension listing](https://chromewebstore.google.com/detail/unhook-remove-youtube-rec/khncfooichmfjbepaaaebmommgaepoid) | Keep search and recommendations usable for research. Defer YouTube interface customization. |
| FocusTube and Remedy | FocusTube offers keyword/channel blocking and timed focus. Remedy describes topic-based AI filtering within feeds. [FocusTube](https://focustube.io/) · [Remedy](https://getremedyapp.com/guides/remedy-vs-unhook) | Context filtering is already competitive. Blinders' testable proposition is a quick, explainable objective per session with local processing and an easy correction. |

These are vendor-described capabilities. Willingness to pay and comparative accuracy still need user evidence. Recruit students working on named assignments and knowledge workers researching a concrete question. Ask for one useful interruption and one mistaken decision in their own words. They can report examples voluntarily without uploading a browsing log.

## Seven-day plan and release gates

| Day / priority | Work | Acceptance gate |
| --- | --- | --- |
| 1 / essential | Local YouTube slice delivered here. | Start from the popup with servers stopped. Matching lecture plays, unrelated title and Shorts interrupt once per visit, override works, local count survives restart, end releases the page. Run the live walkthrough on the tester's YouTube layout. |
| 2 / essential | Harden metadata and session lifecycle, add pause/resume. | Test logged-in/out layouts, direct links, autoplay, back/forward, fullscreen and two tabs. A paused session freezes remaining time and releases both tabs. Resume and expiry survive a browser restart. |
| 3 / essential | Local settings for exact domains and section patterns, allow/warn/delay/block. Request additional origins on demand. | A Shorts rule leaves watch/search available. Most specific matching rule wins with documented ties. Test malformed patterns, lookalike hosts, denied permission and disabled rules. |
| 4 / essential | Adaptive delay, reflection, cooldown/reset, intentional overrides. | With a short test cooldown, successive visits escalate to configured levels. Reload cannot skip an active delay. Expiry resets severity. A block offers a return path and follows the configured override policy. |
| 5 / essential | Small local analytics view and clear-data control. | Script a sequence and reconcile completed sessions, attempts, displayed interventions, deliberate overrides, explicit returns and per-domain totals. Track explicit returns as abandoned attempts. Unobserved tab closes are unknown. Distinguish early endings from timed completion. |
| 6 / release gate | Accessibility, privacy and installation rehearsal. | Two people independently install the same unpacked build, finish the walkthrough with keyboard-only controls, and understand what is stored. Check permissions, network traffic, reset and upgrade behavior. Fix false blocks before adding features. |
| 7 / pilot | Freeze a versioned build, recruit ten testers after owner approval and gather opt-in feedback. | Each tester can install and start unassisted. Record how many finish a session, return for a second, report an incorrect decision, or uninstall. Review actual counts with denominators. Collect reasons before choosing a paid feature. |

## Risks and boundaries

- A relevant lecture can lack the chosen phrase, and an unrelated title can contain it. Broad objective words reduce precision. Explicit phrases take precedence, missing metadata fails open, and the user can override. Assess mistakes on real assignments.
- YouTube can change markup, localize titles or expose stale metadata during navigation. Use video identity and title agreement, exercise real accounts and repeat the fixture tests. Content-layer enforcement can briefly expose a video and users can disable the extension.
- Session text may be personally sensitive on a shared Chrome profile. Stored locally does not mean encrypted by Blinders. Expire the objective and retain only a total. Any future cloud classification requires explicit informed opt-in. Keep full URLs, titles, transcripts and reflection text out of analytics.
- A persisted deadline survives worker suspension, but clock changes affect wall time. Browser throttling can delay UI refresh. Check deadline again before every decision. Profile restarts and multi-tab writes need regression coverage.
- Unpacked distribution involves developer mode and manual updates. Start with a known cohort and a dated build. Store review, managed-device deployment, sync and backend hardening can follow demonstrated repeated use.

Defer billing, social features, mobile, cross-device enforcement, recommendations, semantic AI, transcript ingestion, generalized feed redesign and elaborate dashboards. Launch learning comes from observed interventions and user feedback. No estimated minutes saved should appear as measured time.
