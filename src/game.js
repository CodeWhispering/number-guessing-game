/**
 * Regras do jogo, sem DOM. Dois modos:
 *   - Você adivinha: o jogo sorteia um número e responde "maior"/"menor".
 *   - O computador adivinha: busca binária sobre o intervalo ainda possível.
 */

export const DIFFICULTIES = {
  easy: { label: 'Fácil', min: 1, max: 50, attempts: 10 },
  normal: { label: 'Normal', min: 1, max: 100, attempts: 7 },
  hard: { label: 'Difícil', min: 1, max: 1000, attempts: 10 },
  expert: { label: 'Expert', min: 1, max: 10000, attempts: 14 },
};

/** Tentativas que a busca binária precisa, no pior caso, para um intervalo [min, max]. */
export function optimalAttempts(min, max) {
  return Math.ceil(Math.log2(max - min + 2));
}

/** Inteiro uniforme em [min, max] com Web Crypto (amostragem por rejeição). */
export function secureRandomInt(min, max) {
  const range = max - min + 1;
  if (!Number.isInteger(range) || range < 1 || range > 2 ** 32) throw new RangeError('Intervalo inválido');
  const limit = 2 ** 32 - (2 ** 32 % range);
  const buffer = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(buffer);
  while (buffer[0] >= limit);
  return min + (buffer[0] % range);
}

/* ================= Você adivinha ================= */

export function newGame(difficultyKey, { random = secureRandomInt, now = Date.now() } = {}) {
  const difficulty = DIFFICULTIES[difficultyKey];
  if (!difficulty) throw new RangeError(`Dificuldade desconhecida: ${difficultyKey}`);
  const { min, max, attempts } = difficulty;
  return {
    difficulty: difficultyKey,
    min,
    max,
    maxAttempts: attempts,
    secret: random(min, max),
    low: min, // menor valor ainda possível
    high: max, // maior valor ainda possível
    guesses: [],
    status: 'playing',
    startedAt: now,
    finishedAt: null,
  };
}

/** Classifica a distância até o segredo em relação ao tamanho do intervalo. */
export function temperature(distance, min, max) {
  const ratio = distance / (max - min + 1);
  if (distance === 0) return { key: 'correct', label: 'Acertou!' };
  if (ratio <= 0.02) return { key: 'burning', label: 'Pelando!' };
  if (ratio <= 0.05) return { key: 'hot', label: 'Quente' };
  if (ratio <= 0.15) return { key: 'warm', label: 'Morno' };
  if (ratio <= 0.3) return { key: 'cold', label: 'Frio' };
  return { key: 'freezing', label: 'Congelando' };
}

/** Lê o que o jogador digitou e valida antes de gastar uma tentativa. */
export function parseGuess(state, raw) {
  const text = String(raw ?? '').trim().replace(/\./g, '');
  if (text === '') return { ok: false, message: 'Digite um número.' };
  if (!/^-?\d+$/.test(text)) return { ok: false, message: 'Use apenas números inteiros.' };
  const value = Number(text);
  if (value < state.min || value > state.max) {
    return { ok: false, message: `O número está entre ${state.min} e ${state.max}.` };
  }
  if (state.guesses.some((g) => g.value === value)) {
    return { ok: false, message: `Você já tentou ${value}.` };
  }
  return { ok: true, value, wasted: value < state.low || value > state.high };
}

/**
 * Registra um palpite válido.
 * `wasted` indica um palpite fora do intervalo já descartado pelas dicas anteriores.
 */
export function guess(state, raw, now = Date.now()) {
  if (state.status !== 'playing') return { state, error: 'O jogo já terminou.' };
  const parsed = parseGuess(state, raw);
  if (!parsed.ok) return { state, error: parsed.message };

  const { value, wasted } = parsed;
  const direction = value === state.secret ? 'correct' : value < state.secret ? 'higher' : 'lower';
  const entry = {
    value,
    direction,
    wasted,
    temperature: temperature(Math.abs(value - state.secret), state.min, state.max),
  };
  const guesses = [...state.guesses, entry];

  let { low, high } = state;
  if (direction === 'higher') low = Math.max(low, value + 1);
  if (direction === 'lower') high = Math.min(high, value - 1);

  let status = 'playing';
  if (direction === 'correct') status = 'won';
  else if (guesses.length >= state.maxAttempts) status = 'lost';

  return {
    state: { ...state, guesses, low, high, status, finishedAt: status === 'playing' ? null : now },
    entry,
  };
}

export function attemptsLeft(state) {
  return state.maxAttempts - state.guesses.length;
}

/** Pontuação: tentativas que sobraram + bônus por terminar no ótimo da busca binária. */
export function score(state) {
  if (state.status !== 'won') return 0;
  const left = attemptsLeft(state);
  const optimal = optimalAttempts(state.min, state.max);
  const efficiency = Math.max(0, optimal - state.guesses.length + 1);
  return 100 * (left + 1) + 50 * efficiency;
}

/* ================= Recordes ================= */

/** Guarda o melhor resultado por dificuldade: menos tentativas; empate → menor tempo. */
export function updateRecords(records, state) {
  if (state.status !== 'won') return { records, isRecord: false };
  const result = {
    attempts: state.guesses.length,
    ms: state.finishedAt - state.startedAt,
    at: state.finishedAt,
  };
  const current = records[state.difficulty];
  const better =
    !current || result.attempts < current.attempts || (result.attempts === current.attempts && result.ms < current.ms);
  return better ? { records: { ...records, [state.difficulty]: result }, isRecord: true } : { records, isRecord: false };
}

export function restoreRecords(raw) {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const records = {};
    for (const key of Object.keys(DIFFICULTIES)) {
      const r = data?.[key];
      if (r && Number.isInteger(r.attempts) && r.attempts > 0 && Number.isFinite(r.ms) && r.ms >= 0) records[key] = r;
    }
    return records;
  } catch {
    return {};
  }
}

/* ================= O computador adivinha ================= */

export function newGuesser(min, max) {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min >= max) throw new RangeError('Intervalo inválido');
  const state = { min, max, low: min, high: max, history: [], status: 'playing', current: null };
  return { ...state, current: midpoint(state.low, state.high) };
}

function midpoint(low, high) {
  return Math.floor((low + high) / 2);
}

/**
 * Responde ao palpite do computador.
 * @param {'higher'|'lower'|'correct'} answer o número pensado é maior, menor ou igual ao palpite
 */
export function answer(state, reply) {
  if (state.status !== 'playing') return state;
  if (!['higher', 'lower', 'correct'].includes(reply)) throw new RangeError(`Resposta inválida: ${reply}`);

  const history = [...state.history, { value: state.current, reply }];
  if (reply === 'correct') return { ...state, history, status: 'found' };

  const low = reply === 'higher' ? state.current + 1 : state.low;
  const high = reply === 'lower' ? state.current - 1 : state.high;

  // Nenhum número satisfaz todas as respostas: o jogador se enganou (ou mudou de ideia).
  if (low > high) return { ...state, history, low, high, status: 'contradiction', current: null };
  return { ...state, history, low, high, current: midpoint(low, high) };
}

/** Desfaz a última resposta (útil depois de um clique errado). */
export function undo(state) {
  if (state.history.length === 0) return state;
  return state.history
    .slice(0, -1)
    .reduce((current, step) => answer(current, step.reply), newGuesser(state.min, state.max));
}
