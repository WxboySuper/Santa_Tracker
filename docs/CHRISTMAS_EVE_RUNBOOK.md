# Christmas Eve operator runbook

This runbook is for the Dec 23-25, 2026 launch window. Takeoff is Dec 24 at 10:00 UTC. The public tracker opens at 09:50 UTC. Keep the tracker hidden if the route, operator access, or rollback path is uncertain.

This procedure uses the Cloudflare dashboard, the authenticated `/admin` UI, GitHub Actions, and public GET requests. Do not run `wrangler` from a workstation, use `--remote` or `--activate`, or dispatch a production deploy as part of rehearsal. Deploys can change live Worker code and may activate data when manually dispatched with `activate_dataset`.

## Active route

The owner approved the 652-stop route on 2026-12-03. PR #574 merged and the route was activated on **2026-12-14 14:53 UTC**: `santa-route` version `2026-12-14T14-53-05-184Z-ubaf9rwt`, deploy run `49314179652`.

**Admin rollback to the previous snapshot is refused.** The previous 2025 snapshot fails validation, so neither `rollback` nor activating it will work. If the route itself is bad, turn on **Hide tracker** and alert the owner.

## Before the window

### Dec 23, by 18:00 UTC

1. Record the release commit and confirm its required CI checks are green. The code freeze was Dec 10. Any later change needs the approvals and evidence in [the freeze gates](FREEZE_GATES.md).
2. In GitHub Actions, inspect the latest successful `Deploy Cloudflare Workers` run. Confirm the `Deploy weather cron Worker`, `Deploy to Cloudflare Workers`, `Sync Worker secrets`, and `Smoke test deployed Worker` steps succeeded. Do not infer the route pointer from a successful deploy. Normal deploys keep the current R2 active pointer.
3. In `/admin`, confirm that you can sign in and that **Emergency switches** loads. `/admin` has no panel for the emergency controls or route snapshots; both are API only. From a desktop browser, [save the normal control state](#degrade-optional-tracker-features) and confirm `GET /api/runtime-controls` returns every switch `false` with a non-empty `updatedAt`. **Do not skip this:** until a state has been saved, every switch is on and the tracker launches with no map, no weather and no sound. Record the route snapshot version and its validation report from the [snapshot API](ADMIN_SNAPSHOTS.md). Do not activate an unapproved route.
4. Confirm the owner and backup operator can reach the Cloudflare `santa-tracker` and `santa-weather-cron` dashboards, GitHub Actions, and the uptime alerts. A successful health response alone does not prove R2 or route data is healthy.
5. Check monitoring for `/` and `/api/health`. Both should return 200. Leave `/api/route` configured for its pre-open 404 until Dec 24 at 09:50 UTC. Use a 1-minute interval, 10-second timeout, and alert after two consecutive failures. Confirm the primary and backup recipients receive alerts. If delivery was not tested, record it as unverified.
6. Keep the signed route approval, runbook, Cloudflare dashboard, and incident log available to the on-call operators. Record each operator's name and the handoff time.

### Dec 24, before opening

| UTC | Action and expected result |
| --- | --- |
| 09:00 | Check `/api/health` and `/`. Both return 200. Check Cloudflare Worker errors and request/CPU analytics. |
| 09:15 | Confirm the tracker remains hidden before its scheduled window. `GET /tracker` and `GET /api/route` return 404. The API response has `Cache-Control: private, no-store`. |
| 09:30 | Weather cron enters its collection window. In Cloudflare, inspect `santa-weather-cron` logs for scheduled invocations and any KV write or provider errors. No weather feed is verified until these invocations and cached results are observed. |
| 09:40 | Check the active route version from the [snapshot API](ADMIN_SNAPSHOTS.md) is the [approved version](#active-route). Confirm the returned node count, route audit, schedule, and expected landing time. If the pointer is wrong or cannot be read, leave **Hide tracker** on and alert the owner. |
| 09:45 | Begin watching `/api/health`, `/`, and Worker analytics. Prepare the `/api/route` monitor to expect 200 at 09:50. |
| 09:50 | Request `/tracker` and `/api/route` from a private browser. Both should return 200. Check that the route API has the shared-cache policy and returns the expected route. Confirm the tracker shows a valid position, ETA, progress, and next stop. |
| 09:55 | Check the map. Confirm `GET /api/runtime-controls` still shows the saved normal state. If map tiles fail, [turn on `noMap`](#degrade-optional-tracker-features). Confirm the text view shows the current stop, next stop, arrival time, progress and recent stops. |
| 10:00 | Record takeoff. Confirm the route is still advancing and the monitor has not alerted. |

The weather worker is scheduled every 15 minutes. It reads the active route and fetches only during its code window, 09:30 UTC Dec 24 through 12:00 UTC Dec 25. A configured schedule or a successful deployment does not prove the worker fetched data. Check its invocation logs and KV values during the window.

### During the flight and after landing

- Check `/api/health` and `/` every minute. Keep `/api/route` on its open-season expectation through Dec 25. A planned tracker hide is an expected 404; otherwise, a 404 or a 5xx after 09:50 is an alert.
- Watch Cloudflare Worker exceptions, 5xx responses, request volume, CPU, R2 errors, `santa-weather-cron` invocations, KV writes, and provider-budget errors. The health endpoint reports that the Worker answered. It does not report R2 health.
- Record each incident time, affected URL, deployment version, active route version, operator, action, and verification result.
- At the scheduled landing time, confirm completion, final location, and the route end state. Keep monitoring until the tracker closes at Jan 7, 2027 00:00 UTC.

## Exact public checks

Run these read-only GETs from a shell with `curl`:

```sh
curl -sS -o /dev/null -w 'health %{http_code}\n' https://santa.weatherboysuper.com/api/health
curl -sS -o /dev/null -w 'home %{http_code}\n' https://santa.weatherboysuper.com/
curl -sS -D - -o /dev/null -w 'route %{http_code}\n' https://santa.weatherboysuper.com/api/route
curl -sS -o /dev/null -w 'tracker %{http_code}\n' https://santa.weatherboysuper.com/tracker
```

Before 09:50 UTC on Dec 24, `/api/health` and `/` should be 200; `/api/route` and `/tracker` should be 404. From 09:50 UTC while visible, all four should be 200. If the tracker is deliberately hidden, `/tracker` and `/api/route` return 404; the API must use `Cache-Control: private, no-store`. Compare actual status and headers, not just whether the request connected.

## Emergency controls

### Hide the tracker

In `/admin`, open **Emergency switches**, turn on **Hide tracker**, and save. This makes the public tracker routes return 404 while leaving admin preview available. It does not stop the home page or repair a failed Worker. A Worker isolate can retain an earlier flag for up to 7 seconds, and a cached successful `/api/route` response can remain for up to 120 seconds. If immediate removal matters, purge only `https://santa.weatherboysuper.com/api/route` in Cloudflare **Caching** > **Configuration** > **Custom Purge** > **URL**. Then verify `/tracker` and `/api/route` in a private browser. The API must return 404 with `Cache-Control: private, no-store`. Tracker pages that visitors already have open keep running on the route they loaded; hiding only stops new loads.

To restore visibility, first verify code and route data. Turn off **Hide tracker**, then repeat the private-window checks. The season gate still applies.

### Degrade optional tracker features

There is no `/admin` panel for these controls. Sign in at `/admin` on a desktop browser, open the developer console (F12) on that page, and paste this once (Chrome may first ask you to type `allow pasting`):

```js
async function setControls(change, reason) {
  const url = '/api/admin/emergency-controls';
  const { noMap, simplifiedTracker, killedFeatures, updatedAt } = await (await fetch(url, { cache: 'no-store' })).json();
  const csrf = decodeURIComponent(document.cookie.match(/admin_csrf=([^;]+)/)[1]);
  const saved = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'If-Match': JSON.stringify(updatedAt), 'X-CSRF-Token': csrf },
    body: JSON.stringify({ noMap, simplifiedTracker, killedFeatures, ...change, reason }),
  });
  console.log(saved.status, await (await fetch('/api/runtime-controls', { cache: 'no-store' })).json());
}
```

Then run the line you need, with a real reason. A successful save prints `200` and the new public state. A `412` means someone else saved first: run it again.

```js
// Normal state. Save this before launch, and to lift every switch.
await setControls({ noMap: false, simplifiedTracker: false, killedFeatures: { weather: false, soundscape: false } }, 'normal state')
// Map delivery is failing.
await setControls({ noMap: true }, 'map tiles down')
// The richer display is failing.
await setControls({ simplifiedTracker: true }, 'globe crashing')
// Optional features. Always give both values.
await setControls({ killedFeatures: { weather: true, soundscape: false } }, 'weather errors')
```

| Switch | What visitors see |
| --- | --- |
| `noMap` | The text view replaces the globe and map, including immersive and TV modes. It shows the current stop, next stop, arrival time, progress and recent stops. The button back to the map is removed. No map tiles are requested by newly loaded pages. |
| `simplifiedTracker` | The standard view with the flat map and one journey card. No globe, side panels, immersive mode or TV mode. |
| `killedFeatures.weather` | No weather line and no `/api/weather` requests from the tracker. |
| `killedFeatures.soundscape` | No arrival chimes, and the chime button is removed. |

New page loads follow a saved switch at once. Open tracker pages follow within about 30 seconds (a background tab may take about a minute, or catches up when it is shown again), without a reload, and go back when the switch is lifted. A tab opened before the deployment that added this behaviour needs one reload. These controls do not pause Santa or change route timing.

The weather kill disables the optional tracker feature. To stop the cron and provider calls, the owner must set `WEATHER_ENABLED=false` in `apps/web/cloudflare.config.ts`, `apps/web/wrangler.toml`, and `apps/web/weather-cron.wrangler.toml`, then deploy both Workers through the approved workflow. That is a production change, not a local emergency command. Do not run it during this runbook without the release owner's approval.

### Lock an Advent day

For a credible safety, privacy, rights, or factual risk in a published Advent day, set that day's `is_unlocked_override` to `false` through the authenticated Advent admin API (there is no `/admin` panel). Verify the day API, archive API, and public page return locked content with no payload. If any read path still exposes it, turn on **Hide Advent** in **Emergency switches** and use the [rollback runbook](ROLLBACK_RUNBOOK.md).

## Failure response

| What you see | What it means | Action |
| --- | --- | --- |
| `/api/health` is not 200 twice in a row | Worker or request path may be failing. | Check Cloudflare `santa-tracker` errors, current deployment, and analytics. If the Worker broke after a deploy, roll back its code in the Cloudflare dashboard. Then recheck health and public routes. |
| Health is 200, but `/api/route` is 5xx or returns malformed data | The Worker responds, but route storage or route content may be broken. | Turn on **Hide tracker** if admin works. Verify the active R2 route version and validation report. If another validated 2026 snapshot exists, activate it with a reason through the [snapshot API](ADMIN_SNAPSHOTS.md); [rollback to the 2025 snapshot is refused](#active-route). Purge `/api/route` and verify. |
| `/api/route` is 404 after 09:50 and no hide was requested | Tracker is closed, hidden, or the season configuration is wrong. | Check the emergency flag and season window in `/admin`. Keep it hidden until the owner confirms the route and schedule. Do not use `SEASON_OVERRIDE` in production. |
| `/tracker` fails but health and route are healthy | Page code or asset delivery may be broken. | Check Worker and asset errors. If a deploy caused the failure, roll back Worker code. Keep the route hidden if the page cannot present safe current information. |
| Map fails but text information works | Tile or map delivery is down. | [Turn on `noMap`](#degrade-optional-tracker-features) and confirm the current stop, next stop, arrival time and progress remain visible. Keep the journey available in text mode. |
| Weather is missing or provider-budget errors appear | The cron/KV feed or endpoint fallback is failing. | [Kill the optional weather feature](#degrade-optional-tracker-features). Inspect cron logs, KV binding, and budget errors. If provider calls must stop, have the owner deploy `WEATHER_ENABLED=false` to both Workers. |
| Admin or Worker is unavailable | The flag UI may not be usable. | Use the Cloudflare dashboard to roll back a bad Worker deployment first. Do not change R2 pointers from a workstation. If admin stays down, contact the owner and keep monitoring. |

## Rollback boundaries

### Worker code

In Cloudflare, open **Workers & Pages** > `santa-tracker` > **Deployments**. Select the last known good deployment, choose **Rollback**, and confirm. Wait for the new active deployment. Check Worker logs, `/api/health`, `/`, `/api/route`, and `/api/advent/manifest` against [uptime expectations](UPTIME.md). Worker rollback does not restore route or Advent R2 data.

### Route or Advent data

There is no `/admin` panel for this. Through the [snapshot API](ADMIN_SNAPSHOTS.md), validate the selected known-good version, compare its version ID and validation report to the incident log, then activate the validated version with an incident reason. [Rollback to the previous 2025 snapshot is refused](#active-route) because it fails validation. The API requires the latest `If-Match` value and refuses stale writes. For Advent, use its versioned snapshot controls. Do not replace `active.json` by hand unless the owner has explicitly authorized an approved, access-controlled R2 recovery procedure.

After changing a visible route, purge `/api/route`. Keep **Hide tracker** on until the route and page pass the public checks. Purging cache does not change the active R2 pointer. Never choose **Purge Everything** for this incident.

## Local recovery rehearsal, Dec 14

These results are from local development and a temporary filesystem fixture. No Wrangler command, Cloudflare write, production login, or production mutation was used.

- `pnpm rehearsal` passed the closed-season check and the injected-time cases before takeoff, at takeoff, mid-route, final stop, and after landing. Closed season returned 404 for the tracker and route API with `private, no-store`. Open-season cases returned 200 and the expected journey states.
- `pnpm exec playwright test e2e/backup-restore.spec.ts --project=open` passed. It exported the local route, activated a changed snapshot, rolled back to the original version, restored the export into an empty temporary data directory, and compared the restored route. The export had 185 locations.
- The backup restore rehearsal does not cover Cloudflare R2 pointer recovery, a live Worker rollback, database/media restoration, or backups containing flyovers. The local restore utility rejects flyovers. Those steps remain unverified and need the owner's approved recovery environment and review.

## References

- [Launch readiness](LAUNCH_READINESS.md)
- [Freeze gates](FREEZE_GATES.md)
- [Rollback runbook](ROLLBACK_RUNBOOK.md)
- [Emergency controls](EMERGENCY_CONTROLS.md)
- [Cache purge](CACHE_PURGE.md)
- [Uptime checks](UPTIME.md)
- [Local rehearsal kit](REHEARSAL.md)
- [Admin route snapshots](ADMIN_SNAPSHOTS.md)
