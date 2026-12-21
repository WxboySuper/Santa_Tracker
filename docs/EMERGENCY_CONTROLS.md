# Launch-day emergency controls

The admin API provides audited controls for incident response. It cannot change Santa's route, speed, pause state, or clock offset. Existing tracker and Advent hides remain at `/api/admin/feature-flags`.

## Admin API

`GET /api/admin/emergency-controls` reads the state and returns an ETag. `PUT` replaces the full value and requires that ETag in `If-Match`:

```json
{
  "noMap": true,
  "simplifiedTracker": false,
  "killedFeatures": { "weather": true, "soundscape": false },
  "reason": "Map tile provider is unavailable"
}
```

The API requires a signed admin session and a non-empty reason of at most 500 characters. A missing ETag returns 428. A stale ETag returns 412 without writing. Every accepted change records actor, server time, reason, and complete prior and next values.

## Runtime API

`GET /api/runtime-controls` returns only `noMap`, `simplifiedTracker`, `killedFeatures`, and `updatedAt`. It is private/no-store and contains no audit data. Runtime clients should apply these presentation switches without changing route timing or position. If nothing has been saved, this endpoint returns every switch off (normal). If the stored record cannot be read or is malformed, it returns no-map mode, simplified mode, and all optional kills enabled. The owner can restore normal presentation by saving an explicit control state through the authenticated admin API.

The public tracker (`/tracker`) is the runtime client. It renders with the current switches and re-reads them every 30 seconds and when its tab becomes visible; a failed request keeps the last known state. The development route demo ignores them. There is no `/admin` panel: see the [Christmas Eve runbook](CHRISTMAS_EVE_RUNBOOK.md#degrade-optional-tracker-features) for how to save a state and what each switch does.

The snapshot activation API validates a target version before changing the active route pointer. The admin experience should display the validation report and require operator confirmation with an activation reason before sending the request. See [Admin route snapshots](ADMIN_SNAPSHOTS.md).
