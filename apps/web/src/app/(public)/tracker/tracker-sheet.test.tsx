import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BottomSheet } from "./tracker-sheet";

const markup = (props: Partial<Parameters<typeof BottomSheet>[0]> = {}) => renderToStaticMarkup(
  <BottomSheet label="Flight details" summary={<span>Santa is in Dili</span>} showText="Details" hideText="Close" className="" reportInset idle={undefined} closeOnEscape {...props}>
    <p>Stops 60 / 652</p>
  </BottomSheet>,
);

describe("BottomSheet", () => {
  it("rests closed: the toggle says so and the body is hidden from sight and the tab order", () => {
    const html = markup();
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/<div id="([^"]+)" class="tl-sheet-body" hidden=""/);
    expect(html).toContain("Details");
    expect(html).not.toContain("tabindex");
  });

  it("points the toggle at the body it controls", () => {
    const html = markup();
    const controls = /aria-controls="([^"]+)"/.exec(html)?.[1];
    expect(controls).toBeTruthy();
    expect(html).toContain(`id="${controls}"`);
  });

  it("names the sheet as a region", () => {
    expect(markup()).toMatch(/<section[^>]*aria-label="Flight details"/);
  });

  it("is an ordinary sheet outside immersive mode and a fading control inside it", () => {
    expect(markup()).not.toContain("tracker-controls");
    expect(markup({ idle: false })).toContain("tracker-controls");
    expect(markup({ idle: false })).not.toContain("tracker-controls-hidden");
    expect(markup({ idle: true })).toContain("tracker-controls-hidden");
  });
});
