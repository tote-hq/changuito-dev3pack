import { GAME_TITLE } from './title.ts';

/**
 * Shopper-facing words. The approved screens are the source.
 * Rioplatense, voseo. No em dash, no en dash.
 */

export const gameCopy = {
  title: GAME_TITLE,
  lead: 'Esquivá las góndolas, juntá productos y superá a Don Changuito para desbloquear tu premio.',
  badge: 'Vos vs. Don Changuito',
  close: 'Cerrar',
  challenge: 'Desafío en vivo',
  beatThis: 'Este es el puntaje que tenés que superar',
  pick: 'Elegí qué querés ganar:',
  play: 'Jugá ahora',
  arrows: 'Solo flechas',
  left: 'Izquierda',
  right: 'Derecha',
  howTo: 'Juntá los productos. Esquivá las góndolas.',
  howToTouch: 'Tocá un costado o deslizá para cambiar de carril.',
  crashNote: 'Si chocás, volvés a 0',
  callDanger: '¡Cambiá de carril!',
  callGrab: (n: number) => `Sumá +${n}`,
  callClear: 'Este carril está libre.',
  gathered: 'Juntaste',
  crashed: 'Chocaste',
  crashedLive: 'Chocaste. Terminaste con 0 pts.',
  passedRival: 'Pasaste a Don Changuito.',
  milestone: (n: number) => `Llevás ${n} pts.`,
  rivalNone: 'Sin rival',
  rivalNoneShort: 'Sin rival todavía',
  rivalNoneTitle: 'Todavía nadie jugó este pasillo',
  aisleOpen: (n: number) => `Pasillo #${n} · Si lo terminás, ganás`,
  youTag: 'Vos',
  rivalTag: 'Don Changuito',
  houseTag: 'Rival de la casa',
  houseCard: 'Don Changuito · Rival de la casa',
  houseScore: (n: number) => `Casa: ${n} pts`,
  houseMeta: (n: number) => `Pasillo #${n} · Nadie lo terminó todavía, superá a la casa`,
  won: 'Ganaste',
  winBadge: '¡Le ganaste a Don Changuito!',
  winLead: (n: number) => `Sumaste ${n} pts y quedaste adelante.`,
  loseKicker: 'Casi',
  loseCrashTitle: 'Otra vuelta y lo lográs',
  loseCrashLead: 'Chocaste y volvés a 0 pts. Probá de nuevo: el pasillo es el mismo.',
  loseBehindTitle: 'Estuviste muy cerca',
  loseBehindLead: (n: number) => `Te ${n === 1 ? 'faltó 1 pt' : `faltaron ${n} pts`} para ganarle a Don Changuito.`,
  vs: 'VS',
  rewardKicker: 'Premio desbloqueado',
  another: 'Jugar otra vez',
  goShop: 'Ir a comprar',
  youScore: (n: number) => `Vos: ${n} pts`,
  rivalScore: (n: number) => `Don Changuito: ${n} pts`,
  pts: (n: number) => `${n} pts`,
  aisle: (n: number) => `Pasillo #${n}`,
  aisleMeta: (n: number) => `Pasillo #${n} · Este es el puntaje que tenés que superar`,
  clock: (secondsLeft: number) => {
    const total = Math.max(0, Math.ceil(secondsLeft));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  },
  askSentence: (name: string) => `Quiero comprar ${name}.`,
  openFail: 'No se pudo abrir la góndola. Probá de nuevo.',
  saving: 'Guardando tu corrida...',
  saveFail: 'No se pudo guardar la corrida. Así no se abre el premio.',
  saveRetry: 'Reintentar',
  watchMissing: 'Esta corrida no está.',
  watching: 'Estás mirando la corrida.',
  loading: 'Abriendo la góndola.',
  behind: 'Don Changuito quedó adelante.',
};

export const LAUNCHER_LABEL = 'Jugá ahora';

/** Standalone page: the shop where the cart gets built. */
export const SHOP_URL = 'https://sol.changuito.me/';
