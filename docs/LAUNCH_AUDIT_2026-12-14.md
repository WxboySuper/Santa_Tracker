# Christmas 2026 launch audit, Dec 14

This read-only audit checked the deployed code path, the deploy workflow and its GitHub Actions logs, open issues labeled `scope: launch-blocker`, and public GET responses. It did not read or write production R2. No issue was closed or relabeled.

**Update, same day:** the route findings below are superseded. The owner approved the 652-stop route on 2026-12-03. PR [#574](https://github.com/WxboySuper/Santa_Tracker/pull/574) merged and the route was activated on 2026-12-14 at 14:53 UTC (`santa-route` version `2026-12-14T14-53-05-184Z-ubaf9rwt`, deploy run `49314179652`). The previous 2025 snapshot fails validation, so admin rollback to it is refused.

## Route from PR #529

PR [#529](https://github.com/WxboySuper/Santa_Tracker/pull/529) merged on Dec 3. Its draft file, `docs/planning/route-2026-draft/route.json`, contains 654 nodes: 652 `DELIVERY` nodes, one `START`, and one `END`.

The production loader in `apps/web/src/lib/locations.ts` reads the active `santa-route` snapshot through the configured R2 snapshot store. The deploy workflow publishes `apps/web/data/santa_route.json` to R2. If an active pointer exists, the normal publish step preserves it, so activation takes the manual `activate_dataset=santa-route` workflow input, which activates the checked-in app data. When this audit was first written that file held 185 nodes; PR #574 replaced it with the approved route.

**Finding (resolved):** PR #529 alone did not make the route live. The activation recorded above did. Public `GET /api/route` and `/tracker` returned 404 during this audit because the season was closed, so the audit did not read the pointer from the public site.

## Weather cron Worker and issue #542

The workflow `.github/workflows/deploy-cloudflare-workers.yml` configures the `WEATHER_CACHE_NAMESPACE_ID` binding and deploys `apps/web/weather-cron.wrangler.toml` before the application Worker. The Dec 14 successful run [49295293840](https://github.com/WxboySuper/Santa_Tracker/actions/runs/49295293840) logged:

- `Deploy weather cron Worker` succeeded.
- Wrangler uploaded `santa-weather-cron`, deployed its `*/15 * * * *` trigger, and reported version `0e3d0640-3206-4f29-a335-8958353eaf7c`.
- Wrangler reported the `WEATHER_CACHE` KV binding and `WEATHER_FALLBACK_BUDGET` Durable Object binding.
- The workflow then deployed `santa-tracker` and passed its production smoke test.

Earlier runs for the first provider-call implementation and the first cron deployment failed at deployment steps. The later run shows the current workflow successfully deployed both Workers.

**Finding:** the cron Worker is deployed and its schedule and bindings are configured. Its data feed is not yet verified. The worker's code only performs provider work from Dec 24 09:30 UTC through Dec 25 12:00 UTC, so the first scheduled feed is still in the future. No production cron invocation or KV value was checked. Issue #542 should remain open until the owner observes scheduled invocations, KV results, and bounded provider-call behavior during the launch window.

## Open launch blockers

The issue labels are not a reliable completion signal by themselves. This audit compared the open issues with merged code, tests, docs, and the evidence above. Recommendations below do not change issue state.

### Merged work appears to satisfy the implementation or documentation scope

These issues remain open, but their named implementation is present in merged code or docs. The owner should confirm acceptance evidence and close only after that review:

| Issue | Evidence and remaining owner check |
| --- | --- |
| #309 | CI workflows cover lint, typecheck, tests, dependency review, and builds. Confirm branch protection requires the intended jobs. |
| #302 | Snapshot validation, audited activation, and rollback routes exist. #326 still lacks production recovery evidence. |
| #303 | Emergency controls API and UI support no-map, simplified mode, optional kills, and audit records. Confirm launch operators can reach them. |
| #301 | Typed season configuration and feature flag code is present. Confirm preview and production config for the release. |
| #296 | Route draft revisions and restore points are implemented. Confirm stale-write behavior in the owner workflow. |
| #295 | Passkey authentication and recovery-code flows are implemented. Confirm the launch admin account and recovery path. |
| #270 | Fallback activities are present in the Advent implementation. Confirm the authored fallback inventory meets the issue's quality bar. |
| #252 | The map delivery ADR and vector/raster/text fallback are documented and implemented. Confirm attribution and outage behavior in the final browser review. |
| #251 | Tracker journey state is derived from the timed route and has local coverage. The approved 2026 route was activated on Dec 14. |
| #248 | Injected-clock and accelerated route simulation are present and exercised by local rehearsal. |
| #247 | Deterministic route compilation and audit tooling are present. Confirm the final approved route's audit output. |
| #243 | Antimeridian-safe interpolation and validation are implemented with tests. |
| #242 | Distance, speed, chronology, and timezone validation are present in the route generator and audit. |
| #241 | The pacing-model ADR is in `docs/adr/0006-route-pacing-model.md`. Confirm it records the accepted owner decision. |
| #240 | Canonical route schemas exist in shared contracts and route documentation. |
| #236 | Annual season modes and expiring overrides are implemented. Confirm live production settings. |
| #234 | The accessible navigation shell is implemented. Keep the broader accessibility verification under #324. |
| #421 | PR #540 added an archive takedown veto: `is_unlocked_override: false` blocks both live and archive reads, with tests and launch docs. The open issue predates that change and says archive reads are still schedule-only. Confirm that the owner accepts this policy and that current production has the merged code. |

### Not satisfied, partly satisfied, or awaiting owner evidence

| Issue | Current finding and recommendation |
| --- | --- |
| #542 | Worker deploy and schedule are verified; launch-window feed and call-budget behavior are not. Keep open until those are observed. |
| #328 | Launch-week change controls and final promotion are future operational work. Run them after the owner approves the release candidate. |
| #327 | This PR supplies the operator runbook and audit, but launch access, alert delivery, and operational sign-off remain owner checks. |
| #326 | Local route snapshot rollback and backup restore passed. Application artifact rollback, production R2 recovery, database/media recovery, and flyover restore remain unverified. |
| #324 | The browser matrix and automated checks cover part of the objective. Real iOS/Android device, screen-reader, and owner sign-off evidence is still required. |
| #323 | The Nov local 300-worker profile failed from local dev-server saturation. No production-like soak or edge-capacity result is recorded. Do not test the live host without owner approval. |
| #321 | Freeze-gate policy is documented. The proposed Dec 5 route, Dec 3 feature, and Dec 10 code gates have passed without approval evidence in this repository. The owner should record actual gate outcomes and exceptions. |
| #250 | The approved route is active. The previous 2025 snapshot fails validation, so there is no accepted rollback target; recovery timing is not verified. |
| #249 | The 652-stop route was approved on Dec 3 and activated on Dec 14. Complete source review and accepted thresholds are not evidenced here. |
| #245 | The route generator contains coverage and confidence checks, but this audit did not verify owner-approved Western Hemisphere thresholds and report acceptance. |
| #263 | No final-card completeness report or owner-approved cards for every final route stop was verified. Check the 652-stop route before treating content as complete. |
| #258 | Text and low-performance modes exist. Keyboard, screen-reader, and WCAG acceptance evidence remains part of #324. |

### Open parent trackers

Issues #208, #207, #205, #202, #201, and #198 are open roll-up trackers. Their child issues include both shipped work and open readiness work. Keep them open until the owner has reviewed the child issue evidence and launch status.

## Live GET snapshot

At audit time, read-only requests returned:

| URL | Result |
| --- | --- |
| `/api/health` | 200 |
| `/api/route` | 404 |
| `/tracker` | 404 |

The two tracker 404s match the closed-season gate on Dec 14. They say nothing about which route is active.

## Decisions and evidence the owner still needs

1. Done: the 652-stop route was approved (Dec 3) and activated (Dec 14, version `2026-12-14T14-53-05-184Z-ubaf9rwt`). Record its route audit, and decide how to recover from a bad route while rollback to the 2025 snapshot is refused.
2. On Dec 24, verify the weather cron invokes, writes useful KV results, stays within the provider-call budget, and lets `/api/weather` degrade safely. Disable weather if the feed fails.
3. Record the missed or completed freeze-gate approvals and remaining exceptions.
4. Verify production R2 and Worker recovery with an approved non-live rehearsal environment. The local test does not cover those systems.
5. Verify uptime alert delivery, real-device and screen-reader coverage, load capacity, and final stop-card completeness.
