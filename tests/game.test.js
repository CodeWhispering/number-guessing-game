import { describe, it, expect } from 'vitest';
import {
  DIFFICULTIES,
  optimalAttempts,
  secureRandomInt,
  newGame,
  guess,
  parseGuess,
  temperature,
  attemptsLeft,
  score,
  updateRecords,
  restoreRecords,
  newGuesser,
  answer,
  undo,
} from '../src/game.js';

const fixed = (value) => () => value;

describe('secureRandomInt', () => {
  it('fica no intervalo e cobre todos os valores', () => {
    const seen = new Set();
    for (let i = 0; i < 2000; i += 1) {
      const n = secureRandomInt(1, 6);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(6);
      seen.add(n);
    }
    expect(seen.size).toBe(6);
  });

  it('valida o intervalo', () => {
    expect(() => secureRandomInt(5, 1)).toThrow(RangeError);
  });
});

describe('optimalAttempts', () => {
  it.each([
    [1, 50, 6],
    [1, 100, 7],
    [1, 1000, 10],
    [1, 10000, 14],
  ])('[%i, %i] → %i', (min, max, expected) => {
    expect(optimalAttempts(min, max)).toBe(expected);
  });

  it('as tentativas de cada dificuldade são suficientes para quem joga perfeitamente', () => {
    for (const { min, max, attempts } of Object.values(DIFFICULTIES)) {
      expect(attempts).toBeGreaterThanOrEqual(optimalAttempts(min, max));
    }
  });
});

describe('você adivinha', () => {
  const start = () => newGame('normal', { random: fixed(42), now: 0 });

  it('responde maior/menor e estreita o intervalo possível', () => {
    let { state, entry } = guess(start(), '50', 1000);
    expect(entry.direction).toBe('lower');
    expect(state).toMatchObject({ low: 1, high: 49, status: 'playing' });

    ({ state, entry } = guess(state, '30', 2000));
    expect(entry.direction).toBe('higher');
    expect(state).toMatchObject({ low: 31, high: 49 });
    expect(attemptsLeft(state)).toBe(5);
  });

  it('vence ao acertar e registra o tempo', () => {
    const { state } = guess(start(), '42', 9000);
    expect(state.status).toBe('won');
    expect(state.finishedAt).toBe(9000);
  });

  it('perde ao esgotar as tentativas', () => {
    let state = start();
    for (const n of [1, 2, 3, 4, 5, 6, 7]) ({ state } = guess(state, String(n)));
    expect(state.status).toBe('lost');
    expect(guess(state, '42').error).toBe('O jogo já terminou.');
  });

  it('marca palpites fora do intervalo já descartado', () => {
    let { state } = guess(start(), '50');
    const result = guess(state, '70');
    expect(result.entry.wasted).toBe(true);
  });

  it('não gasta tentativa com entrada inválida ou repetida', () => {
    let { state } = guess(start(), '50');
    for (const [raw, message] of [
      ['', 'Digite um número.'],
      ['abc', 'Use apenas números inteiros.'],
      ['4,5', 'Use apenas números inteiros.'],
      ['0', 'O número está entre 1 e 100.'],
      ['101', 'O número está entre 1 e 100.'],
      ['50', 'Você já tentou 50.'],
    ]) {
      const result = guess(state, raw);
      expect(result.error).toBe(message);
      expect(result.state.guesses).toHaveLength(1);
    }
  });

  it('aceita ponto como separador de milhar', () => {
    const game = newGame('expert', { random: fixed(5000) });
    expect(parseGuess(game, '1.234')).toMatchObject({ ok: true, value: 1234 });
  });

  it('dificuldade desconhecida', () => {
    expect(() => newGame('impossivel')).toThrow(RangeError);
  });
});

describe('temperatura', () => {
  it.each([
    [0, 'correct'],
    [2, 'burning'],
    [5, 'hot'],
    [12, 'warm'],
    [25, 'cold'],
    [80, 'freezing'],
  ])('distância %i em 1–100 → %s', (distance, key) => {
    expect(temperature(distance, 1, 100).key).toBe(key);
  });

  it('é relativa ao tamanho do intervalo', () => {
    expect(temperature(15, 1, 1000).key).toBe('burning');
    expect(temperature(15, 1, 50).key).toBe('cold');
  });
});

describe('pontuação e recordes', () => {
  it('pontua mais quem acerta com menos tentativas', () => {
    const quick = guess(newGame('normal', { random: fixed(42) }), '42').state;
    let slow = newGame('normal', { random: fixed(42) });
    for (const n of ['10', '20', '30', '40', '41', '42']) ({ state: slow } = guess(slow, n));
    expect(score(quick)).toBeGreaterThan(score(slow));
    expect(score({ ...slow, status: 'lost' })).toBe(0);
  });

  it('guarda o melhor resultado (menos tentativas, depois menor tempo)', () => {
    const win = (attempts, ms) => ({
      status: 'won',
      difficulty: 'normal',
      guesses: Array(attempts).fill({}),
      startedAt: 0,
      finishedAt: ms,
    });
    let { records, isRecord } = updateRecords({}, win(5, 30_000));
    expect(isRecord).toBe(true);
    ({ records, isRecord } = updateRecords(records, win(6, 1000)));
    expect(isRecord).toBe(false);
    ({ records, isRecord } = updateRecords(records, win(5, 20_000)));
    expect(isRecord).toBe(true);
    expect(records.normal).toMatchObject({ attempts: 5, ms: 20_000 });
    expect(updateRecords(records, { ...win(1, 1), status: 'lost' }).isRecord).toBe(false);
  });

  it('restoreRecords descarta lixo', () => {
    expect(restoreRecords('{x')).toEqual({});
    expect(restoreRecords({ normal: { attempts: 0, ms: 1 }, easy: { attempts: 3, ms: 900, at: 1 } })).toEqual({
      easy: { attempts: 3, ms: 900, at: 1 },
    });
  });
});

describe('o computador adivinha', () => {
  /** Simula um jogador honesto que pensou em `target`. */
  function play(target, min, max) {
    let state = newGuesser(min, max);
    while (state.status === 'playing') {
      const reply = target === state.current ? 'correct' : target > state.current ? 'higher' : 'lower';
      state = answer(state, reply);
    }
    return state;
  }

  it('sempre acha o número dentro do limite da busca binária', () => {
    for (let target = 1; target <= 100; target += 1) {
      const state = play(target, 1, 100);
      expect(state.status).toBe('found');
      expect(state.history.at(-1).value).toBe(target);
      expect(state.history.length).toBeLessThanOrEqual(optimalAttempts(1, 100));
    }
  });

  it('funciona nos extremos de intervalos grandes', () => {
    for (const target of [1, 9999, 10000]) {
      expect(play(target, 1, 10000).history.length).toBeLessThanOrEqual(optimalAttempts(1, 10000));
    }
  });

  it('detecta respostas contraditórias', () => {
    let state = newGuesser(1, 10); // palpite 5
    state = answer(state, 'higher'); // 6..10 → 8
    state = answer(state, 'lower'); // 6..7 → 6
    state = answer(state, 'lower'); // nada < 6 e > 5
    expect(state.status).toBe('contradiction');
    expect(state.current).toBeNull();
  });

  it('desfaz a última resposta', () => {
    let state = answer(answer(newGuesser(1, 100), 'higher'), 'lower');
    const undone = undo(state);
    expect(undone.history).toHaveLength(1);
    expect(undone).toMatchObject({ low: 51, high: 100, current: 75 });
    expect(undo(newGuesser(1, 100))).toEqual(newGuesser(1, 100));
  });

  it('recupera de uma contradição com desfazer', () => {
    let state = answer(answer(answer(newGuesser(1, 10), 'higher'), 'lower'), 'lower');
    state = undo(state);
    expect(state.status).toBe('playing');
    expect(state.current).toBe(6);
  });

  it('valida entradas', () => {
    expect(() => newGuesser(10, 1)).toThrow(RangeError);
    expect(() => answer(newGuesser(1, 10), 'talvez')).toThrow(RangeError);
  });
});
