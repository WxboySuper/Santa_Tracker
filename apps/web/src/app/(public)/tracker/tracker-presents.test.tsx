import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "@santa-tracker/localization";
import type { RouteNode } from "@/lib/locations";
import { PresentsCounter } from "./tracker-presents";
import { JourneyPanel } from "./tracker-map-view";

const translator = createTranslator({ locale: "en" });
const place = { name: "Somewhere", lat: 10, lng: 10, timezone_offset: 0 };
const nodes: RouteNode[] = [
  { id: "start", type: "START", location: place, schedule: { arrival_utc: null, departure_utc: "2020-01-01T00:00:00.000Z" } },
  { id: "a", type: "DELIVERY", location: place, schedule: { arrival_utc: "2020-01-01T01:00:00.000Z", departure_utc: "2020-01-01T02:00:00.000Z" }, stop_experience: { presents: 7_000_000_000 } },
  { id: "end", type: "END", location: place, schedule: { arrival_utc: "2020-01-01T03:00:00.000Z", departure_utc: "2020-01-01T03:00:01.000Z" } },
];

afterEach(() => { vi.unstubAllGlobals(); });

describe("PresentsCounter server render", () => {
  it("renders the count in the requested variant", () => {
    const html = renderToString(<PresentsCounter nodes={nodes} translator={translator} locale="en" variant="inline" />);
    expect(html).toContain("tt-presents-inline");
    expect(html).toContain("7,000,000,000");
    expect(html).toContain("presents delivered");
  });

  it("renders nothing without a usable route", () => {
    expect(renderToString(<PresentsCounter nodes={[]} translator={translator} locale="en" />)).toBe("");
  });

  it("does not let the device decide the markup, so hydration sees what the server sent", () => {
    vi.stubGlobal("navigator", { hardwareConcurrency: 1, connection: { saveData: true } });
    const constrained = renderToString(<PresentsCounter nodes={nodes} translator={translator} locale="en" />);
    vi.stubGlobal("navigator", { hardwareConcurrency: 16 });
    const capable = renderToString(<PresentsCounter nodes={nodes} translator={translator} locale="en" />);
    expect(constrained).toBe(capable);
    expect(constrained).not.toContain("data-calm");
  });
});

describe("the text view's counter", () => {
  const panel = (props: { presents?: boolean; tv?: boolean }) => renderToString(<JourneyPanel nodes={nodes} position={null} translator={translator} locale="en" {...props} />);

  it("sits in the text view by default", () => {
    expect(panel({})).toContain("tt-presents-inline");
  });

  it("still counts when the route has a stop with no schedule, as the other views do", () => {
    const untimed: RouteNode = { id: "draft", type: "DELIVERY", location: place, stop_experience: { presents: 0 } };
    const html = renderToString(<JourneyPanel nodes={[nodes[0]!, untimed, ...nodes.slice(1)]} position={null} translator={translator} locale="en" />);
    expect(html).toContain("7,000,000,000");
  });

  it("steps aside when the immersive bar shows the count (no map plus immersive would otherwise show two and announce each billion twice)", () => {
    expect(panel({ presents: false })).not.toContain("tt-presents");
  });

  it("is left to the TV dashboard on the TV screen", () => {
    expect(panel({ tv: true })).not.toContain("tt-presents");
  });
});
