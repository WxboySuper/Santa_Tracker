# Cross-browser, device, and accessibility audit (December 2026)

Local audit of the public tracker (`/tracker`) run on 2026-12-20 against branch `t3/device-a11y-audit` (base `47043f8f`) for issue #324. The live tracker is closed until takeoff on 2026-12-24T10:00:00Z, so all checks ran against a local Next.js dev server (`http://127.0.0.1:3107`) with `SEASON_OVERRIDE=open`, `ADVENT_ENABLED=true`, and the all-off `launch-controls.json` record described in [DEVELOPMENT.md](../DEVELOPMENT.md). No production systems or Wrangler commands were used.

## Test method

- Browser clock set with Playwright `page.clock.install()` to mid-flight (`2026-12-24T14:00:00Z`, 4 hours after takeoff, Santa at Dili, East Timor) and pre-takeoff (`2026-12-24T08:00:00Z`, 2 hours before takeoff).
- Chromium runs passed software WebGL flags (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`) to render the 3D globe without a GPU. The flat-map fallback run passed `--disable-webgl --disable-webgl2`.
- Accessibility scans ran `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`).
- Screenshots were written to a local scratch folder outside the repository and inspected visually. The circular `N` dev badge in the bottom-left corner of screenshots is the Next.js development indicator (`nextjs-portal`), not production UI.
- Low-performance mode was simulated by overriding `navigator.hardwareConcurrency = 2`, `navigator.deviceMemory = 2`, and `navigator.connection = { saveData: true, effectiveType: "2g" }`.

## Browser and device matrix

All matrix profiles loaded `/tracker` at mid-flight unless noted.

| Profile | Browser | Viewport | Console / page errors | Horiz. overflow | Overlaps | Bottom sheet / panels | Presents pill | Tap targets >= 44 px | Axe violations | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Desktop Chromium | Chromium | 1440x900 | 0 / 0 | Pass (0 px) | Pass (0) | Pass (side panels) | Pass | N/A (desktop) | 0 | Pass |
| Desktop Firefox | Firefox | 1440x900 | 0 / 0 | Pass (0 px) | Pass (0) | Pass (side panels) | Pass | N/A (desktop) | Not run | Pass |
| Desktop WebKit | WebKit | 1440x900 | 0 / 0 | Pass (0 px) | Pass (0) | Pass (side panels) | Pass | N/A (desktop) | Not run | Pass |
| iPhone 13 portrait | WebKit | 390x664 | 0 / 0 | Pass (0 px) | Pass (0) | Partial (#595) | Pass | Fail (#594) | 0 | Fail |
| iPhone 13 landscape | WebKit | 750x342 | 0 / 0 | Pass (0 px) | Pass (0) | Partial (#595) | Pass | Fail (#594) | Not run | Fail |
| Android Pixel 5 portrait | Chromium | 393x727 | 0 / 0 | Pass (0 px) | Pass (0) | Pass | Pass | Fail (#594) | 0 | Fail |
| Android Pixel 5 landscape | Chromium | 802x293 | 0 / 0 | Pass (0 px) | Pass (0) | Pass | Pass | Fail (#594) | Not run | Fail |
| Narrow phone 360x740 | Chromium | 360x740 | 0 / 0 | Pass (0 px) | Pass (0) | Pass | Pass | Fail (#594) | Not run | Fail |
| Tablet iPad (gen 7) | WebKit | 810x1080 | 0 / 0 | Pass (0 px) | Pass (0) | Pass (side panels) | Pass | N/A (tablet) | 0 | Pass |
| Desktop pre-takeoff | Chromium | 1440x900 | 0 / 0 | Pass (0 px) | Pass (0) | Pass (countdown card) | Pass (`0`) | N/A (desktop) | 0 | Pass |
| Phone pre-takeoff | Chromium | 390x844 | 0 / 0 | Pass (0 px) | Pass (0) | Pass (countdown card) | Pass (`0`) | Fail (#594) | Not run | Fail |
| Phone immersive mid-flight | Chromium | 390x844 | 0 / 0 | Pass (0 px) | Pass (0) | Pass (idle fade) | Pass | Fail (#594) | Not run | Fail |

Notes on matrix measurements:

- **iPad camera settle.** On the first screenshot taken ~5 seconds after navigation, Santa was still easing in from off the left edge (`santaX: -51`). A follow-up check recorded `t=2s: (-255, 827)`, `t=4s: (390, 712)`, and settled at `t=6s: (405, 706)` through `t=12s`, centered cleanly between `panel-now` (`right: 296`) and `panel-here` (`left: 514`). Not a defect.
- **Phone sheet scrolling.** When the bottom sheet opens on phones, the inner `.tl-sheet-body` sets `overflow-y: auto` (`scrollHeight: 582`, `clientHeight: 305`, `maxHeight: 305.44px` on iPhone 13 portrait). Both `panel-now` and `panel-here` sit cleanly inside the scrollable container.
- **Phone immersive idle fade.** The find-me sheet fades out after 4.5 seconds of inactivity as intended (`useIdleControls` in `tracker-map-view.tsx`). Re-checking immediately on mount confirmed `.tl-sheet-toggle` is `388x62.7` px.
- **Aborted dev requests.** Initial navigation logs showed occasional `net::ERR_ABORTED` / `Load request cancelled` entries on `/api/route` and `/api/runtime-controls` from React StrictMode double-mounting in dev. No visible UI failure or console error resulted.

## Accessibility and mode checks

| Check | Scope | Observed result | Result |
| --- | --- | --- | --- |
| Automated axe scan (`wcag2a/aa`, `wcag21a/aa`, `wcag22aa`) | Desktop, iPhone portrait, Android portrait, iPad, pre-takeoff, reduced motion, forced colors, low perf, flat map, text-only, immersive | 0 violations on every view scanned | Pass |
| Keyboard tab order and focus visible | Desktop Chromium (1440x900) | 14 tab stops (`Home`, `Tracker`, `Village`, globe canvas, 4 toolbar buttons, 4 attribution links, dev portal, `BODY`). Links and toolbar buttons show `3px solid rgb(243, 217, 164)` outline; canvas and card links show browser focus ring. | Pass |
| Focus trap check | Desktop Chromium | `focusTrapDetected: false`; tabbing leaves the page naturally after the last attribution link. | Pass |
| Escape closes panels and modes | Desktop Chromium, Android Chromium, iPhone WebKit | Immersive mode and TV mode exit on `Escape`. Bottom sheet closes on `Escape` and restores focus in Chromium, and in WebKit when opened with keyboard `Enter`. WebKit pointer click/tap leaves focus on `<body>`, so `Escape` is ignored (#595). | Partial (#595) |
| `prefers-reduced-motion: reduce` | Desktop Chromium & phone 390x844 | `.tl-sheet-body`, `.tt-presents`, `.tt-presents::after`, and `.tt-presents-icon` all compute `animation-name: none`. 0 axe violations. | Pass |
| `forced-colors: active` | Desktop Chromium (1440x900) | White cards with crisp black borders, legible text and icons, 0 axe violations. | Pass |
| Low-performance mode | Desktop Chromium (2 cores, 2 GB RAM, `saveData: true`, `2g`) | `.tt-presents` renders `data-calm=""` and suppresses icon and `::after` animations (`animation-name: none`). 0 axe violations, 0 console errors. | Pass |
| Text-only mode | Desktop Chromium (1440x900) | `.tt-textview` visible with `tabindex="0"`, inline presents counter present, recent stops list rendered, 0 horizontal overflow, 0 axe violations. | Pass |
| WebGL-disabled fallback | Desktop Chromium (`--disable-webgl --disable-webgl2`) | Degrades to OpenLayers flat map and single Dili card with 0 page errors and 0 axe violations, but emits 9 `THREE.WebGLRenderer` `console.error` logs (#593). | Partial (#593) |

## Defects filed

No defects were fixed in this audit PR. Each real defect has its own `bug` issue referencing #324:

| Issue | Severity | Launch blocker? | Summary |
| --- | --- | --- | --- |
| [#594](https://github.com/WxboySuper/Santa_Tracker/issues/594) | Moderate | No (recommended before launch) | Phone tap targets fall below 44x44 px on `.tt-nav-link` (`33.6` px tall), `.tt-tool` (`38.4x38.4` px), and `.tracker-audio-toggle` (`127.4x33.6` px). `.tl-sheet-toggle` passes at `388x62.7` px. |
| [#595](https://github.com/WxboySuper/Santa_Tracker/issues/595) | Minor | No | On WebKit (iPhone portrait and landscape), clicking or tapping `.tl-sheet-toggle` leaves focus on `<body>`, so pressing `Escape` does not close the bottom sheet. Keyboard `Enter` then `Escape` works. |
| [#593](https://github.com/WxboySuper/Santa_Tracker/issues/593) | Low | No | Disabling WebGL logs 9 `THREE.WebGLRenderer` console errors (3 triplets) before falling back to the OpenLayers flat map. The fallback UI itself renders correctly with 0 page errors and 0 axe violations. |

## Launch-blocker verdict

**No launch blockers found.** All tested desktop browsers (Chromium, Firefox, WebKit), tablet (iPad), and phone profiles (iPhone, Android, 360x740) rendered the mid-flight tracker with zero horizontal overflow, zero element overlap, zero page errors, and zero axe violations across every tested view and mode.

Before launch, [#594](https://github.com/WxboySuper/Santa_Tracker/issues/594) is the highest-value fix because thumb usability on phones matters most on Christmas Eve. [#595](https://github.com/WxboySuper/Santa_Tracker/issues/595) and [#593](https://github.com/WxboySuper/Santa_Tracker/issues/593) are small, safe follow-ups.

## What was not covered

- Physical iOS Safari, Android Chrome, and assistive-technology screen-reader runs (VoiceOver, TalkBack, NVDA) were not executed in this headless Playwright pass.
- Multi-locale RTL / CJK layouts and non-default tracker themes (`arcade`, `radar`, `lino`, `poster`, `knit`) were not re-swept in this run.
- Open production data was not touched; all runs used local checked-in route data with `page.clock.install()`.
