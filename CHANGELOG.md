# Changelog ? per-PR exhaustive (enforced in CI)

## [Unreleased] - Deploys run on Node 22.19

- **Fixed:** The deploy failed after the Cloudflare CLI update because that CLI needs Node 22.19 or newer.

## [Unreleased] - The village is the front page

- `/` now opens the 3D village, with links to the tracker, Advent and the old home page (now at `/home`).
- Devices that cannot draw 3D get the old home page at `/`. `/village` still works.
- The countdown shows a "Follow Santa live" button once the tracker opens.
- Fixed: clicking the Stable opens the Stable, and on short or narrow screens the building list and place card no longer cover the title and links.

## [Unreleased] - Open the North Pole village

- **Added:** `/village` is public, with a countdown to takeoff in both the 3D and simple views, and a link from the home page. The tracker and Advent doors inside it open on the same schedule as before.

## [Unreleased] - Home caption says the right day

- **Fixed:** The home page no longer says "Tomorrow" two days before takeoff.

## [Unreleased] - Runbook uses the tracker controls panel

- **Changed:** The runbook and emergency-controls doc point to the switches in `/admin`.

## [Unreleased] - Tracker controls in /admin

- `/admin` has switches for the map, the simple tracker, weather and sound.

## [Unreleased] - Cards for the last three stops

- Sohano, Delhi and Jaipur now have fact-checked stop cards.

## [Unreleased] - Name the live route version in the runbook

- **Changed:** The Christmas Eve runbook now gives the route activated on 2026-12-19 (654 deliveries, 656 nodes) instead of the 652-stop version it replaced.

## [Unreleased] - Run normally when no emergency switches are saved

- **Changed:** With no saved emergency controls, the tracker now runs normally instead of turning every switch on, so nothing has to be saved before launch. An unreadable or malformed record still turns everything off.

## [Unreleased] - Keep the tracker on the server's clock

- **Fixed:** A visitor whose device clock is wrong now sees Santa, the countdown and the presents counter at the right moment. The tracker measures the difference from `/api/time`, again every five minutes and when the tab returns, and falls back to the device clock if it cannot (#251).

## [Unreleased] - Steady the accessibility scan in browser tests

- **Fixed:** The E2E accessibility helper waits for finite animations to finish before scanning, so a panel caught mid fade-in no longer fails the contrast check.

## [Unreleased] - Label the route's launch leg correctly

- **Fixed:** The route review table now labels the first leg, from the North Pole, 'launch' instead of 'delivery', and `route:audit` expects it (#591).

## [Unreleased] - Deploy when bundled content changes

- **Fix:** Changes under `content/**` (stop cards are bundled into the Worker) now trigger the automatic deploy. Before, merged cards stayed off the live site until some other app change shipped.

## [Unreleased] - Add sourced Oceania, Asia, Africa and Americas stop cards

- **Added:** Drafted and approved 154 new stop cards for previously uncovered route stops: 10 in Oceania, 50 in Asia, 31 in Africa and 63 in the Americas. Every claim comes from a nearby Wikidata item and fetched Wikipedia articles cited in the card; Sohano was skipped because no unambiguous verified match exists.
- **Approved:** Ran `node tools/approve-stop-cards.mjs --apply` to transition the 154 passing cards to `approved` (651 approved total).
- **Review sheet:** Updated `docs/planning/stop-cards-review-2026-12.md` with 154 new pass rows and updated counts (651 pass, 0 needs-fix, 1 route stop without a card draft).

## [Unreleased] - Add sourced Oceania, Asia, Africa and Americas stop cards

- **Added:** Drafted and approved 90 new stop cards for previously uncovered route stops: 8 in Oceania, 30 in Asia, 6 in Africa and 46 in the Americas. Every claim comes from a nearby Wikidata item and fetched Wikipedia articles cited in the card; stops without an unambiguous verified match were skipped.
- **Approved:** Ran `node tools/approve-stop-cards.mjs --apply` to transition the 90 passing cards to `approved` (497 approved total).
- **Review sheet:** Updated `docs/planning/stop-cards-review-2026-12.md` with 90 new pass rows and updated counts (497 pass, 0 needs-fix, 155 route stops without a card draft).

## [Unreleased] - Add sourced Americas, Asia, Africa and Oceania stop cards

- **Added:** Drafted and approved 78 new stop cards for previously uncovered route stops: 36 across Oceania and Asia, 13 in Africa, 27 in the Americas and 2 in Europe. Every claim comes from a nearby Wikidata item and fetched Wikipedia articles cited in the card; candidates without usable evidence were skipped.
- **Approved:** Ran `node tools/approve-stop-cards.mjs --apply` to transition the 78 passing cards to `approved` (407 approved total).
- **Review sheet:** Updated `docs/planning/stop-cards-review-2026-12.md` with 78 new pass rows and updated counts (407 pass, 0 needs-fix, 245 route stops without a card draft).

## [Unreleased] - Add sourced Europe, Asia, Africa and Middle East stop cards

- **Added:** Drafted and approved 60 new stop cards for previously uncovered route stops, 43 in Europe and 17 in Asia, Africa and the Middle East. Every claim comes from a nearby Wikidata item and fetched Wikipedia articles cited in the card; candidates without usable evidence were skipped.
- **Approved:** Ran `node tools/approve-stop-cards.mjs --apply` to transition the 60 passing cards to `approved` (329 approved total).
- **Review sheet:** Updated `docs/planning/stop-cards-review-2026-12.md` with 60 new pass rows and updated counts (329 pass, 0 needs-fix, 323 route stops without a card draft).

## [Unreleased] - Add sourced Europe and Americas stop cards

- **Added:** Drafted and approved 50 new stop cards for previously uncovered route stops, 30 in Europe and 20 in the Americas. Every claim comes from a nearby Wikidata item and fetched Wikipedia articles cited in the card; candidates without usable evidence were skipped.
- **Approved:** Ran `node tools/approve-stop-cards.mjs --apply` to transition the 50 passing cards to `approved` (269 approved total).
- **Review sheet:** Updated `docs/planning/stop-cards-review-2026-12.md` with 50 new pass rows and updated counts (269 pass, 0 needs-fix, 383 route stops without a card draft).

## [Unreleased] - Quiet WebGL fallback on browsers without WebGL

- **Fix:** The globe and the mini scenes now probe for a WebGL context before building a three.js renderer, so browsers with WebGL disabled go straight to the flat map without logging nine `THREE.WebGLRenderer` console errors (#593).
- **Tests:** Added `webgl-support.test.ts` for the probe (committed failing first).

## [Unreleased] - Close phone bottom sheet on Escape in WebKit

- **Fix:** Pressing `Escape` now closes an open phone bottom sheet after a pointer click or tap in WebKit, where focus stays on `<body>` instead of moving to the toggle button. The listener is attached to `document` while the sheet is open and `closeOnEscape` is enabled, and returns focus to the toggle button.
- **Tests:** Added `e2e/sheet-escape.spec.ts` covering portrait (`390x664`) and landscape (`750x342`) phone viewports after pointer activation.
- **Scope:** No visual change. Immersive mode (`closeOnEscape={false}`) and TV mode keep their existing Escape behavior.

## [Unreleased] - Raise phone tracker tap targets to 44x44 px

- **Fix:** On phone viewports (`(width <= 760px), (height <= 500px) and (pointer: coarse)`), tracker nav links (`.tt-nav-link`), toolbar icon buttons (`.tt-tool`), and the immersive arrival chimes toggle (`.tracker-audio-toggle`) now have a minimum 44x44 CSS px hit area (`2.75rem`).
- **Spacing:** Nudge the phone-breakpoint presents pill row (`.tt-presents-header`, `--tt-presents-row`), narrow portrait toolbar column, and `<= 420px` immersive arrival chimes toggle / arrival card down so nothing overlaps the taller 44 px controls.
- **Desktop:** Unchanged.
- **Tests:** Added 44x44 px tap target assertions for `360x740`, `390x844`, and `844x390` (standard and immersive tracker) to `e2e/phone-layout.spec.ts`.
- **CSS budget:** Raises the `public` CSS cap from 22.0 KiB (`22528`) to 22.5 KiB (`23040`) to cover the phone tap-target rules; the report stays advisory.

## [Unreleased] - Cross-browser, device, and accessibility audit (#324)

- **Audit doc:** Adds [docs/planning/device-a11y-audit-2026-12.md](docs/planning/device-a11y-audit-2026-12.md) covering the local mid-flight and pre-takeoff Playwright matrix (desktop Chromium, Firefox, WebKit; iPhone and Android portrait and landscape; 360x740 narrow phone; iPad tablet), axe-core scans, keyboard-only navigation, `prefers-reduced-motion`, `forced-colors`, low-performance mode, text-only mode, and WebGL-disabled fallback.
- **Defects tracked:** No launch blockers found. Filed #594 (phone tap targets below 44x44 px), #595 (WebKit bottom sheet ignores `Escape` after pointer click/tap), and #593 (WebGL-disabled fallback logs 9 `THREE.WebGLRenderer` console errors). No app code or dependencies changed.

## [Unreleased] - Full 2026 route flight simulation test

- **Tests:** Added `apps/web/src/lib/__tests__/route-flight-simulation.test.ts`, which steps through the published 654-delivery 2026 route (`apps/web/data/santa_route.json`) from `2026-12-24T10:00:00.000Z` through the North Pole return (`2026-12-25T13:05:19.000Z`) across 8,104 ticks (every 60 s plus -1000/-1/0/+1/+1000 ms around every node arrival and departure).
- **Checks:** Uses `computeSantaPosition`, `deriveJourneyState`, `findSegment`, `presentsCount`, and `localWindowStatus` directly to verify finite in-bounds great-circle positions, monotonic next-stop progression, non-negative ETAs, launch and return legs, hard (22:30 to 05:30) and preferred (23:00 to 05:00) local windows, monotonic presents delivery ending at 7,000,000,000, non-negative finite durations, and tick-to-tick speed under the 25,000 km/h cap.
- **Findings:** All 8,104 ticks passed with zero failures. Tightest hard-window slack is 1m05s at L'Anse aux Meadows (`05:28:55` local, UTC-3.5).

## [Unreleased] - Fix, approve, and expand stop cards (stage 2)

- **Fixed:** Resolved all 27 `needs-fix` stop cards from `docs/planning/stop-cards-review-2026-12.md`. Added verified topical sources for the 7 cards that lacked them (`ne-1159150877`, `ne-1159140549`, `ne-1159151223`, `ne-1159151245`, `ne-1159151335`, `ne-1159151565`, `ne-1159151569`) and drafted concise sourced notes for the 20 cards that had `note: null`.
- **Approved:** Ran `node tools/approve-stop-cards.mjs --apply` to transition 192 passing route cards and 27 newly added Oceania cards from `draft` to `approved` (219 approved total).
- **Added:** Drafted and approved 27 new stop cards for previously uncovered Oceania route stops (`Q193331`, `ne-1159151739`, `ne-1159146039`, `ne-1159151729`, `ne-1159151669`, `ne-1159151673`, `ne-1159151691`, `ne-1159151713`, `ne-1159141885`, `ne-1159147217`, `Q31002`, `ne-1159149071`, `ne-1159149079`, `ne-1159149063`, `Q31026`, `ne-1159149061`, `ne-1159116427`, `ne-1159136841`, `ne-1159134859`, `ne-1159151161`, `ne-1159145845`, `ne-1159151171`, `ne-1159145651`, `ne-1159145641`, `ne-1159147799`, `ne-1159145645`, `ne-1159145619`). Every claim comes directly from a fetched Wikidata and Wikipedia source cited in the card. Unresolved candidates (8 of 35 checked in this batch) were skipped without guessing.
- **Review sheet:** Updated `docs/planning/stop-cards-review-2026-12.md` with the 27 fixed rows, 27 new Oceania rows, and updated counts (219 pass, 0 needs-fix, 433 route stops without a card draft).

## [Unreleased] - Presents-delivered counter on the tracker

- **Feature:** The tracker shows how many presents Santa has delivered, in a small pill in the top row between the site nav and the toolbar (a second row under the nav on narrow screens). It reads 0 before takeoff, grows through the night and ends at 7,000,000,000 with "Merry Christmas". The TV dashboard shows a large version.
- **Data:** The count comes from the route's per-stop `presents` and the tracker clock, with no new request. `/api/route` used to drop `presents` when it parsed nodes, so the browser never had it; it now keeps the field. A route whose allocations do not add up to 7,000,000,000 (a draft route, for example) shows no counter.
- **Accessibility:** The changing number is not a live region. A hidden status announces each billion once, and nothing to someone who opens the page part-way through. The sparkle on the present stops for reduced motion and for low-performance devices.
- **Layout:** On narrow screens the globe panels step down one row to make room.
- **CSS budget:** Raises the 3D CSS cap from 9.5 KiB to 10 KiB. The tracker stylesheet measured 9.7 KiB once the counter and the phone bottom sheet were both in; the report stays advisory.

## [Unreleased] - Phone layout keeps Santa in view

- **Fix:** On phones (screens up to 760px wide, or touch screens up to 500px tall in landscape) the globe's two info panels no longer sit on both sides of the globe and clip Santa at launch. They fold into one bottom sheet that rests as a single line ("Santa is in Dili, next Amahai in 3 min") and opens with a Details button. It is keyboard and screen-reader operable (`aria-expanded`, `aria-controls`, Escape closes it) and opens without animation when reduced motion is on.
- **Santa stays clear:** The globe moves Santa to the middle of the space the sheet leaves free, so he is not under it, open or closed.
- **Immersive mode on a phone:** The find-me panel gets the same sheet, the arrival card moves to the top instead of covering Santa, and the chime toggle moves to the top-left.
- **Toolbar:** On narrow portrait phones the toolbar buttons are a column under the nav instead of overlapping it.
- **Desktop:** Unchanged. Wider screens keep the two corner panels.
- **Tests:** `e2e/phone-layout.spec.ts` checks 360x740, 390x844, 430x932 and landscape 844x390, at takeoff and mid-flight, that nothing covers Santa's marker. The globe publishes his canvas position as `data-santa-x` and `data-santa-y` for this.

## [Unreleased] - Emergency controls reach the tracker

- **Fix:** No map, simplified tracker and the weather and soundscape kills now take effect on the public tracker, including open pages (within about 30 seconds).
- **Before launch:** With no saved control state every switch is on. Save the normal state as described in the Christmas Eve runbook.

## [Unreleased] - Publish the 2026 route data

- **Route data:** `apps/web/data/santa_route.json` is now the reviewed 652-stop 2026 route (it was still the 2025 file). Deploying does not replace the live route snapshot; the owner activates it with the `activate_dataset=santa-route` deploy dispatch.
- **Validation:** A route that starts and ends at the North Pole now passes snapshot validation.

## [Unreleased] - Verify elapsed route timing and regional coverage

- Record the full elapsed transit for each leg and include explicit schedule holds.
- Reposition regional stop clusters, check alternate admin-1 representatives for isolated detours, and keep optional territory stops within the delivery leg limit.
- Generate the interactive map from the route. Verify every arrival, leg, stop pair, and present allocation, and check the review and PNG maps against the same route.

## [Unreleased] - Bound optional route legs

- **Optional stops:** Reject any optional insertion that leaves an adjacent delivery leg over 2,500 km. Russian optional stops are limited to dense western cities, with a cap of eight total Russia deliveries.
- **Ordering:** Add bridge chains across long mandatory gaps, then rerun long-leg reinsertion and constrained 2-opt/or-opt route improvement.
- **Audit:** Fail optional legs over 2,500 km, more than six delivery legs over 4,000 km, or any delivery leg over 8,000 km. Report every delivery leg over 3,000 km with its reason.
- **Tests:** Cover optional inbound and outbound distance limits, mandatory coverage exceptions, and Russian optional-stop filtering.

## [Unreleased] - Regenerate the 2026 route artifacts

- **Route draft:** Regenerates the deterministic 647-stop tour with mandatory coverage of all 195 sovereign states and the required US, Canadian, and Australian admin-1 units. The review lists four visited and 46 skipped optional territories and records reasons for delivery legs over 3,000 km.
- **Presents:** Keeps the existing per-stop presents allocation and updates it for the regenerated route.
- **Maps:** Rebuilds the interactive map and both PNGs from the ordered route. The PNG manifest ties both images to the route by checksum.

## [Unreleased] - Admin-1 route coverage metadata

- **Coverage units:** Adds the committed US, Canadian, and Australian state, province, and territory codes used to seed mandatory stops.
- **Refresh tool:** Adds a reproducible Natural Earth based refresh command and tests for resolving candidate places to required units.

## [Unreleased] - Constrain optional route legs

- **Route rules:** Optional stops need both adjacent delivery legs at or below 2,500 km. Optional Russian stops are limited to dense western cities; mandatory routes sweep Russia's Far East with Japan, Korea, and China, and Australia with Indonesia, Papua New Guinea, and New Zealand. Keep delivery legs over 4,000 km to six or fewer, each with a named mandatory reason, and none over 8,000 km.
- **Audit:** Fail optional legs over 2,500 km or routes with more than six delivery legs over 4,000 km or any over 8,000 km. Report every delivery leg over 3,000 km with its recorded reason.

## [Unreleased] - Time-window orienteering route generator

- **Route construction:** Seeds sovereign states and US, Canadian, and Australian admin-1 units, then fills with optional stops under country share limits and the 28-hour return deadline.
- **Leg ordering:** Inserts optional bridges only when every adjacent leg stays within 2,500 km. Rechecks long-leg relocation and constrained 2-opt/or-opt after insertion.
- **Audit:** Requires each delivery leg over 4,000 km to name the mandatory coverage it serves and confirm reinsertion checks. Reports every delivery leg over 3,000 km with its recorded reason.

## [Unreleased] - Local-night route pacing and audit limits

- **Route ordering:** Keeps mandatory country and admin-1 coverage while advancing through timezone bands with local night. Optional stops are weighted by population and importance, with 12% per-country and 20% combined US+Canada share caps.
- **Local arrivals:** Requires at least 97% of stops from 23:00 to 05:00 local and rejects arrivals outside 22:30 to 05:30. `GREEN`, `YELLOW`, and `RED` labels now follow the recorded local arrival.
- **Audit:** Detects repeated long north-south reversals, checks sovereign-state coverage, country shares, and local-night coverage, requires reasons for eastward legs over 1,500 km, records mandatory spacing exceptions, and reports speed percentiles and long-leg reasons.
- **Audit tests:** Names the orienteering-specific audit config type explicitly, so the rework branch typechecks without depending on a later route PR.
- **Legacy route audit:** Audits the committed superseded route against its candidate rows directly, so changed generator caps cannot fail the audit test before the audit runs.
- **Coverage policy:** Requires sovereign states and the US, Canadian, and Australian admin-1 units. Territories stay optional, and the audit lists which were visited or skipped.
- **Remote territories:** Allows a remote or sparse territory only when both adjacent route legs are 3,000 km or less; the audit checks this limit.

## [Unreleased] - Current tracker CSS bundle budgets

- **CSS budgets:** Sets the public bundle cap to 22 KiB and the 3D cap to 9.5 KiB, just above the current measured 20.6 KiB and 8.5 KiB assets, so the advisory report can keep checking future growth.

## [Unreleased] - Place notes and photos in the globe's Here panel

- **Here panel:** Shows the stop card for the place Santa is over: a sourced cultural note with its source link, and on wider screens a Wikimedia photo with author and license credit. Cards are matched by the route stop's `candidate_id`.
- **Stop cards API:** `GET /api/stop-cards` serves the cards from `content/stop-cards.json`. Production serves only owner-approved cards; development and the demo also serve drafts.
- **Weather in development:** `/api/weather` calls the provider directly outside production, so the demo shows weather. Production keeps the bounded, route-only path.
- **Tests:** The weather window test follows `FLIGHT_WINDOW_MS` instead of a fixed 26 hours.

## [Unreleased] - Weather in the globe's Here panel

- **Weather:** The globe's Here panel shows current conditions where Santa is, from `/api/weather`, with the Open-Meteo credit its CC BY 4.0 licence requires. Fahrenheit for US-style browser regions, Celsius elsewhere. Requests wait 1.5 seconds on a stop and prefetch the next stop, so fast replays don't spend the provider's rate limit.
- **First leg:** On the leg out of the North Pole, the globe panels now say Santa just left the North Pole, instead of showing the finished-journey card.

## [Unreleased] - Admin passkey setup and sign-in screens

- **Sign-in:** The admin sign-in screen offers a passkey first, the password until a passkey exists, and a recovery code as the way back in. If no passkey is set up, a passkey attempt switches to the password form and says why. Throttled attempts show the wait time.
- **Sign-in security panel:** The dashboard lists registered passkeys and the recovery codes left, adds a passkey on this device, removes a passkey (never the last one) and replaces the recovery codes, asking for confirmation before destructive steps.
- **Recovery codes:** New codes are shown once, with copy and download buttons. The panel stays open until the owner ticks that they have saved them. After the first passkey, password sessions end, so the panel sends the owner back to sign in with the passkey.
- **Recovery sessions:** A session that signed in with one recovery code is asked for a second code before it can change passkeys, as the API requires.
- **Client:** `lib/admin-passkey-client.ts` wraps the passkey API with `@simplewebauthn/browser` 14 and the CSRF header, and turns failures into messages fit to show. Unit tests cover code trimming, throttling messages, network failures, response filtering and the second-code check.
- **Race and hydration safety:** The sign-in method links are disabled while a sign-in is in flight, and the passkey fallback uses the method the attempt started with. Setup waits until the passkey list has loaded, and whether a registration was the first comes from the server returning recovery codes. Passkey support is checked after mount, so server and client renders match.
- **Field isolation:** The password and recovery-code fields are separate form instances, so a typed password never carries into the recovery-code field.
- **Single-use codes and errors:** The second-code form blocks a repeat submit while a code is being checked. After a failed change, the list reloads quietly, so the change's own error stays on screen.
- **Recovery code download:** The .txt download attaches its link to the page and frees the file URL a second later, so Firefox and Safari save it too.
- **Docs:** Corrects the auth-state storage key in `docs/ADMIN_PASSKEY_AUTH.md` to `admin-auth/state.json`.

## [Unreleased] - Admin passkeys and recovery (#295)

- **WebAuthn owner authentication:** Adds passkey registration and login ceremonies, one-time recovery codes stored as hashes, and disables existing password sessions after a passkey is registered.
- **Session safety:** Makes signed admin sessions persisted, expiring, and revocable; adds session listing/revocation, double-submit CSRF checks for cookie mutations, shared login throttling, and bounded auth audit records. Recovery sessions need a second code before passkey or session management; logout remains available to revoke a valid session and clear cookies.
- **Authentication edge cases:** Revokes legacy and current password sessions atomically during first passkey setup, writes successful-login audit events with session creation in one state update, rejects signature-counter regressions including a reset to zero, returns accurate recovery, registration conflict, session-storage, and missing trusted-IP statuses, preserves retryable cookies if logout revocation fails, handles failed revocation after a late login lockout, applies a separate 30-request/15-minute challenge-issuance limit, and keeps throttle initialization and post-login checks safe for production builds and simpler to review.
- **Failure handling:** Keeps CSRF rejection at 403 if audit storage fails, treats only `EEXIST` as local lock contention so permission errors surface immediately, and splits the recovery error handler to keep the route reviewable.
- **API and E2E contracts:** Groups throttle inputs into named objects and updates Playwright API writes to send the double-submit token with the configured public test origin.
- **Documentation and tests:** Documents API and origin/RP-ID configuration; tests registration, authentication, one-time recovery, recovery step-up, session revocation, CSRF, and throttling.
- **Admin screens:** The emergency switches and route simulator send the `X-CSRF-Token` header (read from the `admin_csrf` cookie) on their changes, through a shared `adminCsrfHeaders()` helper.
- **Production config:** The deploy job sets `ADMIN_WEBAUTHN_RP_ID` and `ADMIN_WEBAUTHN_ORIGIN` for santa.weatherboysuper.com and `tools/configure-webauthn.mjs` adds them to the Worker vars for that deploy only, so passkeys work in production while local and preview runs keep using their own request host.

## [Unreleased] - Version IDs sort in creation order

- **Snapshots:** Version IDs created in the same millisecond now carry a zero-padded sequence after the timestamp, so they always sort in creation order. Before this, the random suffix decided which one counted as newer: rollback could select the wrong previous version, and a #539 test failed intermittently on `main`.
- **Tests:** Adds a fake-clock test that IDs made within one millisecond sort in creation order.

## [Unreleased] - Route draft autosave and restore points (#296)

- **Draft isolation:** Adds authenticated route draft autosave APIs backed by a separate immutable version dataset, with `If-Match` protection, a 5 MB/100-level data limit, and validation feedback for incomplete edits.
- **Named revisions:** Adds named restore point listing, comparison, and restore into a new draft version without changing the active published route. Revision creation rejects unavailable draft content instead of pinning a broken restore point.
- **Documentation and tests:** Documents the admin API contract and covers autosave isolation, concurrent and stale writes, bounded request bodies, comparison, restore, corrupt revision data, and invalid-draft feedback. Filesystem lock failures now stop writes instead of proceeding without serialization.

## [Unreleased] - Fill sourced stop-card null notes

- **Coverage:** Adds 46 original, source-backed cultural notes across the existing 307 cards, reducing null notes from 97 to 51.
- **Priority:** Covers Christmas Eve at the Vatican, city festivals, foodways, music, crafts and seasonal customs across country capitals and major cities.
- **Review:** Keeps unsupported places null; all cards remain in draft status and retain their existing Commons photo metadata.

## [Unreleased] - Representative city stop cards batch 3

- **Candidate coverage:** Adds 114 verified draft cards from the next city-tier candidates, keyed by stable generator place IDs.
- **Research quality:** Adds 37 original, source-linked cultural notes and 104 permissively licensed, attributed photos; 77 cards remain without a sourced note.
- **Entity matching:** Includes only candidates matched to an English Wikidata entity within 40 km; 11 candidates remain unresolved.

## [Unreleased] - Validated route snapshot release controls (#302)

- **Route validation:** Adds a read-only validator for stored route versions, with season, schema, SHA-256 checksum, coordinate, duplicate-name, and schedule checks.
- **Activation and rollback:** Adds authenticated APIs guarded by `If-Match`; successful pointer changes keep the actor, reason, previous version, checksum, and timestamp in the same atomic active-pointer write.
- **Docs and tests:** Documents the operator API and tests route validation, checksum stability, activation audit history, and rollback.

## [Unreleased] - Representative city stop cards batch 2

- **Candidate coverage:** Adds 93 verified draft cards from the next country and territory candidates, keyed by stable generator place IDs.
- **Research quality:** Adds 80 original, source-linked cultural notes and 83 permissively licensed, fully attributed photos; 13 cards remain without a sourced note.
- **Entity matching:** Leaves seven candidates unresolved where the research tool could not verify a matching Wikidata entity by exact English label and location.

## [Unreleased] - Weather cron Worker no longer bundles Next.js (#542)

- **Weather:** `lib/weather.ts` builds responses with the standard `Response.json` instead of `NextResponse`. The weather cron Worker imports this module, and `next/server` pulled Next's Node-only code (`__dirname`) into its bundle, so Cloudflare rejected the upload. The cron bundle drops from 242 KiB to 35 KiB. The `/api/weather` responses are unchanged.

## [Unreleased] - Fix weather cron deploy order (#542)

- **Deploy:** Deploys the weather cron Worker before the vinext app build. Wrangler refuses to deploy while the build's `.cloudflare/output` exists, which failed the first deploy after #545 before the app Worker was updated.

## [Unreleased] - Bounded weather provider calls (#542)

- **Scheduled weather refresh:** Adds a 15-minute Worker cron that runs from 30 minutes before takeoff through the 26-hour flight and replay window. It reads the active route, fetches upcoming and current stop weather in batches of at most 50 cells, and stores results in shared KV for 30 minutes.
- **Global provider limit:** `/api/weather` checks shared KV first. Both cron and request-time provider calls pass through one Durable Object budget capped at 900 per UTC day and 300 per minute. Missing data returns `null` when the budget or bindings are unavailable.
- **Emergency switch and setup:** `WEATHER_ENABLED=false` disables both cron refresh and the endpoint. The launch runbook documents KV provisioning and the GitHub repository variable required before deployment.
## [Unreleased] - Representative city stop cards batch 1

- **Candidate coverage:** Adds draft cards for the top 100 country or territory candidates by population, keyed to stable generator place IDs.
- **Research quality:** Adds original, source-linked cultural notes and permissively licensed landscape photos where matching attribution metadata is available; unsupported notes remain null.
- **Research matching:** Audits Wikidata entities against candidate coordinates and retains only supported source and photo metadata.
- **Topic uniqueness:** Keeps country/topic duplicates subject to the per-card exemption rule.

## [Unreleased] - Source-backed stop card contract (#260)

- **Card schema:** Defines stable place IDs, concise sourced notes, unique topic keys, review status, and fully attributed permissive-license photos.
- **Validation:** Adds CI checks for missing sources, repeated place IDs or topics, near-duplicate notes, and unlicensed or unattributed photos.
- **Research tooling:** Adds a cached, rate-limited research script for Wikidata entities, Wikipedia summaries, and Wikimedia Commons image license metadata.

## [Unreleased] - Advent fallback library and takedown lock (#270, #421)

- Added a day-specific fallback activity for all 24 Advent dates using the existing typed activity modules. The fallback flag is on by default and in the Cloudflare Worker config; authenticated previews expose fallback payloads only for unlocked days.
- Made flag parsing case-insensitive and kept preview output aligned with whether the fallback flag is enabled.
- Documented the exceptional takedown procedure in launch readiness and clarified the API contract for live, preview, and archive reads.
- Added tests for every day's fallback and for hiding a past takedown-locked day from live, preview, and archive reads.

## [Unreleased] - Route freeze moved to Dec 5 (#321)

- **Freeze gates:** Records the owner's 2026-11-26 decision to move the route freeze from Nov 25 to Dec 5, 18:00 UTC. The other gates are unchanged.
- **Launch readiness:** Moves route approval and activation in the dates table to the Dec 5 freeze.

## [Unreleased] - Current stop weather API (#320)

- **Weather endpoint:** Adds `GET /api/weather?lat={latitude}&lon={longitude}` with Celsius and Fahrenheit temperatures, the provider's numeric weather code, and a short label.
- **Caching and failure handling:** Rounds coordinates to a 0.25 degree grid, caches at the edge for 12 minutes, times out provider calls, and returns `null` when weather is unavailable.
- **Provider terms:** Uses Open-Meteo. Its no-key free endpoint permits non-commercial use within published rate limits; weather data is CC BY 4.0 and requires attribution. Commercial use needs a paid plan. See https://open-meteo.com/en/terms.

## [Unreleased] - Environment-aware seasonal configuration (#301)

- **Corruption handling:** Flags invalid JSON, schema-invalid data, and environment mismatches in admin reads and previews; runtime reads use safe defaults, normal writes refuse corrupt data, and an explicit ETag-guarded repair preserves the original bytes under a backup key.
- **Bounded request bodies:** Caps streamed preview and update bodies at 8 KiB regardless of `Content-Length`.
- **Typed flags:** Promotes the feature registry from scaffold-only metadata to strict, typed configuration and includes the effective seasonal config in canonical immutable snapshots.
- **Environment controls:** Adds separate development, preview, and production flag overrides with compare-and-set writes, operator reasons, audit history, and per-flag expiry. Unknown persisted flags fall back to registry defaults; expired flags stop applying.
- **Preview API:** Adds a non-mutating preview for a chosen UTC time and candidate overrides, including derived mode, effective flags, and the active route snapshot ID.
- **Docs and tests:** Documents the configuration API and adds tests for environment isolation, unknown keys, expiration, audit records, and stale writes.

## [Unreleased] - Launch-day emergency controls API (#303)

- **Emergency switches:** Adds audited, compare-and-set controls for no-map mode, simplified tracker mode, and weather/soundscape kills. Updates require an operator reason and retain the prior and next values.
- **Runtime contract:** Adds a safe public projection at `GET /api/runtime-controls`; malformed stored controls fail closed to no-map, simplified mode, and disabled optional features.
- **Docs and tests:** Documents the admin and runtime API contracts and tests defaults, fail-safe parsing, audit history, and stale-write rejection.

## [Unreleased] - Cross-browser readiness matrix (#324)

- **Opt-in Playwright profiles:** Adds open and closed fixture runs for Firefox and WebKit desktop, iPhone 13, Pixel 5, and iPad emulation, a 3840x2160 desktop viewport, and a 740x360 landscape phone viewport. The default project set stays unchanged.
- **Evidence:** Adds scratch screenshot capture and a QA report with reproducible findings, rerun commands, and owner-run device and screen-reader checks.

## [Unreleased] - Season modes and expiring overrides (issue #236)

- **Season modes:** Adds a pure UTC-derived annual mode for off-season, preparation, Advent, flight, and post-season, sharing schedule boundaries with the existing feature gates without changing public access behavior.
- **Admin override:** Adds a single-owner admin API to set and clear audited mode overrides with compare-and-set writes, required reasons, and a hard 48-hour expiry limit. Expired overrides are ignored and reported.
- **Docs and tests:** Describes the mode schedule and emergency-switch relationship, with tests for each UTC boundary, expiry behavior, auth, validation, audit records, and storage conflicts.

## [Unreleased] - Journey statistics and replay (#257, #259)

- **Route engine:** Adds deterministic distance, stop, country, time zone, flight-time, and speed statistics. Presents now follow a smooth flight-and-dwell schedule from zero to the documented 7 billion playful estimate, allocated across route UTC-offset bands using the complete candidate pool as a population proxy.
- **Replay:** Adds injected-clock play, pause, seek, speed, and reset controls. Replay owns copies of its route, stop metadata, and candidate-pool snapshot and returns the same state and statistics as live calculations for the same journey instant.
- **Package exports:** Exposes the stats and replay APIs from the route-engine root and dedicated ./stats and ./replay entry points.
- **Docs and tests:** Adds docs/JOURNEY_STATS.md and boundary, parity, determinism, localization, speed, and sampled monotonicity tests.

## [Unreleased] — Authoritative tracker state and map fallback (#251, #253)

- **Route snapshot metadata:** `GET /api/route` now returns an additive SHA-256 content version alongside the unchanged `route_nodes` field. `GET /api/time` provides a separate dynamic server timestamp with `Cache-Control: no-store`.
- **Journey timing:** Adds exact arrival, departure, first-stop, last-stop, shared timestamp, and single-stop boundary coverage. Exports request midpoint clock sync and per-route progress guard helpers for the tracker client.
- **Map adapter:** Makes OpenLayers teardown idempotent and ignores mount calls after teardown. Adds reusable contract tests for the fake and OpenLayers adapters, including provider failures and text fallback state.
- **Docs and tests:** Documents the additive route fields and helper integration point; tests cover clock offset, route-version resets, fallback behavior, and map lifecycle.

## [Unreleased] — Activity save contract (PR #420, issue #266)

- **Activity SDK:** Defines renderer-independent load, loaded, start, pause, resume, reset, complete, error, exit, score, and achievement events with lifecycle transition validation.
- **Breaking lifecycle contract:** Adds the `exited` state and expands the default transition graph. `canTransition` now throws `ActivityLifecycleError` for malformed graphs or unknown runtime states instead of returning `false`. Consumers persisting lifecycle state separately must handle the new state and review the changed transitions; save envelopes do not version lifecycle state.
- **Package exports:** Adds explicit `./lifecycle` and `./save` entry points and named root exports so consumers can import these contracts independently.
- **Saves:** Adds activity-specific versioned save envelopes and consecutive migration steps; missing, ambiguous, invalid, and downgrade paths fail explicitly.
- **Migration handlers:** Rejects async functions, generators, and bound functions at registry validation so unused steps also uphold the synchronous migration contract.
- **Runtime validation:** Rejects sparse transition lists, inherited/accessor lifecycle fields, and invalid lifecycle states with stable SDK errors, while preserving support for legacy graphs that omit exited transitions. Save validation accepts plain objects and arrays across JavaScript realms, limits JSON nesting to 100 levels, and rejects unknown migration keys.
- **Docs and tests:** Documents integration for DOM, canvas, and optional WebGL renderers and tests lifecycle events, progress events, and migration behavior.

## [PR #419] - 2026-10-12 - feat(advent): add trusted unlock preview and archive access (issue #269)

- **Unlocks:** Public Advent reads use the server clock, with explicit clock injection available to deterministic tests.
- **Preview:** Adds an authenticated, read-only admin preview endpoint at `/api/admin/advent/preview?at=...`; preview time is never written to calendar data or used by public routes.
- **Archive:** Adds `/api/advent/archive/:day` for activities whose scheduled unlock has passed, so they remain playable after the live season changes.
- **Tests:** Covers UTC boundary equality, preview isolation, and archive access rules.
- **Docs:** Documents the clock, preview, and archive contracts in `docs/ADVENT_CALENDAR_API.md`.

## [Unreleased] - Security automation (#316)

- **Code scanning:** Uses the repository's existing GitHub default setup for weekly and pull-request analysis of JavaScript/TypeScript, Python, and GitHub Actions.
- **Dependency review:** Checks pull-request dependency changes and blocks new moderate-or-higher vulnerabilities across runtime, development, and unknown scopes. Existing Dependabot updates continue to supply lockfile changes for review. Adds weekly grouped minor and patch updates for GitHub Actions used by workflows.
- **Workflow hardening:** Pins dependency-review, checkout, and attestation actions to verified commit SHAs. Removes unused permissions, scopes release write access to its job, and disables persisted checkout credentials.
- **Reliability:** Prevents pushes from cancelling scheduled CodeQL scans, adds workflow concurrency and time limits, sanitizes release tags in archive filenames, and prevents release reruns from overwriting attested assets.
- **Secrets:** Records that secret scanning and push protection are already enabled in GitHub repository settings.
- **Release provenance:** Adds a source archive to each published GitHub release and attaches a signed GitHub artifact attestation for verification with the GitHub CLI.
- **Docs:** Documents the automated checks, repository settings, and release verification command in docs/SECURITY_AND_SUPPLY_CHAIN.md.

## [Unreleased] — CI: add OCR pull request reviews

- **Review:** Adds automated Muse Spark reviews with inline findings, a sticky digest, and a manual /ocr trigger.
- **Setup:** Uses the OpenCode Go Responses endpoint and skips with a clear notice until the repository Actions secret OPENCODE_API_KEY is configured.
- **Merge feedback:** Reports review findings and failures as a check; the existing branch ruleset continues to require review-thread resolution while this reviewer is evaluated.

## [PR #] - 2026-08-28 - feat(ui): add Storybook design baseline

- **Issue:** Closes #216, establishing the first shared UI baseline for the Christmas 2026 redesign.
- **Tokens:** Adds color, typography, spacing, layer, motion, focus, radius, and seasonal-state tokens, including CSS overrides for reduced motion and high contrast.
- **Stories:** Adds Button variants and a seasonal token gallery with mobile, high-contrast, and reduced-motion toolbar states.
- **Checks:** Adds Storybook build, axe accessibility, and per-story PNG screenshot checks to the workspace CI job.
- **Docs:** Adds `docs/UI_STORYBOOK.md` with local and CI-style commands.

## [Unreleased] — Shared public contracts (#211)

## [PR #373] - 2026-08-28 - feat(ui): add Storybook design baseline

- **Issue:** Closes #216, establishing the first shared UI baseline for the Christmas 2026 redesign.
- **Tokens:** Adds color, typography, spacing, layer, motion, focus, radius, and seasonal-state tokens, including CSS overrides for reduced motion and high contrast.
- **Stories:** Adds Button variants and a seasonal token gallery with mobile, high-contrast, and reduced-motion toolbar states.
- **Checks:** Adds Storybook build, axe accessibility, and per-story PNG screenshot checks to the workspace CI job.
- **Docs:** Adds `docs/UI_STORYBOOK.md` with local and CI-style commands.

- Added validated public ID schemas and constructors for locations, publications, snapshots, and activities.
- Added versioned route and snapshot contracts with publication metadata, checksums, timestamps, and typed version errors.
- Added deterministic snapshot metadata and consumed the fixture from the web contract test.
- Breaking contract change: snapshots now require `snapshotId`, `author`, and `validationReport`; old snapshot payloads must be republished with the current schema version.

## [Unreleased] — Flask retirement #221

## [Unreleased] — Migration fixtures #218

- Added shared Zod schemas and deeply frozen fixtures for all 185 nodes in the 2025 route and all 24 Advent days.
- The migration schema records two source exceptions without rewriting the fixture: unwrapped longitudes up to 360 degrees and legacy IDs containing repeated underscores. Runtime normalization still applies the canonical coordinate and ID rules.
- Published SHA-256 values in the fixture module make accidental source drift visible in tests. Legacy Advent payloads stay intentionally open-ended because the copied source uses different shapes by content type; a later content contract can tighten those fields without rewriting this provenance fixture.
- Removed the Next.js resolver's fallback to retired Flask data, so the new runtime has one route and Advent data source.
- Removed the remaining Next.js trial-route fallback to `src/static/data`; trial data now stays under the new app data directory.

### Foundation — retire Flask runtime after parity acceptance

**Implements audit** https://plans.weatherboysuper.com/santa-tracker-flask-audit-217/ (inventory at 41c96a6) and issue #221 / tracker #199 / ADR 0001.

#### Added

## [PR #346] - 2026-08-25 - fix(public): harden Next.js public surfaces

- **Security:** Replaced Advent client-side `innerHTML` rendering with server-rendered React elements, so calendar data is escaped before it reaches the DOM.
- **Consistency:** Unified the Advent feature flag and countdown behavior through shared helpers/components; moved Leaflet CSS to the tracker surface only.
- **Reliability:** Made Advent and route status metadata reads asynchronous, made the health endpoint explicitly dynamic, and derived legacy `/index` redirects from the incoming request origin.
- **Offline behavior:** Added cache-first handling for OpenStreetMap tiles and normalized `/api/route` cache keys in the service worker.
- **Public API exposure review:** `/api/route`, `/api/health`, and `/api/advent/*` are intentionally unauthenticated public endpoints. They expose route/health data and feature-gated Advent metadata only; no admin mutation or secret-bearing data is exposed. The Advent API withholds locked payloads server-side. See `docs/API.md`.
- **Evidence:** Typecheck ✓, lint ✓, 35 workspace tests ✓, production Next.js build ✓, service-worker syntax check ✓.

## [PR #370] - 2026-08-27 - feat(foundation): add local stack bootstrap

- **Issue:** Fixes #219, the one-command local developer bootstrap.
- **Bootstrap:** Adds `pnpm bootstrap`, which checks Node.js, pnpm, and Docker Compose, starts PostgreSQL 16 with
  `docker-compose.yml`, waits for database readiness, and starts the Next.js dev server. `--check --skip-docker`
  supports CI and toolchain-only checks.
- **CI:** Adds explicit Linux bootstrap coverage that starts the compose PostgreSQL service and waits for readiness,
  alongside the Windows prerequisite-path job. macOS is not included in the CI matrix.
- **Docs and tests:** Documents Windows, macOS, Linux, and CI usage and tests the help and prerequisite paths.

## [PR #350] - 2026-08-21 - feat(foundation): scaffold Next.js pnpm workspace

- pnpm workspace (`pnpm-workspace.yaml`, root `package.json` workspaces) with `apps/web` (Next.js 15 App Router, TypeScript, Tailwind, `output: standalone`) and packages `config`, `contracts`, `route-engine`, `database`, `ui`, `activity-sdk`, `test-fixtures` per ADR dependency rules.
- TypeScript domain ports: `apps/web/src/lib/locations.ts`, `advent.ts`, `route-sim.ts`, `auth.ts`, `config.ts` + pure `packages/route-engine` and `packages/contracts` (Zod). No `itsdangerous` password fallback — JWT HS256 24h only.
- Public pages: `/` (home), `/tracker`, `/advent` (gated by `ADVENT_ENABLED`), `GET /index` → 301 `/tracker` (archive disposition), `/offline` + `public/sw.js` (fixed cache list, no `/index.html` split), `public/offline.html` compat.
- Protected admin: `/admin`, `/admin/route-simulator` (client login → JWT → cookie `admin_token`, middleware verifies HS256, `x-admin-auth` header, no page shell without token). Legacy `/admin/route-simulator-legacy` → 404 (Retire).
- Public APIs: `GET /api/advent/manifest`, `GET /api/advent/day/:day` (403 metadata when locked, server-authoritative), `GET /api/health`.
- Admin APIs (Bearer JWT, all under `requireAdminAuth`): `POST /api/admin/login`, `GET/POST /api/admin/locations`, `PUT/DELETE /api/admin/locations/:id`, `POST /api/admin/locations/validate`, `POST /api/admin/locations/import`, `GET /api/admin/route/status`, `POST /api/admin/route/precompute` (validation), `POST /api/admin/route/simulate`, `GET/POST/DELETE /api/admin/route/trial`, `POST /api/admin/route/trial/apply`, `POST /api/admin/route/trial/simulate`, `GET /api/admin/backup/export`, `GET /api/admin/advent/days`, `GET/PUT /api/admin/advent/day/:day`, `POST /api/admin/advent/day/:day/toggle-unlock`, `POST /api/admin/advent/validate`, `GET /api/admin/advent/export`, `POST /api/admin/advent/import`.
- Deployment: `Dockerfile` (standalone), updated `deploy-on-release.yml` / `first-deploy.yml` to Node (no venv/pip), `docs/DEPLOY.md` rewritten for `node server.js` + `/api/health` probe.
- Data: atomic writes (`.tmp` → `rename`) + versioned `.history/` snapshots (last 5) for both route and advent, rollback via activating previous snapshot. `apps/web/data/` + `public/data/` + fallback to legacy `src/static/data/` (no competing `Route Data/` reads). `archive/route-data-2025-12-20/` snapshot, `archive/offline-flask-legacy.html`, `archive/flask-legacy/` (app.py, config.py, utils, requirements, pyproject).
- Security fixes: removed `ADMIN_PASSWORD` bearer fallback, admin page boundary now protected in `middleware.ts` (not just API decorator), config fail-closed in production (`packages/config`), `SECRET_KEY` placeholder detection retained.
- PWA: `POST /sw.js` uses `/offline` and `/data/santa_route.json` (not stale `/src/static/...`), CDN `isExternalUrl` kept, cache version `next-v1`.
- Workspace CI: `testing.yml` → archive-only Python compatibility matrix; `workspace.yml` → Node + pnpm + typecheck + lint + build + vitest; `linting.yml` → tsc + eslint + stylelint plus archive-only Python lint. `DEPLOYMENT.md` archived.
- Tests: `apps/web/src/lib/__tests__/parity.test.ts` (13 parity checks: normalization, validation, simulation sort, advent unlock, JWT vs password fallback, no-Flask).

#### Changed

- `next.config.ts`: `standalone` (Linux), `transpilePackages`, redirects for `/index` + `/index.html`, rewrites for `/static/data/*` compat.
- `.env.example`: Node keys (`ADMIN_PASSWORD`, `SECRET_KEY`, `ADVENT_ENABLED`).
- `.gitignore`: Node/Next ignores + `.history/` + trial files.
- `README.md`, `CONTRIBUTING.md`: Node/pnpm instructions.

#### Retired

- Flask runtime: `src/app.py`, `config.py`, `src/utils/locations.py`, `src/utils/advent.py`, `src/utils/tracker.py`, `src/logging_config.py`, `requirements.txt`, `requirements-dev.txt`, `pyproject.toml`, `.coveragerc`, `.flake8`, root `sw.js` + `offline.html` (now in `apps/web/public`), `tools/route-editor` remains but not deployed (Replace disposition), undocumented `/api/santa/*` not ported.

#### Migration notes

- `SEC
RET_KEY` must be ≥16 chars; set via `PROD_DOTENV` on VPS (`.env` mode 600).
- After deploy, verify `GET /api/health` and `current` symlink ownership per `DEPLOY.md`.
- Historical `Route Data/` remains under `archive/` for provenance; new runtime does not read it.

## [Unreleased] - Localization-ready boundaries (#220)

- Added typed localization with English fallback and visible missing-key behavior.
- Routed public UI messages through the localization layer.
- Added localized content contracts and tests. See `docs/LOCALIZATION.md`.

## [PR #368] - 2026-08-27 - feat(migrations): establish postgres migration workflow

- **Database:** Adds the initial Drizzle SQL migration and metadata for the publications, locations, and audit events tables.
- **Workflow:** Adds a reusable migration runner, an isolated PostgreSQL integration test, and a PostgreSQL 16 CI service. The test applies migrations to an empty database and runs it a second time to verify repeatability.
- **Documentation:** Documents local migration commands and the transactional failure and rollback behavior used for production migrations.
# Unreleased

- Added typed activity SDK helpers for keyboard, pointer, and touch input normalization, opt-in audio preferences, reduced-sensory support, and identity-free completion and failure telemetry.
