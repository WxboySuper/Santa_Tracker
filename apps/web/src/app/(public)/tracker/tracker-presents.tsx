import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { createTranslator } from "@santa-tracker/localization";
import { prefersLowPerformance } from "@/lib/device-capability";
import type { RouteNode } from "@/lib/locations";
import { formatNumber } from "@/lib/tracker-journey-stats";
import { highestMilestone, milestoneToAnnounce, presentsCount, presentsMilestone, type PresentsCount } from "@/lib/tracker-presents";
import { useTrackerNow } from "@/lib/use-tracker-now";
import "./tracker-presents.css";

type Translator = ReturnType<typeof createTranslator>;

interface PresentsCounterProps {
  nodes: RouteNode[];
  translator: Translator;
  locale: string;
  /** "header" is the small pill in the tracker's top row; "tv" is the large figure on the TV dashboard; "inline" sits in the text view and the immersive bar. */
  variant?: "header" | "tv" | "inline";
}

/** A wrapped present, drawn in the same outline style as the toolbar icons. */
function GiftIcon() {
  return (
    <svg className="tt-presents-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
      <path d="M7.5 8a2.5 2.5 0 0 1 0-5C9 3 10.5 4.5 12 8c1.5-3.5 3-5 4.5-5a2.5 2.5 0 0 1 0 5" />
    </svg>
  );
}

/**
 * Says each billion out loud, once. The visible count changes every second and is not a live region, because a
 * screen reader would read it out all night. This hidden status is the only part that speaks: at most seven short
 * lines over the whole flight, and nothing for someone who opens the page part-way through.
 */
function useMilestoneAnnouncement(count: PresentsCount | null, translator: Translator): string {
  const [message, setMessage] = useState("");
  const seen = useRef<number | null>(null);
  const delivered = count?.delivered ?? null;
  const done = count?.phase === "done";
  useEffect(() => {
    if (delivered === null) return;
    const milestone = presentsMilestone(delivered);
    const announce = milestoneToAnnounce(seen.current, milestone);
    seen.current = highestMilestone(seen.current, milestone);
    if (announce === null) return;
    setMessage(translator.t(done ? "tracker.presents.complete" : "tracker.presents.milestone", { count: announce }));
  }, [delivered, done, translator]);
  return message;
}

/** Whether this device or connection asks for less decoration; false until the page has mounted. */
function useCalmDevice(): boolean {
  const [calm, setCalm] = useState(false);
  useEffect(() => { setCalm(prefersLowPerformance()); }, []);
  return calm;
}

/** Local helper `useCount` for this module: the count at the tracker clock, recomputed once a tick. */
function useCount(nodes: RouteNode[]): PresentsCount | null {
  const now = useTrackerNow().getTime();
  return useMemo(() => presentsCount(nodes, now), [nodes, now]);
}

/**
 * How many presents Santa has delivered so far, from the same route and clock as the rest of the tracker.
 * Renders nothing while the route loads, or when the route has no present allocations.
 */
export function PresentsCounter({ nodes, translator, locale, variant = "header" }: PresentsCounterProps) {
  const count = useCount(nodes);
  const announcement = useMilestoneAnnouncement(count, translator);
  // Read after mount, not during render: the server cannot see the device, and a different guess there would
  // change the markup the browser is hydrating.
  const calm = useCalmDevice();
  if (!count) return null;
  const done = count.phase === "done";
  return <div
    className={`tt-presents tt-presents-${variant}`}
    role="group"
    aria-label={translator.t("tracker.presents.label")}
    data-phase={count.phase}
    data-calm={calm ? "" : undefined}
    style={{ "--tt-presents-fraction": count.fraction } as CSSProperties}
  >
    <GiftIcon />
    <p className="tt-presents-line">
      <b className="tt-presents-count">{formatNumber(count.delivered, locale)}</b>
      <span className="tt-presents-label">{translator.t("tracker.presents.delivered")}</span>
      {done && <span className="tt-presents-note">{translator.t("tracker.presents.done")}</span>}
    </p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
  </div>;
}
