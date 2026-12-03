# 2026 route generator

The generator creates a review draft from committed candidate and timezone snapshots. Run these commands
from the repository root.

```sh
pnpm route:generate -- --seed 2026
node tools/route-generator/render-route-maps.mjs
pnpm route:verify
pnpm route:audit
```

The generator writes `route.json`, `review.html`, and `map.html` under
`docs/planning/route-2026-draft`. The PNG renderer uses Playwright Chromium to read that same
route and writes both maps and their checksum manifest. The North America image shows a cropped view
of the world route.

`route:verify` checks the files on disk. `route:audit` also regenerates the deterministic route and review
to catch changes to the candidates, configuration, or generator.

## Sweep and pacing

See [the route specification](planning/route-2026-draft/SWEEP_SPEC.md) for coverage, local-night windows,
and selection limits. The generator uses a 646-stop target with seed 2026. It records arrival and departure
at every delivery and uses the full interval from the previous departure to calculate transit duration
and effective leg speed. A destination whose local window has yet to open never causes a hold: the wait is spread across the
legs before it as slower flying (`absorbHolds`), so no leg records `hold_seconds`. The dwell tier still
measures time spent delivering at the stop.

## Leg reasons and audit

The route records a reason for every leg over 3,000 km. Delivery legs over 4,000 km must name
the mandatory coverage they serve and record that the generator checked other insertion points.
Launch and return have separate polar leg reasons. The review also lists eastward legs and detours
where a stop adds more than 2.5 times the direct path between its neighbors.

## Data and review

`tools/route-generator/data/places.json` contains the populated-place snapshot. `curated.json` contains sourced
Wikidata cultural, nature and special candidates. `country-zones.json` records each country's IANA timezone
allow-list, timezone points and committed UTC offsets for Christmas 2026. The audit checks candidate coordinates
against committed country bounds and verifies timezone-country membership. The refresh scripts are available at
`tools/route-generator/refresh-country-bounds.mjs`, `refresh-curated.mjs` and `refresh-places.mjs`; refresh results
must be checked against the committed country bounds and zone allow-lists.

The admin-1 metadata covers US states and DC, Canadian provinces and territories, and Australian
states and territories. The review lists visited and omitted territories alongside sovereign coverage.

The generated HTML review includes delivery and eligible-candidate totals, the unselected candidate count, stop and
tier totals, country and continent coverage, UTC-offset band counts, uncovered candidate countries, path length,
median/p90/maximum leg speeds, local-arrival min/max and histogram, the share of delivery legs under 300 km, every
eastward leg with its reason, detour flags, the 20 longest legs and the share of the snapshot population estimate
within 500 km of a stop. That population share is a proxy based on the place records, not a gridded world-population
estimate.

`pnpm route:audit` checks the draft schema, endpoints, candidate identity, tier and dwell, local arrival window,
tone vetoes, source and coordinate data, duplicate locations, 20 km separation, travel chronology, speed, return
deadline, eastward reasons and detours. The old route is kept as a test fixture so the audit continues to reject
its eastward legs and geographic detours after the generated draft is replaced.

Promotion is a separate reviewed change. Never use `--remote` or `--activate` for draft work.
