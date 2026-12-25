'use client';

import './village-countdown.css';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { countdownTarget, getCountdownParts, hasLanded } from '@/lib/countdown';
import { refreshAtSeasonBoundaries } from '@/lib/season-refresh';
import { useTrackerNow } from '@/lib/use-tracker-now';

const two = (value: number) => String(value).padStart(2, '0');
const takeoffLabel = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});

/** Shown in place of the timer: the takeoff time before the page loads, then where Santa is. */
function doneLine(mounted: boolean, now: Date, when: string): string {
  if (!mounted) return `Takeoff: ${when}`;
  return hasLanded(now) ? 'Santa is home!' : 'Santa has taken off!';
}

/**
 * The countdown to takeoff shown in both village views, on the server's clock like the tracker.
 * The page is also refreshed when a feature opens, so the buildings unlock without a reload.
 */
export default function VillageCountdown({ trackerOpen }: { trackerOpen: boolean }) {
  const router = useRouter();
  const now = useTrackerNow();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => refreshAtSeasonBoundaries(() => router.refresh()), [router]);

  const target = countdownTarget(now);
  const when = `${takeoffLabel.format(target).replace(' at ', ', ')} UTC`;

  // Null until mounted, so server and client markup match. Without JavaScript the takeoff time stays.
  const parts = mounted ? getCountdownParts(target, now) : null;
  const cells = parts
    ? [
        ['Days', String(parts.days)],
        ['Hrs', two(parts.hours)],
        ['Min', two(parts.minutes)],
        ['Sec', two(parts.seconds)],
      ]
    : [];

  return (
    <section className="village-countdown" aria-label="Countdown to takeoff">
      {!parts || parts.done ? (
        <p className="village-countdown-flying">{doneLine(parts !== null, now, when)}</p>
      ) : (
        <>
          <h2>Santa takes off in</h2>
          <div role="timer" aria-live="off" className="village-countdown-cells">
            {cells.map(([label, value]) => (
              <div key={label}>
                <strong>{value}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <p className="village-countdown-when">{when}</p>
        </>
      )}
      {trackerOpen && (
        <Link className="village-countdown-track" href="/tracker">
          Follow Santa live <span aria-hidden="true">→</span>
        </Link>
      )}
    </section>
  );
}
