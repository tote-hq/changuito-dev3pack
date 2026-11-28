import { PRIZE_HARD_CAP_ARS, PRIZE_LIST_MAX_ARS } from './constants.ts';

/**
 * Collectibles on the aisle, and the prizes a score unlocks.
 *
 * Prices here are placeholders. The final list arrives with the design.
 * Every prize stays under PRIZE_LIST_MAX_ARS. The engine drops a prize
 * above PRIZE_HARD_CAP_ARS, and it drops coffee under any name.
 */

export interface Collectible {
  id: string;
  name: string;
  points: number;
}

export interface Prize {
  id: string;
  name: string;
  sku: string;
  priceArs: number;
  points: number;
}

export const COLLECTIBLES: readonly Collectible[] = [
  { id: 'leche', name: 'Leche', points: 10 },
  { id: 'pan', name: 'Pan', points: 8 },
  { id: 'yerba', name: 'Yerba', points: 15 },
  { id: 'fideos', name: 'Fideos', points: 12 },
  { id: 'arroz', name: 'Arroz', points: 10 },
  { id: 'galletitas', name: 'Galletitas', points: 6 },
  { id: 'queso', name: 'Queso', points: 14 },
  { id: 'huevos', name: 'Huevos', points: 9 },
];

export const PRIZES: readonly Prize[] = [
  {
    id: 'galletitas',
    name: 'Galletitas surtidas',
    sku: 'PLACEHOLDER-GALLETITAS',
    priceArs: 1800,
    points: 40,
  },
  {
    id: 'fideos',
    name: 'Fideos secos 500 g',
    sku: 'PLACEHOLDER-FIDEOS',
    priceArs: 1600,
    points: 80,
  },
  {
    id: 'arroz',
    name: 'Arroz 1 kg',
    sku: 'PLACEHOLDER-ARROZ',
    priceArs: 1900,
    points: 120,
  },
  {
    id: 'yerba',
    name: 'Yerba mate 1 kg',
    sku: 'PLACEHOLDER-YERBA',
    priceArs: 3500,
    points: 180,
  },
  {
    id: 'aceite',
    name: 'Aceite de girasol 900 ml',
    sku: 'PLACEHOLDER-ACEITE',
    priceArs: 3200,
    points: 240,
  },
];

const COFFEE = /caf[eé]|coffee|cappuccino|latte/i;

export function isLegalPrize(prize: Prize): boolean {
  return (
    prize.priceArs > 0 &&
    prize.priceArs <= PRIZE_HARD_CAP_ARS &&
    prize.points > 0 &&
    !COFFEE.test(prize.name) &&
    !COFFEE.test(prize.id) &&
    !COFFEE.test(prize.sku)
  );
}

export function legalPrizes(prizes: readonly Prize[] = PRIZES): Prize[] {
  return prizes.filter(isLegalPrize);
}

/** Highest legal prize the score clears, or null. */
export function prizeFor(score: number, prizes: readonly Prize[] = PRIZES): Prize | null {
  let won: Prize | null = null;
  for (const prize of legalPrizes(prizes)) {
    if (score >= prize.points && (!won || prize.points > won.points)) won = prize;
  }
  return won;
}

export function nextPrize(score: number, prizes: readonly Prize[] = PRIZES): Prize | null {
  let next: Prize | null = null;
  for (const prize of legalPrizes(prizes)) {
    if (prize.points > score && (!next || prize.points < next.points)) next = prize;
  }
  return next;
}

/** Problems in the configured list. Empty means the list can ship. */
export function prizeListProblems(prizes: readonly Prize[] = PRIZES): string[] {
  const problems: string[] = [];
  for (const prize of prizes) {
    if (!isLegalPrize(prize)) problems.push(`${prize.id} is not a legal prize`);
    if (prize.priceArs >= PRIZE_LIST_MAX_ARS) problems.push(`${prize.id} is not under ${PRIZE_LIST_MAX_ARS} ARS`);
    if (prize.priceArs > PRIZE_HARD_CAP_ARS) problems.push(`${prize.id} is over the hard cap`);
  }
  return problems;
}
