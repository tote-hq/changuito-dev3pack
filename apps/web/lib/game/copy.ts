/**
 * Shopper-facing words. The approved screens are the source.
 * Rioplatense, voseo. No em dash, no en dash.
 */

export const gameCopy = {
  title: 'Los 60 segundos del Changuito',
  lead: 'Esquivá las góndolas, juntá productos y superá a Don Changuito para desbloquear tu premio.',
  badge: 'Vos vs. Don Changuito',
  close: 'Cerrar',
  challenge: 'Desafío en vivo',
  beatThis: 'Este es el puntaje que tenés que superar',
  pick: 'Elegí qué querés ganar:',
  play: 'Jugá ahora (60 s)',
  arrows: 'Solo flechas',
  left: 'Izquierda',
  right: 'Derecha',
  howTo: 'Juntá los productos. Esquivá las góndolas.',
  crashNote: 'Si chocás, volvés a 0',
  callDanger: '¡Cambiá de carril!',
  callGrab: (n: number) => `Sumá +${n}`,
  callClear: 'Este carril está libre.',
  gathered: 'Juntaste',
  crashKept: 'Esto es lo que juntaste. El choque lo deja en 0.',
  youTag: 'Vos',
  rivalTag: 'Don Changuito',
  won: 'Ganaste',
  winBadge: '¡Le ganaste a Don Changuito!',
  rewardKicker: 'Premio desbloqueado',
  startPurchase: 'Empezá tu compra en Changuito',
  another: 'Jugar otro pasillo',
  watchRival: 'Ver la jugada de Don Changuito',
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
  replayNote: 'La jugada de Don Changuito queda en este pasillo.',
  openFail: 'No se pudo abrir la góndola. Probá de nuevo.',
  saveFail: 'No se pudo guardar la corrida. Así no se abre el premio.',
  watchMissing: 'Esta corrida no está.',
  watching: 'Estás mirando la corrida.',
  loading: 'Abriendo la góndola.',
  behind: 'Don Changuito quedó adelante.',
  crash: 'Chocaste. Los puntos volvieron a cero.',
};

export const LAUNCHER_LABEL = 'Jugá los 60 segundos';
