'use client';

import './village.css';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { MusicBox, TUNES, type MusicState } from './music-box';
import type { BuildingId } from './village-buildings';
import type { Experience } from './build-experiences';
import { useVillageRuntime } from './use-village-runtime';
import VillageStatic from './village-static';
import VillageCountdown from './village-countdown';

export type { Experience, ExperienceStatus } from './build-experiences';

type Hover = { id: BuildingId; x: number; y: number } | null;

function MusicPlayer({ box, state }: { box: MusicBox; state: MusicState }) {
  const tune = TUNES[state.tune] ?? TUNES[0];
  return (
    <section className="village-music" aria-label="Music box">
      <button type="button" className="village-music-button" onClick={() => box.toggle()} aria-pressed={state.playing}>
        <span aria-hidden="true">{state.playing ? '❚❚' : '▶'}</span>
        <span className="village-sr">{state.playing ? 'Pause music' : 'Play music'}</span>
      </button>
      <div className="village-music-title" aria-live="polite">
        <strong>{state.playing ? tune?.title : 'Music box'}</strong>
        <span>{state.playing ? tune?.subtitle : 'Carols, played softly'}</span>
      </div>
      <button type="button" className="village-music-button village-music-next" onClick={() => box.next()}>
        <span aria-hidden="true">⏭</span>
        <span className="village-sr">Next tune</span>
      </button>
    </section>
  );
}

function DetailPanel({ experience, onClose, box, playing }: { experience: Experience; onClose: () => void; box: MusicBox; playing: boolean }) {
  const isMusic = experience.id === 'music';
  return (
    <aside className="village-panel" aria-live="polite" aria-label={experience.name}>
      <button type="button" className="village-panel-close" onClick={onClose}>
        <span aria-hidden="true">←</span> Back to the village
      </button>
      <p className="village-panel-status" data-status={experience.status}>
        {experience.statusLabel}
      </p>
      <h2>{experience.name}</h2>
      <p className="village-panel-tagline">{experience.tagline}</p>
      <p>{experience.blurb}</p>
      <div className="village-panel-actions">
        {isMusic ? (
          <button type="button" className="village-action" onClick={() => box.toggle()}>
            {playing ? 'Pause the music box' : 'Play the music box'}
          </button>
        ) : experience.href ? (
          <Link className="village-action" href={experience.href}>
            {experience.actionLabel} <span aria-hidden="true">→</span>
          </Link>
        ) : (
          <span className="village-action village-action-quiet">{experience.actionLabel}</span>
        )}
      </div>
    </aside>
  );
}

/** The rest of the site, plus a way to the classic home for visitors without JavaScript. */
function SiteLinks({ experiences }: { experiences: Experience[] }) {
  const open = new Set(experiences.map((entry) => entry.href));
  return (
    <>
      <nav className="village-topnav" aria-label="Site">
        {open.has('/tracker') && <Link href="/tracker">Tracker</Link>}
        {open.has('/advent') && <Link href="/advent">Advent</Link>}
        <Link href="/home">Classic home</Link>
      </nav>
      {/* Raw HTML: with scripts on, the parser keeps noscript content as text, which would not hydrate. */}
      <noscript
        dangerouslySetInnerHTML={{
          __html: '<p class="village-notice">The 3D village needs JavaScript. <a href="/home">Open the classic home page</a>.</p>',
        }}
      />
    </>
  );
}

function BlockedNotice({ classic }: { classic: boolean }) {
  return (
    <p className="village-notice" role="status">
      Your browser seems to be hiding the 3D scene; some privacy settings block canvas drawing until you allow it for this site. The list of places below still works.{' '}
      <Link href={classic ? '/home' : '/village?view=static'}>{classic ? 'Open the classic home page' : 'Open the simple version'}</Link>.
    </p>
  );
}

/** The name tag that follows the pointer over a building. */
function HoverLabel({ hover, byId }: { hover: Hover; byId: Map<BuildingId, Experience> }) {
  const hovered = hover ? byId.get(hover.id) : undefined;
  if (!hover || !hovered) return null;
  return (
    <div className="village-label" style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }} aria-hidden="true">
      <strong>{hovered.name}</strong>
      <span>{hovered.statusLabel}</span>
    </div>
  );
}

/** `fallback` replaces the whole village on a device that cannot draw it. */
export default function VillageExperience({ experiences, fallback }: { experiences: Experience[]; fallback?: ReactNode }) {
  const [box] = useState(() => new MusicBox());
  const [ready, setReady] = useState(false);
  const [supported, setSupported] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [hover, setHover] = useState<Hover>(null);
  const [selected, setSelected] = useState<BuildingId | null>(null);
  const [music, setMusic] = useState<MusicState>({ playing: false, tune: 0 });
  const byId = useMemo(() => new Map(experiences.map((entry) => [entry.id, entry])), [experiences]);
  const { canvasRef, choose } = useVillageRuntime({ box, playing: music.playing, setMusic, setReady, setSupported, setBlocked, setHover, setSelected });

  const current = selected ? byId.get(selected) : undefined;

  if (!supported) {
    if (fallback) return fallback;
    return <VillageStatic experiences={experiences} note="This browser can’t draw the 3D village, so here is the simple version. Everything is still a click away." />;
  }

  return (
    <div className="village" data-ready={ready}>
      <canvas ref={canvasRef} className="village-canvas" role="img" aria-label="An illustrated winter village at the North Pole, with a workshop, arcade, control tower, cinema, music hall, gift shop, stable and observatory around a lit Christmas tree." />
      <div className="village-veil" aria-hidden={ready}>
        <p>Lighting the lamps…</p>
      </div>
      {blocked && <BlockedNotice classic={Boolean(fallback)} />}

      <header className="village-lockup">
        <p className="village-kicker">The North Pole</p>
        <h1>Santa Tracker</h1>
      </header>
      <SiteLinks experiences={experiences} />

      {!current && <HoverLabel hover={hover} byId={byId} />}

      <nav className="village-menu" aria-label="Places in the village">
        <ul>
          {experiences.map((entry) => (
            <li key={entry.id}>
              <button type="button" onClick={() => choose(entry.id)} aria-pressed={selected === entry.id} data-status={entry.status}>
                <span className="village-dot" aria-hidden="true" />
                {entry.name}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <MusicPlayer box={box} state={music} />
      <VillageCountdown trackerOpen={experiences.some((entry) => entry.href === '/tracker')} />
      {current && <DetailPanel experience={current} onClose={() => choose(null)} box={box} playing={music.playing} />}
    </div>
  );
}
