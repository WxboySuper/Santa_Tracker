import { buildExperiences } from '@/components/village/build-experiences';
import { canViewFeature } from '@/lib/access';
import { isAdventEnabled } from '@/lib/config';
import { deriveHomeCards } from '@/lib/home-cards';
import { currentTime } from '@/lib/clock';

/** The village's places as this visitor may see them now. */
export async function loadExperiences() {
  const now = currentTime();
  const trackerAllowed = await canViewFeature('tracker', now);
  const adventAllowed = isAdventEnabled() && (await canViewFeature('advent', now));
  const cards = deriveHomeCards({ now, adventAllowed, trackerAllowed });
  const experiences = buildExperiences({
    adventAllowed,
    trackerAllowed,
    adventStatus: adventAllowed ? 'open' : cards.advent.status === 'before' ? 'waiting' : 'soon',
    trackerStatus: trackerAllowed ? 'open' : cards.tracker.status === 'before' ? 'waiting' : 'soon',
  });
  return experiences;
}
