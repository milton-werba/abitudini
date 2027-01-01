import test from 'node:test';
import assert from 'node:assert/strict';
import { status, ranked, addDays, diffDays, parseBackup, initialState, setAnswer, SKIP, isSunday, isAsked, isActive, mergeBackup } from '../logic.js';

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
// T (31 marzo 2026) è un martedì: l'ultima domenica è 2 giorni prima.
test('domande della domenica', () => {
  const sun = { type: 'sunday', n: 1 }, S = '2026-03-29';
  assert.ok(isSunday(S) && !isSunday(T));
  assert.ok(isAsked(H(sun), S) && !isAsked(H(sun), T) && isAsked(H(every(1)), T));
  assert.equal(status(H(sun), ans({ 2: 'y' }), T).level, 0);
  assert.equal(status(H(sun), ans({ 2: 'n', 9: 'y' }), T).level, 1);
  assert.equal(status(H(sun), ans({ 2: 'n', 9: 'n' }), T).level, 2);
  assert.equal(status(H(sun), ans({ 2: SKIP, 9: 'y' }), T).level, 0);
  assert.equal(status(H(sun, '2026-03-30'), {}, T).level, 0);
  const due = status(H(sun), { '2026-03-22': { h: 'y' } }, S);
  assert.equal(due.level, 1); assert.equal(due.due, true);
});
test('focus: solo nel suo mese, senza arretrati', () => {
  const f = { ...H(every(1), '2026-01-01'), month: '2026-03' };
  assert.ok(isActive(f, T) && !isActive(f, '2026-04-01') && !isActive(f, '2026-02-28'));
  assert.equal(status(f, {}, '2026-03-01').level, 1);
});
test('backup con domenica e focus', () => {
  const s = initialState(T);
  s.habits[0].freq = { type: 'sunday', n: 1 };
  Object.assign(s.habits[1], { month: '2026-04', phrase: 'Calma.' });
  assert.deepEqual(parseBackup(JSON.stringify(s)), s);
});
test('aggiungere un backup non tocca i dati presenti', () => {
  const mine = initialState(T), other = initialState(T);
  const [a] = mine.habits, [o1, o2] = a.options;
  setAnswer(mine, T, a.id, o1.id);
  other.habits.push({ ...structuredClone(a), name: 'Altro nome' });
  setAnswer(other, T, a.id, o2.id);
  setAnswer(other, addDays(T, -1), a.id, o2.id);
  setAnswer(other, T, other.habits[0].id, SKIP);
  const copy = structuredClone(mine), m = mergeBackup(mine, other);
  assert.deepEqual(mine, copy);
  assert.equal(m.habits.length, 4);
  assert.equal(m.habits[0].name, a.name);
  assert.equal(m.answers[T][a.id], o1.id);
  assert.equal(m.answers[addDays(T, -1)][a.id], o2.id);
  assert.equal(m.answers[T][other.habits[0].id], SKIP);
  assert.deepEqual(mergeBackup(m, other), m);
});
