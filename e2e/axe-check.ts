import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

function isHighImpactOrUnclassified(impact: string | null | undefined): boolean {
	switch (impact) {
		case null:
		case undefined:
			return true;
		default:
			return ["serious", "critical"].includes(impact);
	}
}

// A scan during a fade-in reads half-transparent text as a contrast failure. Endless animations never finish, so skip them.
async function waitForFiniteAnimations(page: Page): Promise<void> {
  // Bounded and best-effort: an animation that keeps restarting should not stop the scan from running.
  await page.waitForFunction(() => document.getAnimations().every((animation) =>
    animation.playState !== "running" || animation.effect?.getComputedTiming().iterations === Infinity),
  undefined, { timeout: 5_000 }).catch(() => undefined);
}

export async function expectNoSeriousAxeIssues(page: Page): Promise<void> {
  await waitForFiniteAnimations(page);
  const result = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  const issues = result.violations.filter((violation) => isHighImpactOrUnclassified(violation.impact));
  const summary = {
    totalViolations: issues.length,
    issues: issues.slice(0, 5).map(({ id, impact, description, nodes }) => ({
      id,
      impact,
      description,
      violationCount: nodes.length,
      targets: nodes.slice(0, 3).map(({ target }) => target),
    })),
  };
  expect(issues, JSON.stringify(summary, null, 2)).toEqual([]);
}
