<!--
Title: `<type>(<scope>): <short description>` in the imperative, 50 characters or fewer where possible.
Types: feat, fix, docs, refactor, perf, test, chore, ci, build, revert.
Scope: the most specific area, for example tracker, routes, content, admin, advent, api, auth, ci, docs, deps, scripts.
Merge with a merge commit (never squash or rebase). Commit messages follow Conventional Commits.
Write plainly. State the result first. Use short sections, lists and tables where they help.
Delete these comments and any section that does not apply, except Scope and the last line.
-->

## 🎯 Scope
<!--
Required. Write this before you start the work.
- Covers: what this PR changes.
- Does not cover: what it leaves alone.
Work outside this scope goes in a separate PR or a GitHub issue, never in this PR.
Every review comment (OCR included) is checked against this section.
-->
**Covers:**
**Does not cover:**

## 📝 What changed and why
<!--
Lead with the result. Then list the changes, with the files and functions they touch
(for example `apps/web/src/lib/season.ts: gate the tracker`). Say what it affects:
users, data, deploys, flags, migrations, backwards-incompatible changes.
-->

Closes #

## 🖼️ Screenshots or recordings
<!-- UI changes only: which route or flow, the steps, and expected versus actual. Add alt text. -->

## ✅ How it was tested
<!--
List the commands you ran and the results, and the CI and `/ocr` state on the current head.
Name the browsers, devices and flags for UI changes.
-->
| Check | Result |
| --- | --- |
| | |

- [ ] Self-review done
- [ ] Tests added or updated (if applicable)
- [ ] `CHANGELOG.md` has an entry for this PR under `[Unreleased]` (every PR adds one) and docs are updated if commands, routes, configuration or deploys changed
- [ ] All checks green, `/ocr` run on the current head (automatic OCR may not trigger; an authorized collaborator comments `/ocr`), and every review thread resolved

### 🎅 Santa Tracker checks
<!-- Keep the lines that apply and delete the rest. -->
- **Route data** (`apps/web/data/santa_route.json`, route generator): `pnpm route:audit` and `pnpm route:verify` pass, the stop list changes are listed (added, dropped, reordered), takeoff stays 2026-12-24 10:00 UTC. Merging does not publish the route; the owner approves activation separately.
- **Stop cards and content** (`content/`): `pnpm content:validate` passes, every claim has a source, nothing is marked approved without owner review.
- **Tracker UI**: checked at phone and desktop sizes before takeoff, mid-flight and after landing, and in text and low-performance modes. Santa and the globe stay visible, reduced motion is respected, screenshots attached.
- **Admin, auth, emergency controls, season gating**: say what happens when the switch is on, off or unset. Fail-safe behavior is documented in `docs/EMERGENCY_CONTROLS.md`.
- **Production**: no `wrangler --remote` or `--activate` in this PR. If a data write or activation is needed, say who approved it.
- **Launch freeze** (`docs/FREEZE_GATES.md`): if a gate is in force, include the change request (user impact, reason, evidence, rollback plan).

## 🔗 Follow-ups
<!--
Link every issue opened for an out-of-scope review comment, for example
"Out of scope for this PR, tracked in #123". Write "None" if there are none.
-->

Authored by: <model ID> via <Claude Code | Codex CLI | OpenCode>
