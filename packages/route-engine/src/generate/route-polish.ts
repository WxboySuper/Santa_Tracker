import { haversineKm } from '../geo';
import { admin1UnitFor } from './admin1';
import { classifyRegion } from './regions';
import { SeparationIndex } from './order-shared';
import { detourRatio } from './sweep';
import type { Candidate, GeneratorConfig } from './types';

type ScoreTour = (tour: Candidate[]) => number | undefined;
type Span = { start: number; end: number };
type Tour = { order: Candidate[]; score: number };
type RankedMove = { index: number; savedKm: number };

const OPTIONAL_LEG_LIMIT_KM = 2_500;
const LONG_LEG_LIMIT_KM = 5_000;
const MAX_SPAN_LENGTH = 12;

function edgeAllowed(from: Candidate, to: Candidate, km: number): boolean {
  if (km <= OPTIONAL_LEG_LIMIT_KM) return true;
  return Boolean(from.mandatoryCoverageStop && to.mandatoryCoverageStop);
}

function edgeKm(from: Candidate, to: Candidate): number {
  const km = haversineKm(from, to);
  if (!edgeAllowed(from, to, km)) return Infinity;
  return km > LONG_LEG_LIMIT_KM ? km + 10_000 : km;
}

function spansAt(order: Candidate[], cut: number): Span[] {
  if (cut === 0) return [];
  if (haversineKm(order[cut - 1]!, order[cut]!) <= OPTIONAL_LEG_LIMIT_KM) return [];
  return Array.from({ length: MAX_SPAN_LENGTH }, (_, offset) => offset + 1)
    .flatMap((length) => [{ start: cut - length, end: cut }, { start: cut, end: cut + length }])
    .filter(({ start, end }) => start > 0 && end < order.length);
}

function clusterSpans(order: Candidate[]): Span[] {
  return order.flatMap((_place, cut) => spansAt(order, cut));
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

function reconnectCandidate(order: Candidate[], index: number, replacement: Candidate[]): Candidate[] {
  return order.flatMap((stop, stopIndex) => {
    if (stopIndex === index) return replacement;
    return replacement.includes(stop) ? [] : [stop];
  });
}

function lowestScore(best: Tour, proposed: Tour): Tour {
  return proposed.score < best.score ? proposed : best;
}

function improvesAdminDetour(order: Candidate[], place: Candidate): boolean {
  const index = order.indexOf(place);
  return detourRatio(order[index - 1]!, place, order[index + 1]!) <= 2.5;
}

function bestAdminDetourRepair(current: Tour, index: number, candidate: Candidate, scoreTour: ScoreTour): Tour {
  const place = {
    ...candidate,
    mandatoryCoverageStop: true,
    mandatoryCoverageReason: current.order[index]!.mandatoryCoverageReason,
  };
  const replacements = [[place], ...regionalLinks(current.order, place, index)
    .flatMap((link) => [[...link, place], [place, ...link]])];
  let best = current;
  for (const replacement of replacements) {
    const order = reconnectCandidate(current.order, index, replacement);
    if (!improvesAdminDetour(order, place)) continue;
    const score = scoreTour(order);
    if (score === undefined) continue;
    if (score < best.score - 0.01) best = { order, score };
  }
  return best;
}

function replaceAdminDetours(initial: Tour, pool: Candidate[], config: GeneratorConfig, scoreTour: ScoreTour): Tour {
  let current = initial;
  for (let index = 1; index < current.order.length - 1; index++) {
    current = replacementCandidates(current.order, index, pool, config)
      .map((candidate) => bestAdminDetourRepair(current, index, candidate, scoreTour))
      .reduce(lowestScore, current);
  }
  return current;
}

function isCaribbean(place: Candidate): boolean {
  return classifyRegion(place).subregion === 'Caribbean';
}

function isPuertoRico(place: Candidate): boolean {
  return place.country === 'PR';
}

function regionalTerritoryCandidates(order: Candidate[], pool: Candidate[], minimumKm: number): Candidate[] {
  const separation = new SeparationIndex({ minimumKm });
  order.forEach((place) => separation.add(place));
  return pool.filter(isPuertoRico).filter((place) => separation.allows(place));
}

function caribbeanInsertionIndexes(order: Candidate[]): number[] {
  return order.slice(1).flatMap((place, index) => {
    if (!isCaribbean(place)) return [];
    return isCaribbean(order[index]!) ? [index + 1] : [];
  });
}

function scoreTerritoryInsertion(order: Candidate[], index: number, place: Candidate, scoreTour: ScoreTour): Tour | undefined {
  const proposed = [...order.slice(0, index), place, ...order.slice(index)];
  const score = scoreTour(proposed);
  if (score === undefined) return undefined;
  return { order: proposed, score: score - (place.population ?? 0) / 100_000 };
}

function regionalTerritoryStop(order: Candidate[], pool: Candidate[], config: GeneratorConfig, scoreTour: ScoreTour): Candidate[] {
  if (order.length >= 700) return order;
  if (order.some(isPuertoRico)) return order;
  const candidates = regionalTerritoryCandidates(order, pool, config.minStopSeparationKm);
  const proposals = caribbeanInsertionIndexes(order)
    .flatMap((index) => candidates.map((place) => scoreTerritoryInsertion(order, index, place, scoreTour)))
    .filter((proposal) => proposal !== undefined);
  return proposals.reduce(lowestScore, { order, score: Infinity }).order;
}

export function polishRegionalTour(order: Candidate[], pool: Candidate[], config: GeneratorConfig,
  scoreTour: ScoreTour): Candidate[] {
  const score = scoreTour(order);
  if (score === undefined) return order;
  const clustered = relocateClusters({ order, score }, scoreTour);
  const covered = replaceAdminDetours(clustered, pool, config, scoreTour);
  return regionalTerritoryStop(covered.order, pool, config, scoreTour);
}
