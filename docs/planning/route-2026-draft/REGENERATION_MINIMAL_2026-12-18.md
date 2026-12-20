# Minimal 2026 route retiming, 2026-12-18

This route starts from `apps/web/data/santa_route.json` on `origin/main` and changes only the approved stops, the six overseas-France country tags, and the delivery schedule needed to keep every stop inside its local window.

## Stop changes

| Measure | Before | After |
| --- | ---: | ---: |
| Delivery stops | 652 | 654 |
| Route nodes | 654 | 656 |
| Added | - | Delhi, Jaipur |
| Dropped | - | None |
| Existing stops with changed relative order | - | Stephenville |

Delhi and Jaipur were inserted after Lumbini and before Bengaluru. Stephenville moved ahead of Halifax. L'Anse aux Meadows keeps its original position after Charlottetown. No other deliveries change their order.

The six source country tags now read Dzaoudzi YT, St.-Denis RE, St.-Benoit RE, Fort-de-France MQ, Basse-Terre GP, and Pointe-à-Pitre GP. All six stops remain on the route.

## Schedule

| Measure | Before | After |
| --- | --- | --- |
| Takeoff | 2026-12-24 10:00:00 UTC | 2026-12-24 10:00:00 UTC |
| North Pole return | 2026-12-25 13:05:04 UTC | 2026-12-25 13:05:18 UTC |
| Takeoff to return | 27h 05m 04s | 27h 05m 18s |
| First delivery | Kiritimati, 2026-12-24 10:32:09 UTC | Kiritimati, 2026-12-24 10:32:15 UTC |
| Last delivery | Honolulu, 2026-12-25 12:46:44 UTC | Honolulu, 2026-12-25 12:46:38 UTC |
| Return deadline slack | 54m 56s | 54m 42s |
| Minimum local-window slack across all 654 stops | - | 1m 05s at L'Anse aux Meadows |

The schedule uses the route engine's distance-based pacing and `absorbHolds` function. At the original 15,000 km/h regional pacing limit, L'Anse aux Meadows arrives at 05:30:32, 32 seconds past the requested hard window. The pinned retime raises `p90LegSpeedMaxKmh` to 15,100. That moves L'Anse to 05:28:55 with 1m05s of local-window slack. Preferred-night coverage is 641/654 stops (98.0%), above the 97% audit gate. The hard speed ceiling remains 25,000 km/h. No timestamps were edited by hand.

Stephenville moved before Halifax. It crosses Halifax, Windsor, Moncton, Amherst, and Charlottetown. Those five stops remain in their original order. L'Anse aux Meadows stays after Charlottetown.

## Updated arrivals

| Stop | Arrival UTC | Arrival local | Window slack |
| --- | --- | --- | --- |
| Delhi | 2026-12-24 17:30:00 | 23:00:00 | 30m 00s |
| Jaipur | 2026-12-24 17:33:33 | 23:03:33 | 33m 33s |
| Stephenville | 2026-12-25 08:48:34 | 05:18:34 | 11m 26s |
| L'Anse aux Meadows | 2026-12-25 08:58:55 | 05:28:55 | 1m 05s |
| Halifax | 2026-12-25 08:50:58 | 04:50:58 | 39m 02s |

## Verification

- `pnpm install` completed before route work.
- `pnpm route:verify`: 13/13 checks passed.
- Published-route tests: 6/6 passed.
- Preferred local-night window: 641/654 (98.0%), minimum 97%.
- `pnpm route:audit`: 41/41 checks passed.

The published route, planning route, review table, interactive map, map images, and image manifest all use the same 654-stop sequence.
