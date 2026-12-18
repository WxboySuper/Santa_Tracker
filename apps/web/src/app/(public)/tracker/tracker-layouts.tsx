import type { createTranslator } from "@santa-tracker/localization";
import type { RouteNode } from "@/lib/locations";
import type { SantaPosition } from "@/lib/tracker-position";
import type { TrackerLayoutId } from "@/lib/tracker-layout";
import type { TrackerThemeId } from "@/lib/tracker-theme";
import { formatNumber, journeyStats, type JourneyStats, type StopLine } from "@/lib/tracker-journey-stats";
import { localDayHour, localTimeAt, shortDuration } from "@/lib/tracker-local-time";
import { christmasInJanuary, festiveMoment, greetingFor } from "@/lib/tracker-festive";
import { bearingBetween } from "@/lib/tracker-map-geometry";
import { useTrackerNow } from "@/lib/use-tracker-now";
import { useStopWeather, type StopWeather } from "@/lib/use-stop-weather";
import { useStopCard } from "@/lib/use-stop-card";
import type { StopCardView } from "@/lib/stop-cards";
import { useCompactTracker } from "@/lib/tracker-compact";
import { JourneyCard } from "./tracker-chrome";
import { BottomSheet } from "./tracker-sheet";
import "./tracker-layouts.css";

type Translator = ReturnType<typeof createTranslator>;

interface LayoutProps {
  layout: TrackerLayoutId;
  theme: TrackerThemeId;
  nodes: RouteNode[];
  timedNodes: RouteNode[];
  position: SantaPosition | null;
  status: string;
  translator: Translator;
  locale: string;
}

interface Flight {
  stats: JourneyStats;
  now: number;
  current: RouteNode;
  next?: RouteNode;
  atStop: boolean;
  position: SantaPosition;
}

/** Local helper `departure` for this module. */
function departure(node: RouteNode): number {
  return node.schedule?.departure_utc ? Date.parse(node.schedule.departure_utc) : Number.NaN;
}

/** Local helper `arrival` for this module. */
function arrival(node: RouteNode): number {
  return node.schedule?.arrival_utc ? Date.parse(node.schedule.arrival_utc) : Number.NaN;
}

/** Takeoff has passed (local helper). */
function takeoffHasPassed(nodes: RouteNode[], position: SantaPosition | null, now: number): boolean {
  const takeoff = departure(nodes[0] ?? ({} as RouteNode));
  return position !== null && !(Number.isFinite(takeoff) && now < takeoff) && position.journey.progress < 1;
}

/** Current flight node (local helper). */
function currentFlightNode(nodes: RouteNode[], timedNodes: RouteNode[], position: SantaPosition): RouteNode | undefined {
  const index = position.journey.currentIndex;
  // On the first leg out of the North Pole there is no "current" stop yet: treat the Pole as where Santa just left.
  return index === null ? nodes[0] : timedNodes[index];
}

/** Next flight stop (local helper). */
function nextFlightStop(timedNodes: RouteNode[], position: SantaPosition): RouteNode | undefined {
  const index = position.journey.nextIndex;
  return index === null ? undefined : timedNodes[index];
}

/** The in-flight state the layouts draw, or null before takeoff, after landing, or while loading. */
function flightState(nodes: RouteNode[], timedNodes: RouteNode[], position: SantaPosition | null, now: number): Flight | null {
  if (!takeoffHasPassed(nodes, position, now) || !position) return null;
  const current = currentFlightNode(nodes, timedNodes, position);
  if (!current || current.type === "END") return null;
  return {
    stats: journeyStats(timedNodes, position, now),
    now,
    current,
    next: nextFlightStop(timedNodes, position),
    atStop: now < departure(current),
    position,
  };
}

/** Local helper `place` for this module. */
function place(node: RouteNode): string {
  return node.location.region ? `${node.location.name}, ${node.location.region}` : node.location.name;
}

/** Stats row component. */
function StatsRow({ flight, translator, className }: { flight: Flight; translator: Translator; className: string }) {
  const { stats } = flight;
  const items: [string, string][] = [
    [translator.t("tracker.stats.stops"), `${formatNumber(stats.done)} / ${formatNumber(stats.total)}`],
    [translator.t("tracker.stats.countries"), formatNumber(stats.countries)],
    [translator.t("tracker.stats.distance"), translator.t("tracker.stats.km", { value: formatNumber(stats.distanceKm) })],
    [translator.t("tracker.stats.speed"), stats.speedKmh ? translator.t("tracker.stats.kmh", { value: formatNumber(stats.speedKmh) }) : translator.t("tracker.stats.landed")],
  ];
  return <dl className={className} aria-label={translator.t("tracker.stats.label")}>
    {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

/** Next line (local helper). */
function nextLine(flight: Flight, translator: Translator): string | null {
  if (!flight.next) return null;
  return `${translator.t("tracker.card.next", { location: flight.next.location.name })} · ${shortDuration(arrival(flight.next) - flight.now)}`;
}

/** "Thu 24 Dec, 15:55" in UTC: the night spans two dates, so the date is part of the time. */
function utcClock(at: number): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at);
}

/** Globe, left edge: where Santa is right now and the headline numbers. */
function NowPanel({ flight, translator }: { flight: Flight; translator: Translator }) {
  const { stats, current, now } = flight;
  const cells: [string, string][] = [
    [translator.t("tracker.stats.stops"), `${formatNumber(stats.done)} / ${formatNumber(stats.total)}`],
    [translator.t("tracker.stats.countries"), formatNumber(stats.countries)],
    [translator.t("tracker.stats.distance"), translator.t("tracker.stats.km", { value: formatNumber(stats.distanceKm) })],
    [translator.t("tracker.stats.speed"), stats.speedKmh ? translator.t("tracker.stats.kmh", { value: formatNumber(stats.speedKmh) }) : translator.t("tracker.stats.landed")],
  ];
  return <section className="tl-panel tl-panel-now" aria-label={translator.t("tracker.card.label")}>
    <p className="tl-panel-kicker">{translator.t("tracker.globe.kicker", { time: utcClock(now) })}</p>
    <p className="tl-panel-status">{translator.t(flight.atStop ? "tracker.card.atStop" : "tracker.card.justLeft")}</p>
    <h2 className="tl-panel-title">{current.location.name}</h2>
    <p className="tl-panel-sub">{current.location.region}</p>
    {flight.next && <p className="tl-panel-next">
      <span className="tl-next-label">{translator.t("tracker.card.nextShort")}</span>
      <b>{flight.next.location.name}</b>
      <span className="tl-next-eta">{shortDuration(arrival(flight.next) - now)}</span>
    </p>}
    <dl className="tl-panel-stats">{cells.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </section>;
}

/** Fahrenheit for readers whose browser region uses it; everyone else gets Celsius. */
function prefersFahrenheit(): boolean {
  if (typeof navigator === "undefined") return false;
  return /-(US|LR|MM|BS|BZ|KY|PW|FM|MH)$/i.test(navigator.language);
}

/** Local helper `temperature` for this module. */
function temperature(weather: StopWeather): string {
  const value = prefersFahrenheit() ? `${Math.round(weather.temperatureF)}°F` : `${Math.round(weather.temperatureC)}°C`;
  return value.replace("-", "−");
}

/** Current weather where Santa is. Open-Meteo data is CC BY 4.0, so the credit sits beside it. */
function WeatherLine({ node, next, translator }: { node: RouteNode; next?: RouteNode; translator: Translator }) {
  const weather = useStopWeather(node);
  useStopWeather(next); // Ask ahead, so the next stop's weather is ready when Santa lands.
  if (!weather) return null;
  return <p className="tl-weather">
    <span className="tl-weather-temp">{temperature(weather)}</span>
    <span>{weather.label}</span>
    <a className="tl-weather-credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer">{translator.t("tracker.here.weatherCredit")}</a>
  </p>;
}

/** "Wikipedia" for any Wikipedia language edition, otherwise the site's host name. */
function sourceName(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return url;
  }
  return host === "wikipedia.org" || host.endsWith(".wikipedia.org") ? "Wikipedia" : host;
}

/** A photo of the place, edge to edge across the top of the panel, with the credit its license asks for. */
function PlacePhoto({ photo, place }: { photo: NonNullable<StopCardView["photo"]>; place: string }) {
  return <figure className="tl-place-photo">
    {/* eslint-disable-next-line @next/next/no-img-element -- Wikimedia thumbnails are already sized; no optimiser runs on Workers. */}
    <img src={photo.url} alt={place} width={photo.width} height={photo.height} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
    <figcaption>
      <a href={photo.sourcePage} target="_blank" rel="noreferrer">{photo.author}</a>
      {", "}
      <a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>
    </figcaption>
  </figure>;
}

/** Place note component. */
function PlaceNote({ card }: { card: StopCardView }) {
  if (!card.note) return null;
  return <p className="tl-place-note">
    {card.note}
    {card.source && <> <a className="tl-place-source" href={card.source} target="_blank" rel="noreferrer">{sourceName(card.source)}</a></>}
  </p>;
}

/** Upcoming list component. */
function UpcomingList({ upcoming, limit, translator }: { upcoming: StopLine[]; limit: number; translator: Translator }) {
  if (!upcoming.length) return null;
  return <>
    <h3 className="tl-panel-heading">{translator.t("tracker.feed.upcoming")}</h3>
    <ol className="tl-panel-list">
      {upcoming.slice(0, limit).map(line => <li key={line.node.id}><span>{line.node.location.name}</span><span className="tl-li-time">{line.local}</span></li>)}
    </ol>
  </>;
}

/** Greeting lines component. */
function GreetingLines({ code, translator }: { code: string | undefined; translator: Translator }) {
  const greeting = greetingFor(code);
  return <>
    <p className="tl-greeting" lang={greeting.language === "English" ? "en" : undefined}>{greeting.text}</p>
    <p className="tl-panel-sub">{translator.t("tracker.here.in", { language: greeting.language })}</p>
  </>;
}

/** Globe, right edge: the festive side of the place Santa is over, and what is coming up. */
function HerePanel({ flight, translator }: { flight: Flight; translator: Translator }) {
  const { current, now, stats } = flight;
  const code = (current.location as { country_code?: string }).country_code;
  const { day, hour } = localDayHour(current, now);
  const card = useStopCard(current);
  return <section className="tl-panel tl-panel-here" aria-label={translator.t("tracker.here.label")}>
    {card?.photo && <PlacePhoto key={current.id} photo={card.photo} place={current.location.name} />}
    <p className="tl-panel-kicker">{translator.t(`tracker.here.${festiveMoment(day, hour)}`, { time: localTimeAt(current, now) })}</p>
    <WeatherLine node={current} next={flight.next} translator={translator} />
    <GreetingLines code={code} translator={translator} />
    {card && <PlaceNote card={card} />}
    {christmasInJanuary(code) && <p className="tl-panel-note">{translator.t("tracker.here.january")}</p>}
    <UpcomingList upcoming={stats.upcoming} limit={card?.note ? 3 : 4} translator={translator} />
  </section>;
}

/** The one line a closed sheet shows: where Santa is and what comes next. */
function GlobeSheetSummary({ flight, translator }: { flight: Flight; translator: Translator }) {
  return <>
    <span className="tl-sheet-where">{translator.t(flight.atStop ? "tracker.card.atStop" : "tracker.card.justLeft")} <b>{flight.current.location.name}</b></span>
    {flight.next && <span className="tl-sheet-next">{translator.t("tracker.card.nextShort")} {flight.next.location.name} · {shortDuration(arrival(flight.next) - flight.now)}</span>}
  </>;
}

/** Globe on a phone: both panels fold into one bottom sheet that rests as a single line and opens on tap. */
function GlobeSheet({ flight, translator }: { flight: Flight; translator: Translator }) {
  return <BottomSheet label={translator.t("tracker.sheet.label")} summary={<GlobeSheetSummary flight={flight} translator={translator} />} showText={translator.t("tracker.sheet.show")} hideText={translator.t("tracker.sheet.hide")} className="" reportInset idle={undefined} closeOnEscape>
    <div className="tl-sheet-panels">
      <NowPanel flight={flight} translator={translator} />
      <HerePanel flight={flight} translator={translator} />
    </div>
  </BottomSheet>;
}

/** Globe: two compact panels in the top corners, or one bottom sheet on a phone; the middle of the screen stays clear for Santa and his route. */
function GlobeChrome({ flight, translator }: { flight: Flight; translator: Translator }) {
  if (useCompactTracker()) return <GlobeSheet flight={flight} translator={translator} />;
  return <>
    <NowPanel flight={flight} translator={translator} />
    <HerePanel flight={flight} translator={translator} />
  </>;
}

/** Feed item component. */
function FeedItem({ line, now, translator }: { line: StopLine; now: number; translator: Translator }) {
  return <li>
    <span className="tl-feed-name">{line.node.location.name}</span>
    <span className="tl-feed-meta">{line.node.location.region} · {line.local}</span>
    <span className="tl-feed-time">{translator.t("tracker.feed.ago", { time: shortDuration(now - line.at) })}</span>
  </li>;
}

/** Map + live feed: headline counters across the top and a running list of stops down the right. */
function FeedChrome({ flight, translator }: { flight: Flight; translator: Translator }) {
  const { stats } = flight;
  return <>
    <StatsRow flight={flight} translator={translator} className="tl-stats tl-stats-top" />
    <aside className="tl-feed" aria-label={translator.t("tracker.feed.latest")}>
      <div className="tl-feed-now">
        <p>{translator.t(flight.atStop ? "tracker.card.atStop" : "tracker.card.justLeft")}</p>
        <h2>{place(flight.current)}</h2>
        <p>{translator.t("tracker.card.local", { time: localTimeAt(flight.current, flight.now) })}</p>
        {nextLine(flight, translator) && <p className="tl-feed-next">{nextLine(flight, translator)}</p>}
      </div>
      <h3>{translator.t("tracker.feed.latest")}</h3>
      {stats.recent.length ? <ol className="tl-feed-list">{stats.recent.map(line => <FeedItem key={line.node.id} line={line} now={flight.now} translator={translator} />)}</ol> : <p className="tl-feed-empty">{translator.t("tracker.feed.empty")}</p>}
    </aside>
  </>;
}

/** Local helper `compass` for this module. */
function compass(degrees: number): string {
  const points = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return points[Math.round((((degrees % 360) + 360) % 360) / 45) % 8] ?? "N";
}

/** Flight tracker: a detail panel down the left, like a plane-tracking app, with the route ahead. */
/** The launch node has no arrival time, so there is nothing to show for it. */
function ArrivedAt({ node, translator }: { node: RouteNode; translator: Translator }) {
  const at = arrival(node);
  if (!Number.isFinite(at)) return null;
  return <small>{translator.t("tracker.flight.arrived", { time: localTimeAt(node, at) })}</small>;
}

function FlightChrome({ flight, translator }: { flight: Flight; translator: Translator }) {
  const { stats, current, next, now } = flight;
  const heading = next ? Math.round(((bearingBetween(flight.position, next.location) * 180) / Math.PI + 360) % 360) : null;
  const legStart = departure(current);
  const legEnd = next ? arrival(next) : legStart;
  const legProgress = next && legEnd > legStart ? Math.min(1, Math.max(0, (now - legStart) / (legEnd - legStart))) : 1;
  return <aside className="tl-flight" aria-label={translator.t("tracker.card.label")}>
    <header>
      <h2>{translator.t("tracker.flight.callsign")}</h2>
      <p>{translator.t("tracker.flight.route")}</p>
    </header>
    <div className="tl-flight-leg">
      <div className="tl-leg-end">
        <span>{translator.t("tracker.flight.from")}</span>
        <b>{current.location.name}</b>
        <small>{current.location.region}</small>
        <ArrivedAt node={current} translator={translator} />
      </div>
      <div className="tl-leg-end">
        <span>{translator.t("tracker.flight.to")}</span>
        <b>{next?.location.name ?? "-"}</b>
        <small>{next?.location.region}</small>
        {next && <small>{translator.t("tracker.flight.eta", { time: localTimeAt(next, arrival(next)) })}</small>}
      </div>
    </div>
    <div className="tl-flight-progress" role="progressbar" aria-label={translator.t("tracker.progress")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(legProgress * 100)}>
      <span style={{ width: `${legProgress * 100}%` }} />
      <i style={{ left: `${legProgress * 100}%` }} aria-hidden="true" />
    </div>
    <StatsRow flight={flight} translator={translator} className="tl-stats tl-stats-grid" />
    {heading !== null && <p className="tl-flight-heading">{translator.t("tracker.stats.heading")} <b>{compass(heading)} {heading}°</b></p>}
    <h3>{translator.t("tracker.feed.upcoming")}</h3>
    <ol className="tl-flight-upcoming">
      {stats.upcoming.map(line => <li key={line.node.id} className="tl-up"><span>{line.node.location.name}</span><span>{line.local}</span></li>)}
    </ol>
  </aside>;
}

const TIMELINE_PX_PER_MINUTE = 9;

/** Hour marks (local helper). */
function hourMarks(start: number, end: number): number[] {
  const first = Math.ceil(start / 3_600_000) * 3_600_000;
  const marks: number[] = [];
  for (let at = first; at <= end; at += 3_600_000) marks.push(at);
  return marks;
}

/** Utc hour (local helper). */
function utcHour(at: number): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" }).format(at);
}

/** Night timeline: the whole night as a strip under the map, scrolling past a fixed "now" line. */
function TimelineChrome({ flight, timedNodes, translator }: { flight: Flight; timedNodes: RouteNode[]; translator: Translator }) {
  const { stats, current, now } = flight;
  const stops = timedNodes.filter(node => node.type === "DELIVERY");
  const start = departure(timedNodes[0] ?? current) || arrival(stops[0] ?? current);
  const end = arrival(timedNodes.at(-1) ?? current) || arrival(stops.at(-1) ?? current);
  /** Local helper `x` for this module. */
  const x = (at: number) => ((at - start) / 60_000) * TIMELINE_PX_PER_MINUTE;
  const width = x(end) + 1;
  const where = translator.t(flight.atStop ? "tracker.globe.at" : "tracker.globe.over", { location: place(current) });
  return <section className="tl-timeline" aria-label={translator.t("tracker.card.label")}>
    <div className="tl-timeline-head">
      <p><strong>{where}</strong> <span className="tl-soft">{translator.t("tracker.card.local", { time: localTimeAt(current, now) })}</span>{nextLine(flight, translator) && <span className="tl-soft"> · {nextLine(flight, translator)}</span>}</p>
      <p className="tl-timeline-count">{translator.t("tracker.card.stops", { done: stats.done, total: stats.total })} · {translator.t("tracker.stats.km", { value: formatNumber(stats.distanceKm) })}</p>
    </div>
    <div className="tl-timeline-window" aria-hidden="true">
      <div className="tl-timeline-track" style={{ width: `${width}px`, transform: `translateX(${-x(now)}px)` }}>
        <span className="tl-timeline-past" style={{ width: `${Math.max(0, x(now))}px` }} />
        {hourMarks(start, end).map(at => <span key={at} className="tl-timeline-hour" style={{ left: `${x(at)}px` }}>{utcHour(at)} UTC</span>)}
        {stops.map((node, i) => {
          const at = arrival(node);
          return <span key={node.id} className={at <= now ? "tl-timeline-stop tl-done" : "tl-timeline-stop"} style={{ left: `${x(at)}px` }} data-row={i % 3}>
            <i />{node.location.name}
          </span>;
        })}
      </div>
      <span className="tl-timeline-now" />
    </div>
  </section>;
}

/** Chooses the layout's on-screen parts. Before takeoff and after landing every layout shows the plain card. */
export function LayoutChrome(props: LayoutProps) {
  const now = useTrackerNow().getTime();
  const flight = props.layout === "card" ? null : flightState(props.nodes, props.timedNodes, props.position, now);
  if (!flight) return <JourneyCard theme={props.theme} nodes={props.nodes} timedNodes={props.timedNodes} position={props.position} status={props.status} translator={props.translator} locale={props.locale} />;
  if (props.layout === "globe") return <GlobeChrome flight={flight} translator={props.translator} />;
  if (props.layout === "feed") return <FeedChrome flight={flight} translator={props.translator} />;
  if (props.layout === "timeline") return <TimelineChrome flight={flight} timedNodes={props.timedNodes} translator={props.translator} />;
  return <FlightChrome flight={flight} translator={props.translator} />;
}
