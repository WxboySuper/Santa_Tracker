import { haversineKm } from '../geo';
import { admin1UnitFor } from './admin1';
import { classifyRegion } from './regions';
import { SeparationIndex } from './order-shared';
import { detourRatio, stopTier } from './sweep';
import type { Candidate, GeneratorConfig } from './types';

type ScoreTour = (tour: Candidate[]) => number | undefined;
type Span = { start: number; end: number };
type Tour = { order: Candidate[]; score: number };
type RankedMove = { index: number; savedKm: number };

const OPTIONAL_LEG_LIMIT_KM = 2_500;
const LONG_LEG_LIMIT_KM = 5_000;
const MAX_SPAN_LENGTH = 12;

function edgeKm(from: Candidate, to: Candidate): number {
  const km = haversineKm(from, to);
  if (km > OPTIONAL_LEG_LIMIT_KM && (!from.mandatoryCoverageStop || !to.mandatoryCoverageStop)) return Infinity;
  return km > LONG_LEG_LIMIT_KM ? km + 10_000 : km;
}

function clusterSpans(order: Candidate[]): Span[] {
  const spans: Span[] = [];
  for (let cut = 1; cut < order.length; cut++) {
    if (haversineKm(order[cut - 1]!, order[cut]!) <= OPTIONAL_LEG_LIMIT_KM) continue;
    for (let length = 1; length <= MAX_SPAN_LENGTH; length++) {
      if (cut - length > 0) spans.push({ start: cut - length, end: cut });
      if (cut + length < order.length) spans.push({ start: cut, end: cut + length });
    }
  }
  return spans;
}

function rankedMoves(rest: Candidate[], block: Candidate[], start: number, removalSavings: number): RankedMove[] {
  const moves: RankedMove[] = [];
  for (let index = 1; index < rest.length; index++) {
    if (index === start) continue;
    const before = rest[index - 1]!;
    const after = rest[index]!;
    const added = edgeKm(before, block[0]!) + edgeKm(block.at(-1)!, after);
    const savedKm = removalSavings + edgeKm(before, after) - added;
    if (savedKm > 100) moves.push({ index, savedKm });
  }
  return moves.sort((left, right) => right.savedKm - left.savedKm).slice(0, 8);
}

function bestSpanMove(order: Candidate[], span: Span, best: Tour, scoreTour: ScoreTour): Tour {
  const { start, end } = span;
  const before = order[start - 1]!;
  const after = order[end]!;
  const block = order.slice(start, end);
  const bridge = edgeKm(before, after);
  if (!Number.isFinite(bridge)) return best;
  const removalSavings = edgeKm(before, block[0]!) + edgeKm(block.at(-1)!, after) - bridge;
  const rest = [...order.slice(0, start), ...order.slice(end)];
  for (const { index } of rankedMoves(rest, block, start, removalSavings)) {
    const proposed = [...rest.slice(0, index), ...block, ...rest.slice(index)];
    const score = scoreTour(proposed);
    if (score !== undefined && score < best.score - 0.01) best = { order: proposed, score };
  }
  return best;
}

function relocateClusters(initial: Tour, scoreTour: ScoreTour): Tour {
  let current = initial;
  for (let pass = 0; pass < 6; pass++) {
    let best = current;
    for (const span of clusterSpans(current.order)) best = bestSpanMove(current.order, span, best, scoreTour);
    if (best === current) break;
    current = best;
  }
  return current;
}

function replacementCandidates(order: Candidate[], index: number, pool: Candidate[], config: GeneratorConfig): Candidate[] {
  const current = order[index]!;
  const unit = admin1UnitFor(current);
  if (!unit || current.mandatoryCoverageReason !== `mandatory admin-1 coverage (${unit})`) return [];
  const previous = order[index - 1]!;
  const next = order[index + 1]!;
  if (detourRatio(previous, current, next) <= 2.5) return [];

  const separation = new SeparationIndex({ minimumKm: config.minStopSeparationKm });
  order.filter((place) => place.id !== current.id).forEach((place) => separation.add(place));
  return pool.filter((place) => admin1UnitFor(place) === unit && place.id !== current.id && separation.allows(place))
    .sort((left, right) => detourRatio(previous, left, next) - detourRatio(previous, right, next)
      || left.id.localeCompare(right.id)).slice(0, 8);
}

function regionalLinks(order: Candidate[], place: Candidate, index: number): Candidate[][] {
  return order.flatMap((candidate, candidateIndex) => {
    if (!candidate.mandatoryCoverageStop || Math.abs(candidateIndex - index) < 2) return [];
    if (haversineKm(candidate, place) > OPTIONAL_LEG_LIMIT_KM) return [];
    const next = order[candidateIndex + 1];
    const pair = next?.mandatoryCoverageStop && next !== order[index] ? [[candidate, next], [next, candidate]] : [];
    return [[candidate], ...pair];
  });
}

function reconnectCandidate(order: Candidate[], index: number, place: Candidate, link: Candidate[], linkFirst: boolean): Candidate[] {
  const replacement = linkFirst ? [...link, place] : [place, ...link];
  return order.flatMap((stop, stopIndex) => {
    if (stopIndex === index) return replacement;
    return link.includes(stop) ? [] : [stop];
  });
}

function bestAdminDetourRepair(current: Tour, index: number, candidate: Candidate, scoreTour: ScoreTour): Tour {
  const place = {
    ...candidate,
    mandatoryCoverageStop: true,
    mandatoryCoverageReason: current.order[index]!.mandatoryCoverageReason,
  };
  const links = [[], ...regionalLinks(current.order, place, index)];
  let best = current;
  for (const link of links) {
    for (const linkFirst of link.length === 0 ? [true] : [true, false]) {
      const order = reconnectCandidate(current.order, index, place, link, linkFirst);
      const position = order.indexOf(place);
      if (detourRatio(order[position - 1]!, place, order[position + 1]!) > 2.5) continue;
      const score = scoreTour(order);
      if (score !== undefined && score < best.score - 0.01) best = { order, score };
    }
  }
  return best;
}

function replaceAdminDetours(initial: Tour, pool: Candidate[], config: GeneratorConfig, scoreTour: ScoreTour): Tour {
  let current = initial;
  for (let index = 1; index < current.order.length - 1; index++) {
    const options = replacementCandidates(current.order, index, pool, config);
    if (options.length === 0) continue;
    let best = current;
    for (const candidate of options) {
      const proposal = bestAdminDetourRepair(current, index, candidate, scoreTour);
      if (proposal.score < best.score) best = proposal;
    }
    current = best;
  }
  return current;
}

function isCaribbean(place: Candidate): boolean {
  return classifyRegion(place).subregion === 'Caribbean';
}

function regionalTerritoryStop(order: Candidate[], pool: Candidate[], config: GeneratorConfig, scoreTour: ScoreTour): Candidate[] {
  if (order.length >= 700 || order.some((place) => place.country === 'PR')) return order;
  const separation = new SeparationIndex({ minimumKm: config.minStopSeparationKm });
  order.forEach((place) => separation.add(place));
  const candidates = pool.filter((place) => place.country === 'PR' && separation.allows(place));
  let best: Tour | undefined;
  for (let index = 1; index < order.length; index++) {
    if (!isCaribbean(order[index - 1]!) || !isCaribbean(order[index]!)) continue;
    for (const place of candidates) {
      const proposed = [...order.slice(0, index), place, ...order.slice(index)];
      const score = scoreTour(proposed);
      if (score !== undefined && (!best || score - (place.population ?? 0) / 100_000 < best.score)) {
        best = { order: proposed, score: score - (place.population ?? 0) / 100_000 };
      }
    }
  }
  return best?.order ?? order;
}

export function polishRegionalTour(order: Candidate[], pool: Candidate[], config: GeneratorConfig,
  scoreTour: ScoreTour): Candidate[] {
  const score = scoreTour(order);
  if (score === undefined) return order;
  const clustered = relocateClusters({ order, score }, scoreTour);
  const covered = replaceAdminDetours(clustered, pool, config, scoreTour);
  return regionalTerritoryStop(covered.order, pool, config, scoreTour);
}
