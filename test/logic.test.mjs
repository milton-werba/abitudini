import test from 'node:test';
import assert from 'node:assert/strict';
import { status, ranked, addDays, diffDays, parseBackup, initialState, setAnswer, SKIP } from '../logic.js';

const T = '2026-03-31';
const H = (freq, since = '2026-01-01') => ({ id: 'h', since, freq, options: [{ id: 'y', done: true }, { id: 'n', done: false }] });
const ans = (o) => Object.fromEntries(Object.entries(o).map(([ago, a]) => [addDays(T, -ago), { h: a }]));
const every = (n) => ({ type: 'every', n }), week = (n) => ({ type: 'week', n });

test('date: cambio ora, anno, bisestile', () => {
  assert.equal(diffDays('2026-03-28', '2026-03-30'), 2);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});
test('ogni giorno: oggi, ieri, due giorni fa', () => {
  assert.equal(status(H(every(1)), ans({ 0: 'y' }), T).level, 0);
  assert.equal(status(H(every(1)), ans({ 1: 'y' }), T).level, 1);
  assert.equal(status(H(every(1)), ans({ 2: 'y', 1: 'n' }), T).level, 2);
});
test('ogni 3 giorni', () => {
  assert.deepEqual([2, 3, 4].map((d) => status(H(every(3)), ans({ [d]: 'y' }), T).level), [0, 1, 2]);
});
test('non previsto ferma l\'orologio, non risposto no', () => {
  assert.equal(status(H(every(1)), ans({ 3: 'y', 2: SKIP, 1: SKIP }), T).level, 1);
  const s = status(H(every(1)), ans({ 3: 'y' }), T);
  assert.equal(s.level, 2); assert.equal(s.unanswered, 2);
});
test('nuova o ripresa non parte trascurata', () => {
  assert.equal(status(H(every(1), T), {}, T).level, 1);
  assert.equal(status(H(every(3), T), ans({ 40: 'y' }), T).level, 0);
  assert.equal(status(H(week(3), T), {}, T).level, 0);
});
test('volte a settimana', () => {
  assert.equal(status(H(week(3)), ans({ 1: 'y', 3: 'y', 5: 'y' }), T).level, 0);
  assert.equal(status(H(week(3)), ans({ 3: 'y', 5: 'y', 7: 'y' }), T).level, 1);
  assert.equal(status(H(week(3)), ans({ 5: 'y' }), T).level, 2);
  assert.equal(status(H(week(1)), ans({ 8: 'y' }), T).level, 2);
});
test('ordine e pausa', () => {
  const a = { ...H(every(1)), id: 'a' }, b = { ...H(every(1)), id: 'b' }, c = { ...H(every(1)), id: 'c', paused: true };
  const r = ranked({ habits: [a, b, c], answers: { [T]: { a: 'y' }, [addDays(T, -5)]: { b: 'y' } } }, T);
  assert.deepEqual(r.map((x) => x.habit.id), ['b', 'a']);
});
test('backup: andata e ritorno, file rovinati', () => {
  const s = initialState(T);
  setAnswer(s, T, s.habits[0].id, s.habits[0].options[0].id);
  assert.deepEqual(parseBackup(JSON.stringify(s)), s);
  for (const bad of ['', '{}', 'null', '{"version":1,"habits":[{}],"answers":{}}', '{"version":1,"habits":[],"answers":{"x":{}}}'])
    assert.throws(() => parseBackup(bad));
});
test('i colori della prima versione diventano verdi', () => {
  const s = initialState(T);
  s.habits[0].options[0].color = '#8E1F7A';
  assert.equal(parseBackup(JSON.stringify(s)).habits[0].options[0].color, '#1F6B4C');
});
