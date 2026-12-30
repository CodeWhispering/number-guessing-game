import './style.css';
import {
  DIFFICULTIES,
  optimalAttempts,
  newGame,
  guess,
  attemptsLeft,
  score,
  updateRecords,
  restoreRecords,
  newGuesser,
  answer,
  undo,
} from './game.js';

const KEYS = { records: 'guess-game:records:v1', difficulty: 'guess-game:difficulty:v1' };
const MAX_COMPUTER_RANGE = 1_000_000_000;
const $ = (selector) => document.querySelector(selector);
const fmt = (n) => n.toLocaleString('pt-BR');

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {
    // Sem persistência.
  }
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatDuration(ms) {
  if (ms < 1000) return 'menos de 1 s';
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/* ================= Abas de modo ================= */

const tabs = [$('#tab-player'), $('#tab-computer')];

function selectMode(tab) {
  for (const other of tabs) {
    const active = other === tab;
    other.setAttribute('aria-selected', String(active));
    other.tabIndex = active ? 0 : -1;
    document.getElementById(other.getAttribute('aria-controls')).hidden = !active;
  }
}

for (const tab of tabs) tab.addEventListener('click', () => selectMode(tab));
$('.modes').addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  const next = tabs[(tabs.indexOf(document.activeElement) + 1) % 2];
  selectMode(next);
  next.focus();
});

/* ================= Você adivinha ================= */

const p = {
  difficulty: $('#difficulty'),
  prompt: $('#prompt'),
  lives: $('#lives'),
  form: $('#guess-form'),
  input: $('#guess-input'),
  button: $('#guess-button'),
  error: $('#guess-error'),
  feedback: $('#feedback'),
  feedbackTitle: $('#feedback-title'),
  feedbackDetail: $('#feedback-detail'),
  window: $('#track-window'),
  marks: $('#track-marks'),
  min: $('#track-min'),
  max: $('#track-max'),
  range: $('#track-range'),
  history: $('#history'),
  result: $('#result'),
  resultTitle: $('#result-title'),
  resultDetail: $('#result-detail'),
  again: $('#play-again'),
  records: $('#records'),
  optimalTip: $('#optimal-tip'),
};

let difficulty = DIFFICULTIES[read(KEYS.difficulty)] ? read(KEYS.difficulty) : 'normal';
let records = restoreRecords(read(KEYS.records));
let game = newGame(difficulty);

function buildDifficulty() {
  p.difficulty.replaceChildren(
    ...Object.entries(DIFFICULTIES).map(([key, d]) => {
      const button = element('button', 'pill');
      button.type = 'button';
      button.setAttribute('role', 'radio');
      button.dataset.key = key;
      button.append(element('b', null, d.label), element('small', null, `1–${fmt(d.max)}`));
      return button;
    }),
  );
}

function position(value) {
  return ((value - game.min) / (game.max - game.min)) * 100;
}

function renderPlayer() {
  for (const button of p.difficulty.children) {
    button.setAttribute('aria-checked', String(button.dataset.key === difficulty));
  }

  const d = DIFFICULTIES[difficulty];
  p.prompt.textContent = `Pensei em um número de ${fmt(d.min)} a ${fmt(d.max)}.`;
  p.optimalTip.textContent = `Com busca binária, ${optimalAttempts(d.min, d.max)} chutes sempre bastam neste nível. Você tem ${d.attempts}.`;

  const left = attemptsLeft(game);
  p.lives.replaceChildren(
    ...Array.from({ length: game.maxAttempts }, (_, i) => element('span', i < left ? 'life' : 'life life--used')),
  );
  p.lives.setAttribute('aria-label', `${left} de ${game.maxAttempts} tentativas restantes`);

  // Reta numérica: faixa ainda possível + marcas dos palpites.
  p.min.textContent = fmt(game.min);
  p.max.textContent = fmt(game.max);
  p.window.style.left = `${position(game.low)}%`;
  p.window.style.width = `${Math.max(0.6, position(game.high) - position(game.low))}%`;
  p.range.textContent = game.low === game.high ? `só pode ser ${fmt(game.low)}` : `entre ${fmt(game.low)} e ${fmt(game.high)}`;
  p.marks.replaceChildren(
    ...game.guesses.map((g) => {
      const mark = element('span', `mark mark--${g.direction}`);
      mark.style.left = `${position(g.value)}%`;
      mark.title = fmt(g.value);
      return mark;
    }),
  );

  p.history.replaceChildren(
    ...game.guesses.map((g) => {
      const item = element('li', `chip chip--${g.temperature.key}`);
      const arrow = { higher: '▲', lower: '▼', correct: '★' }[g.direction];
      item.append(element('b', null, fmt(g.value)), element('span', null, `${arrow} ${g.temperature.label}`));
      if (g.wasted) item.title = 'Este palpite estava fora do intervalo possível';
      return item;
    }),
  );

  const playing = game.status === 'playing';
  p.input.disabled = !playing;
  p.button.disabled = !playing;
  p.result.hidden = playing;
}

function renderFeedback(entry) {
  if (!entry) {
    p.feedback.dataset.direction = '';
    p.feedbackTitle.textContent = 'Faça seu primeiro chute';
    p.feedbackDetail.textContent = 'Dica: chutar no meio do intervalo é a estratégia mais rápida.';
    return;
  }
  p.feedback.dataset.direction = entry.direction;
  p.feedback.dataset.temperature = entry.temperature.key;
  const titles = { higher: `É maior que ${fmt(entry.value)}`, lower: `É menor que ${fmt(entry.value)}`, correct: `${fmt(entry.value)}! Acertou!` };
  p.feedbackTitle.textContent = titles[entry.direction];
  p.feedbackDetail.textContent = entry.wasted
    ? 'Esse chute já estava fora do intervalo possível: olhe a faixa clara na reta.'
    : entry.direction === 'correct'
      ? ''
      : entry.temperature.label;
  p.feedback.classList.remove('feedback--pop');
  void p.feedback.offsetWidth;
  p.feedback.classList.add('feedback--pop');
}

function renderResult() {
  if (game.status === 'won') {
    const { records: next, isRecord } = updateRecords(records, game);
    records = next;
    write(KEYS.records, records);
    const attempts = game.guesses.length;
    p.resultTitle.textContent = isRecord ? 'Novo recorde!' : 'Você venceu!';
    p.resultDetail.textContent = `${attempts} ${attempts === 1 ? 'tentativa' : 'tentativas'} em ${formatDuration(game.finishedAt - game.startedAt)} · ${fmt(score(game))} pontos`;
    p.result.dataset.outcome = 'won';
  } else if (game.status === 'lost') {
    p.resultTitle.textContent = 'Fim das tentativas';
    p.resultDetail.textContent = `O número era ${fmt(game.secret)}.`;
    p.result.dataset.outcome = 'lost';
  }
  renderRecords();
}

function renderRecords() {
  p.records.replaceChildren(
    ...Object.entries(DIFFICULTIES).map(([key, d]) => {
      const record = records[key];
      const li = element('li');
      li.append(
        element('span', null, d.label),
        element('b', null, record ? `${record.attempts} tent. · ${formatDuration(record.ms)}` : '—'),
      );
      return li;
    }),
  );
}

function restart(nextDifficulty = difficulty) {
  difficulty = nextDifficulty;
  write(KEYS.difficulty, difficulty);
  game = newGame(difficulty);
  p.error.textContent = '';
  p.input.value = '';
  p.input.maxLength = String(DIFFICULTIES[difficulty].max).length + 2;
  renderFeedback(null);
  renderPlayer();
  p.input.focus();
}

p.difficulty.addEventListener('click', (event) => {
  const button = event.target.closest('[data-key]');
  if (button && button.dataset.key !== difficulty) restart(button.dataset.key);
});

p.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const result = guess(game, p.input.value);
  if (result.error) {
    p.error.textContent = result.error;
    p.input.select();
    return;
  }
  p.error.textContent = '';
  game = result.state;
  p.input.value = '';
  renderFeedback(result.entry);
  renderPlayer();
  if (game.status !== 'playing') {
    renderResult();
    p.again.focus();
  } else {
    p.input.focus();
  }
});

p.again.addEventListener('click', () => restart());

document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'n' || event.target.closest('input')) return;
  if (!$('#player').hidden && game.status !== 'playing') restart();
});

/* ================= O computador adivinha ================= */

const c = {
  setup: $('#setup'),
  min: $('#range-min'),
  max: $('#range-max'),
  rangeError: $('#range-error'),
  rangeHint: $('#range-hint'),
  start: $('#computer-start'),
  bot: $('#bot'),
  round: $('#bot-round'),
  guess: $('#bot-guess'),
  range: $('#bot-range'),
  undo: $('#bot-undo'),
  restart: $('#bot-restart'),
  result: $('#bot-result'),
  resultTitle: $('#bot-result-title'),
  resultDetail: $('#bot-result-detail'),
  resultUndo: $('#bot-result-undo'),
  again: $('#bot-again'),
  log: $('#bot-log'),
};

let guesser = null;

function readRange() {
  const min = Number(c.min.value);
  const max = Number(c.max.value);
  if (!Number.isInteger(min) || !Number.isInteger(max)) return { error: 'Use números inteiros.' };
  if (min >= max) return { error: 'O início precisa ser menor que o fim.' };
  if (max - min > MAX_COMPUTER_RANGE) return { error: `Intervalo máximo de ${fmt(MAX_COMPUTER_RANGE)} números.` };
  return { min, max };
}

function renderRangeHint() {
  const range = readRange();
  c.rangeError.textContent = range.error ?? '';
  c.start.disabled = Boolean(range.error);
  c.rangeHint.textContent = range.error ? '' : `Vou precisar de no máximo ${optimalAttempts(range.min, range.max)} palpites.`;
}

function renderBot() {
  const show = (node, visible) => (node.hidden = !visible);
  show(c.setup, !guesser);
  show(c.bot, guesser?.status === 'playing');
  show(c.result, guesser && guesser.status !== 'playing');

  const replies = { higher: 'maior', lower: 'menor', correct: 'acertou' };
  c.log.replaceChildren(
    ...(guesser?.history ?? []).map((step, i) => element('li', `log__${step.reply}`, `${i + 1}. ${fmt(step.value)} → ${replies[step.reply]}`)),
  );
  if (!guesser) return;

  const max = optimalAttempts(guesser.min, guesser.max);
  if (guesser.status === 'playing') {
    c.round.textContent = `Palpite ${guesser.history.length + 1} de no máximo ${max}`;
    c.guess.textContent = fmt(guesser.current);
    c.range.textContent =
      guesser.low === guesser.high ? `Só pode ser ${fmt(guesser.low)}.` : `Ainda pode ser de ${fmt(guesser.low)} a ${fmt(guesser.high)} (${fmt(guesser.high - guesser.low + 1)} números).`;
    c.undo.disabled = guesser.history.length === 0;
  } else if (guesser.status === 'found') {
    const n = guesser.history.length;
    c.result.dataset.outcome = 'won';
    c.resultTitle.textContent = `Seu número é ${fmt(guesser.history.at(-1).value)}!`;
    c.resultDetail.textContent = `Descobri em ${n} ${n === 1 ? 'palpite' : 'palpites'} (o limite era ${max}).`;
  } else {
    c.result.dataset.outcome = 'lost';
    c.resultTitle.textContent = 'Hmm, tem algo errado…';
    c.resultDetail.textContent = 'Nenhum número combina com todas as suas respostas. Alguma resposta saiu trocada? Desfaça a última ou recomece.';
  }
}

c.min.addEventListener('input', renderRangeHint);
c.max.addEventListener('input', renderRangeHint);

c.start.addEventListener('click', () => {
  const range = readRange();
  if (range.error) return;
  guesser = newGuesser(range.min, range.max);
  renderBot();
});

c.bot.addEventListener('click', (event) => {
  const button = event.target.closest('[data-reply]');
  if (!button) return;
  guesser = answer(guesser, button.dataset.reply);
  renderBot();
});

for (const button of [c.undo, c.resultUndo]) {
  button.addEventListener('click', () => {
    guesser = undo(guesser);
    renderBot();
  });
}

for (const button of [c.restart, c.again]) {
  button.addEventListener('click', () => {
    guesser = null;
    renderBot();
  });
}

/* ================= Início ================= */

buildDifficulty();
renderRecords();
restart(difficulty);
renderRangeHint();
renderBot();
