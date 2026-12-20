import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { bottomInsetFor } from "@/lib/tracker-compact";

/** Receives how many pixels at the bottom of the screen a panel covers, so the globe can keep Santa clear of it. */
export const BottomInsetContext = createContext<(pixels: number) => void>(() => undefined);

/** Reports the height an element covers at the bottom of the screen while `active`, and zero when it goes away. */
export function useReportBottomInset(ref: RefObject<HTMLElement | null>, active: boolean): void {
  const report = useContext(BottomInsetContext);
  useEffect(() => {
    const element = ref.current;
    // An inactive reporter stays silent: a parent that reports instead owns the value.
    if (!active || !element) return undefined;
    const measure = () => report(bottomInsetFor(window.innerHeight, element.getBoundingClientRect().top));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      report(0);
    };
  }, [ref, active, report]);
}

interface BottomSheetProps {
  /** Accessible name of the whole sheet. */
  label: string;
  /** The always-visible line: what the sheet is about, at a glance. */
  summary: ReactNode;
  /** Visible text on the toggle while closed and while open. */
  showText: string;
  hideText: string;
  /** Extra classes for the sheet. */
  className: string;
  /** Report this sheet's height to the globe. Turn off when a parent container reports instead. */
  reportInset: boolean;
  /** In immersive mode: whether the controls have faded for idleness. A closed sheet then hides with them; an open one stays. Undefined outside immersive mode. */
  idle: boolean | undefined;
  /** Collapse on Escape. Off in immersive mode, where Escape leaves the mode. */
  closeOnEscape: boolean;
  children: ReactNode;
}

/** The sheet's classes: always `tl-sheet`, plus the immersive fade classes when it takes part in the idle fade. */
function sheetClass(extra: string, idle: boolean | undefined, open: boolean): string {
  const fade = idle === undefined ? "" : `tracker-controls${idle && !open ? " tracker-controls-hidden" : ""}`;
  return ["tl-sheet", fade, extra].filter(Boolean).join(" ");
}

/** Whether focus should return to the toggle: it sits on the page body or inside the sheet that is closing. */
function focusBelongsToSheet(active: Element | null, sheet: HTMLElement | null): boolean {
  if (!active || active === document.body) return true;
  return sheet?.contains(active) ?? false;
}

interface EscapeCollapse {
  /** True while the sheet is open and allowed to close on Escape. */
  armed: boolean;
  sheet: RefObject<HTMLElement | null>;
  toggle: RefObject<HTMLButtonElement | null>;
  collapse: () => void;
}

/** Collapse the sheet on Escape from anywhere on the page, since WebKit leaves focus on the body after a tap. */
function useEscapeCollapse({ armed, sheet, toggle, collapse }: EscapeCollapse): void {
  useEffect(() => {
    if (!armed) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      const refocus = focusBelongsToSheet(document.activeElement, sheet.current);
      event.stopPropagation();
      collapse();
      if (refocus) toggle.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); };
  }, [armed, sheet, toggle, collapse]);
}

/** A panel that rests as one short line at the bottom of the screen and opens on tap, so the globe stays the focus. */
export function BottomSheet({ label, summary, showText, hideText, className, reportInset, idle, closeOnEscape, children }: BottomSheetProps) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const sheet = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useReportBottomInset(sheet, reportInset);
  const collapse = useCallback(() => setOpen(false), []);
  useEscapeCollapse({ armed: open && closeOnEscape, sheet, toggle, collapse });
  return <section ref={sheet} className={sheetClass(className, idle, open)} data-open={open} aria-label={label}>
    <button ref={toggle} type="button" className="tl-sheet-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(value => !value)}>
      <span className="tl-sheet-grip" aria-hidden="true" />
      <span className="tl-sheet-summary">{summary}</span>
      <span className="tl-sheet-hint">{open ? hideText : showText}</span>
    </button>
    <div id={bodyId} className="tl-sheet-body" hidden={!open} tabIndex={open ? 0 : undefined}>{children}</div>
  </section>;
}
