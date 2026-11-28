import { PRIZE_HARD_CAP_ARS, PRIZE_LIST_MAX_ARS } from './constants.ts';

/**
 * Collectibles on the aisle, and the prizes a score unlocks.
 *
 * Prize prices are the Día list checked on 28 November 2026. Every prize
 * stays under PRIZE_LIST_MAX_ARS. The engine drops a prize above
 * PRIZE_HARD_CAP_ARS, and it drops coffee under any name. Prices stay off
 * the screen.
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
    id: 'cepita-naranja',
    name: 'Jugo Cepita del Valle Naranja 1 L',
    sku: '27313',
    priceArs: 1533,
    points: 40,
  },
  {
    id: 'yerba-playadito',
    name: 'Yerba Mate Playadito Suave 500 g',
    sku: '269578',
    priceArs: 2250,
    points: 40,
  },
];

/** The two rubros on the start screen. Prices stay off the screen. */
export const PRIZE_CATEGORIES = [
  {
    id: 'yerba',
    title: 'Yerba y galletitas',
    selected: 'Seleccionado',
    idle: 'Tocá para elegir',
    kicker: 'Yerba y galletitas',
    headline: 'Listo para tu primer carrito',
    body: 'Yerba Playadito de 500 g lista para sumar a tu primer carrito.',
    askName: 'Yerba Mate Playadito Suave 500 g',
    priceArs: 2250,
    sku: '269578',
  },
  {
    id: 'jugos',
    title: 'Jugos y snacks',
    selected: 'Seleccionado',
    idle: 'Tocá para elegir',
    kicker: 'Jugos y snacks',
    headline: 'Listo para tu primer carrito',
    body: 'Cepita naranja de 1 L lista para sumar a tu primer carrito.',
    askName: 'Jugo Cepita del Valle Naranja 1 L',
    priceArs: 1533,
    sku: '27313',
  },
] as const;

export type PrizeCategoryId = (typeof PRIZE_CATEGORIES)[number]['id'];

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
