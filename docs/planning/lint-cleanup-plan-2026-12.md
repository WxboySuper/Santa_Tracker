# Static analysis cleanup plan, December 2026

## Evidence and limits

- The DeepSource project page requires access that is unavailable in this run. The `DeepSource: Analysis` check on `main` is `skipped`, so no open DeepSource issue list or file-level findings could be confirmed.
- The CodeScene project page is also access-gated. Public CodeScene review comments on merged PRs expose delta findings, not a current inventory of main-branch hotspots.
- The latest visible CodeScene advisory was on `e2e/phone-layout.spec.ts`, method `smallTapTargets`, in PR #598. The PR review records the complexity split and the follow-up fix. Treat this as resolved history, not an open main finding.
- CodeScene comments on route-generator PR #586 mention `reviewLegRowsMatchRoute` and `publishStagedFiles` in `tools/route-generator/retime-pinned-helpers.mjs`, plus duplication in `tools/route-generator/data.test.mjs`. These are route tooling findings from a merged PR. They are not eligible for this cleanup because route-engine and route-related code are explicitly out of scope.
- GitHub code scanning returned 25 alerts, all marked `fixed` or `dismissed`; there are no open CodeQL alerts to clean up.
- Local `pnpm lint` and `pnpm typecheck` passed. `pnpm test --maxWorkers=2` passed all 940 tests across 125 files. The initial default-worker run timed out in three tests in `apps/web/src/lib/__tests__/access.test.ts` at the 5-second limit while spawning 125 workers; limiting workers cleared the resource-related timeout without code changes.

## Findings grouped by type

| Type | File or area | Evidence | Effort | Risk | Disposition |
| --- | --- | --- | --- | --- | --- |
| Complex test helper | `e2e/phone-layout.spec.ts` | CodeScene PR #598 flagged `smallTapTargets`; review records a split into smaller helpers | Small | Low | Historical finding appears fixed in the merged PR. Recheck on an authenticated CodeScene main report before opening a code PR. |
| Complex route helper | `tools/route-generator/retime-pinned-helpers.mjs` | CodeScene PR #586 flagged `reviewLegRowsMatchRoute` and `publishStagedFiles` | Medium | High | Defer. Route generation and route data are out of scope for this cleanup. |
| Duplicate route tests | `tools/route-generator/data.test.mjs` | CodeScene PR #586 reported a duplication advisory | Small | Medium | Defer with route work. Existing tests do not make route test consolidation behavior-free. |
| Unused declarations and variables | No current findings available | DeepSource inventory is inaccessible; GitHub code scanning has none open | Small | Low | Good first mechanical group if an authenticated DeepSource export or current report identifies exact locations. Remove only declarations proven unused by lint and tests. |
| Missing JSDoc types | No current findings available | No accessible current finding list | Small | Low to medium | Add types only where they reflect an established contract. Avoid guessing runtime shapes. |
| Other complex methods or conditionals | No current main inventory available | Historical CodeScene deltas cannot prove present debt | Small to large | Medium to high | Reassess when current CodeScene findings are available. Prefer helpers with focused existing tests. |
| Live tracker journey logic | Tracker clock, route playback, stop progression | Explicitly protected by task scope | Medium to large | High | Do not touch in this series. |
| Route engine and data | `packages/route-engine/`, route generators, route artifacts | Explicitly protected by task scope | Medium to large | High | Do not touch in this series. |
| Admin, auth, emergency controls | Access gates and public control paths | Explicitly protected by task scope | Medium to large | High | Do not touch in this series. |

## Safe batch order

1. **Unused variables and declarations**, only when a current analyzer finding names the exact location. Low effort and low risk; no behavior change expected. Keep each group under 300 changed lines and preserve existing tests.
2. **Missing JSDoc types**, only for clear local data shapes already exercised by tests. Low effort, with some risk of documenting an incorrect contract.
3. **Small complexity splits in well-covered tests or non-runtime utilities**, after checking all call sites and existing tests. Low to medium risk. Keep tracker journey, route, admin/auth, and emergency-control logic out.

Do not open an implementation PR until a current finding can be tied to a file and line. At present, no verified open safe mechanical finding is available. The only changed artifact in this batch is this plan; it records the evidence boundary rather than claiming that historical CodeScene warnings remain open.

## Risk groups

- **Safe mechanical candidates:** unused locals/imports with current lint evidence; JSDoc annotations that match an existing tested shape; small helper extraction in code whose behavior has direct tests.
- **Review carefully:** type additions that define shared contracts; complexity splits with broad call graphs; test deduplication that can remove distinct cases.
- **Keep out of this cleanup:** live tracker journey behavior, route generation and route artifacts, admin/auth gates, and emergency controls.

## PR checklist for later code groups

Make one focused PR per group. Put the required Scope section first, add a `CHANGELOG.md` entry, keep changes below about 300 lines, and state what the PR excludes. Run `pnpm install --frozen-lockfile`, lint, typecheck, and tests. Wait for CI, CodeScene, and OCR on the current head. Handle review threads within the declared scope, tracking valid out-of-scope findings in separate issues. Do not merge or run Wrangler for this cleanup.
