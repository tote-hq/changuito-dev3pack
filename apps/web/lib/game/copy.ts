/**
 * Shopper-facing words for the minute. Rioplatense, voseo.
 * The English block is only the button on the shop, which follows the app language.
 */

export const gameCopy = {
  title: 'Los 60 segundos del Changuito',
  lead: 'Empujá el changuito, esquivá las góndolas y juntá productos.',
  play: 'Jugá',
  again: 'Jugá de nuevo',
  left: 'Izquierda',
  right: 'Derecha',
  you: 'Vos',
  rival: 'Don Changuito',
  scoreLabel: 'Vos vs. Don Changuito',
  crash: 'Chocaste. Los puntos volvieron a cero.',
  finished: (score: number) => `Se cumplió el minuto. Sumaste ${score} puntos.`,
  pickup: (name: string, score: number) => `Juntaste ${name}. Van ${score} puntos.`,
  noRival: 'Don Changuito todavía no corrió esta góndola.',
  need: (n: number, name: string) => `Te faltan ${n} puntos para ${name}.`,
  unlocked: (name: string) => `Desbloqueaste ${name}.`,
  beat: 'Le ganaste a Don Changuito.',
  behind: 'Don Changuito quedó adelante.',
  instructions:
    'El changuito avanza solo. Con las flechas o los botones cambiás de carril. Si chocás, los puntos vuelven a cero.',
  saveFail: 'No se pudo guardar la corrida. Así no se abre el premio.',
  openFail: 'No se pudo abrir la góndola. Probá de nuevo.',
  watchMissing: 'Esta corrida no está.',
  watching: 'Estás mirando la corrida.',
  loading: 'Abriendo la góndola.',
  aisle: 'Góndola',
  shelf: 'Góndola',
  ask: 'Pedir este premio',
  askSentence: (name: string) => `Quiero comprar ${name}.`,
  time: 'Tiempo',
  seconds: (n: number) => `${n} s`,
  points: (n: number) => `${n} puntos`,
};

export const launcherCopy = {
  es: {
    open: 'Jugá los 60 segundos',
    title: 'Los 60 segundos del Changuito',
    ask: 'Pedir este premio',
    frame: 'Juego de los 60 segundos',
  },
  en: {
    open: 'Play the 60 seconds',
    title: '60 seconds of Changuito',
    ask: 'Ask for this prize',
    frame: '60 second game',
  },
} as const;
