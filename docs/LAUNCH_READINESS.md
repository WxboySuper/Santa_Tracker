# Launch readiness

What has to be true before Advent opens (Nov 30 00:00 UTC; Day 1 at Dec 1 12:00 UTC) and before the tracker opens (Dec 24, 09:50 UTC). Initial review was on 2026-11-06. Local rehearsal evidence from 2026-11-23 is recorded in [readiness run](qa/readiness-run-2026-11.md). Local evidence does not establish production readiness.

## Evidence update, Nov 23

- **Evidenced locally:** injected-clock season and journey timeline against a temporary fixture; map vector-to-raster-to-text fallback under blocked local browser requests; filesystem-backed emergency switch hide and restore.
- **Failed locally:** the documented 300-worker dev-server load profile exceeded the runner timeout and returned error rates from 53.37% to 100%. This is evidence of local dev-server saturation, not a passing load result.
- **Still open:** a vinext load run using the required application filesystem backend, production R2 recovery, production edge capacity, production rollback and cache purge, and alert delivery. The vinext preview binds local R2 and cannot use the application filesystem backend. See the readiness run for the local snapshot and restore evidence and remaining owner actions.

## Evidence update, Dec 14

- **Passed locally:** `pnpm rehearsal` completed the closed-season, before-takeoff, takeoff, mid-route, final-stop, and after-landing cases. `pnpm exec playwright test e2e/backup-restore.spec.ts --project=open` exported, changed, rolled back, and restored a 185-location route in isolated filesystem fixtures. It did not access production.
- **Still open for #326:** local route snapshot and backup recovery passed. Application artifact rollback, production R2 recovery, database/media recovery, and flyover restore remain unverified. The restore tool rejects flyover backups.
- **Route promotion is not evidenced:** PR #529 contains a draft with 654 nodes, including 652 `DELIVERY` nodes and `START`/`END`. The production route loader reads the active `santa-route` snapshot in R2. The deploy workflow publishes `apps/web/data/santa_route.json`, which currently contains 185 nodes, and leaves an existing active pointer unchanged. A successful ordinary deploy therefore does not promote the 652-stop draft. No public request can inspect the R2 pointer while the tracker is closed. The owner still needs to approve, publish, and activate the intended route snapshot.
- **Weather deploy succeeded, first feed not observed:** the Dec 14 deploy run uploaded `santa-weather-cron`, registered `*/15 * * * *`, and reported its `WEATHER_CACHE` KV binding. The worker only fetches inside the Dec 24 09:30-Dec 25 12:00 UTC window. Its scheduled feed and cached values have not yet been observed.
- **Freeze dates passed without evidence here:** the proposed route, content, feature, and code freeze dates have passed. See [the freeze gates](FREEZE_GATES.md), [Christmas Eve runbook](CHRISTMAS_EVE_RUNBOOK.md), and [Dec 14 launch audit](LAUNCH_AUDIT_2026-12-14.md) for items the owner still needs to verify.

## What already protects launch

Operational procedures: [rollback runbook](ROLLBACK_RUNBOOK.md), [cache purge](CACHE_PURGE.md), and [uptime checks](UPTIME.md).

See [2026 launch freeze gates](FREEZE_GATES.md) for proposed route, content, feature, and code freeze dates, required evidence, approvers, exceptions, and rollback conditions.

- **Season gates.** The tracker and Advent return `404` with `Cache-Control: private, no-store` to visitors outside their windows. Admin sessions bypass. `SEASON_OVERRIDE=open` is local only and is not set in production.
- **Data never changes by accident.** Ordinary pushes publish snapshots to R2 without moving the active pointer. Activation is an explicit manual dispatch (`activate_dataset`) of the deploy workflow. See [DEPLOY.md](DEPLOY.md).
- **Smoke test after every deploy.** `tools/smoke-test.mjs` checks the production host, including an admin login and gated data.
- **Public route API is cached briefly** (`s-maxage=60, stale-while-revalidate=60`), so the tracker's polling is absorbed at the edge.
- **Admin login** is throttled per client IP, body-capped, and sessions expire after 12 hours.

## Emergency switch

Open `/admin` and use the **Emergency switches** panel. Turn on **Hide tracker** or **Hide Advent**, then confirm. Visitors receive the same uncached 404 used outside the feature's season. The admin session can still preview a hidden feature. Turn the switch off to restore the normal season schedule. The switches can never open a feature outside that schedule.

The switches are stored as a standalone key through the configured storage backend. Production uses the `SANTA_SNAPSHOTS` R2 binding; local development uses the filesystem store. This key does not use the route or calendar dataset activation pointer.

The Worker caches the flag read for up to 7 seconds. `/api/route` has a 60-second shared cache lifetime and a 60-second stale-while-revalidate window. A visitor may therefore see an already cached route response for up to 120 seconds after a hide is saved, plus the 7-second Worker flag cache: worst case about 127 seconds. Other gated responses are private and not cached. Verify in a private browser session by requesting `/tracker` and `/api/route`; the page should show the not-found response, and the API should return 404 with `Cache-Control: private, no-store`. The admin preview should remain available.

The Worker keeps the last successfully read, valid flag document in memory per isolate. If a later storage read fails or returns corrupt data, it continues using that last-known-good document, so a saved hide survives a transient storage problem. Failed reads are cached for at most 7 seconds before retrying. On a cold isolate with no valid read yet, or when the key is missing, defaults preserve the regular season schedule; storage trouble on startup never hides a feature by accident. Requests continue using the normal season rules.

## Weather provider controls

The weather cron runs every 15 minutes, but reads the active route and does provider work only from 09:30 UTC on Dec 24 through 12:00 UTC on Dec 25. It refreshes current and upcoming stop cells in groups of at most 50. The endpoint reads shared KV first and only permits fallback calls during that same window. Every Open-Meteo call, from cron or an endpoint fallback, passes through one Durable Object budget capped at 900 calls per UTC day and 300 per minute.

To turn weather off, set `WEATHER_ENABLED=false` in `apps/web/cloudflare.config.ts`, `apps/web/wrangler.toml`, and `apps/web/weather-cron.wrangler.toml`, then deploy both Workers. The endpoint returns `null` and the scheduled worker exits before reading the route or contacting Open-Meteo.

Before the first deployment, the owner must create a Cloudflare KV namespace named `santa-weather-cache` and add its 32-character ID as the GitHub repository variable `WEATHER_CACHE_NAMESPACE_ID`. The deploy workflow validates the variable, injects the binding into the Wrangler configs in its temporary checkout, and deploys the cron Worker before the application Worker. The Durable Object namespace is registered by its migration on that first cron Worker deployment. Do not create or bind production resources from a local Wrangler command.

## Exceptional Advent takedown

Use this procedure when a published day presents a credible safety, privacy, rights, or material factual risk. `is_unlocked_override: false` hides the day from live, admin preview, and archive reads. Do not add a separate archive control or delete the schedule and payload as the first response.

1. Record the day, affected content, reason, reporter or source, and time in the incident log.
2. In the authenticated Advent admin workflow, set that day's `is_unlocked_override` to `false` and save it. Record the reason as an archive takedown. The admin label should make clear that this existing lock also hides archive reads.
3. As an anonymous visitor, verify `/api/advent/day/:day` and `/api/advent/archive/:day` return a locked response with no payload. Also verify the public day page does not show the withdrawn content. For the admin preview check, request `/api/admin/advent/preview?at=<current-or-later-UTC-time>` and confirm the day is locked and omits both `payload` and `fallback_activity`.
4. Record who changed the override, when it changed, the verification evidence, and whether the withdrawal is temporary or permanent. Keep the schedule and payload for review and restoration.
5. For a correction, prepare replacement content and review its sources. Only the owner may approve restoration after a safety, privacy, or rights-based withdrawal. Clear the override after that approval.
6. If the override does not hide all read paths, turn on **Hide Advent** in the [emergency switch](#emergency-switch), then follow the [rollback runbook](ROLLBACK_RUNBOOK.md). Check cache behavior before declaring the takedown complete.

Style disagreement or an unverified complaint alone is not a reason to remove an archive entry. If the risk is plausible, hide the day while the owner reviews the report.

## Open readiness gaps before Dec 24

See the [November 2026 browser and accessibility matrix](qa/browser-matrix-2026-11.md) for automated browser and viewport results, saved screenshots, reproducible failures, and owner-run real-device and screen-reader checks.

1. **Production recovery (gap).** Local snapshot rollback and backup restore passed on Dec 14. Production R2 pointer restore, Worker rollback, application artifact recovery, and database/media recovery have not been rehearsed. Never run remote write commands from a developer workstation.
2. **Production-like rehearsal (gap).** There is no staging environment. The local rehearsal passed, but it does not exercise production bindings. Do not use a throwaway Worker unless the owner approves an isolated Worker and bucket.
3. **Load test (gap).** Run a local or throwaway-Worker load test of `/api/route` and the tracker page at a realistic burst (hundreds of requests per second for a few minutes) to confirm edge caching holds. Do not load-test the production hostname without the owner's approval.
4. **Monitoring rehearsal (gap).** Configure the checks and alert thresholds in [UPTIME.md](UPTIME.md), then verify notifications before launch. Check Cloudflare analytics and Worker error logs once before launch.
5. **Cache purge procedure.** Follow [CACHE_PURGE.md](CACHE_PURGE.md) after a live route or flag change. `/api/route` can remain at the edge for up to 120 seconds; Advent APIs already return `private, no-store`.
6. **Route and content approval (gap).** The owner still needs to review the generated 2026 route (`docs/planning/route-2026-draft/review.html`) and Advent text. After approval, publish and activate the approved route deliberately. Ordinary deploys do not move an existing route pointer.

## Dates and checks

| When | Check |
| --- | --- |
| By Nov 25 | Emergency switch and rollback runbook done and rehearsed. |
| Dec 5, 18:00 UTC | Route freeze: route approved and activated (see [freeze gates](FREEZE_GATES.md)). |
| Nov 29 | Dry run: admin sees `/advent` and every day; visitors still get `404`. Smoke test green. |
| Nov 30 00:00 UTC | Advent window opens. Check `/advent` as a visitor within 10 minutes. |
| Dec 1 12:00 UTC | Day 1 unlocks. Check the door on a phone. |
| Dec 23 | Run the [Christmas Eve operator runbook](CHRISTMAS_EVE_RUNBOOK.md); uptime checks and alert delivery are verified; owner and backup operator are available. |
| Dec 24 09:50 UTC | Tracker window opens (10 minutes before takeoff at 10:00 UTC). Watch `/api/health`, the route API, and the map. |
| Dec 25-Jan 7 | Replay week. Gate closes automatically at Jan 7 00:00 UTC. |

## Owner decisions needed

For local rehearsals and the Dec 14 backup-restore result, see [REHEARSAL.md](REHEARSAL.md) and the [Christmas Eve operator runbook](CHRISTMAS_EVE_RUNBOOK.md).

- Leave or roll back the R2 data rewrite from the accidental local `--remote --activate` test on 2026-11-05 (the live Advent pointer was replaced by the checked-in calendar). The prior versions are kept in R2.
- Approve a throwaway Worker for rehearsal and load tests, or keep everything local.
