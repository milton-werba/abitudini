// Logica pura (nessun accesso a DOM o storage), testata in test/logic.test.mjs.
// I giorni sono stringhe locali "AAAA-MM-GG", quindi si confrontano con < e >.

export const SKIP = 'skip';
export const PALETTE = ['#1F6B4C', '#35966B', '#82C9A0', '#C2E5CC', '#D5DDD8', '#3D7BD9', '#B93398', '#E0A526', '#D9534F'];
// Colori della prima versione (magenta), convertiti quando si leggono dati salvati.
const OLD_COLORS = { '#8E1F7A': 0, '#C93FA6': 1, '#E879C4': 2, '#F2A7C8': 3, '#D5CEDD': 4 };

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toUTC = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const diffDays = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
export const addDays = (k, n) => new Date(toUTC(k) + n * 864e5).toISOString().slice(0, 10);
export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const isSunday = (k) => new Date(toUTC(k)).getUTCDay() === 0;
/** Attiva in quel giorno: non in pausa e, se è un focus, nel suo mese. */
export const isActive = (habit, day) => !habit.paused && (!habit.month || day.startsWith(habit.month));
/** Da chiedere nel check-in di quel giorno: le domande settimanali solo la domenica. */
export const isAsked = (habit, day) => isActive(habit, day) && (habit.freq.type !== 'sunday' || isSunday(day));

export const isDone = (habit, answer) => !!habit.options.find((o) => o.id === answer)?.done;

/** Stato di un'abitudine: level 0 = in pari, 1 = tocca oggi, 2 = trascurata. */
export function status(habit, answers, today) {
  const get = (day) => answers[day]?.[habit.id];
  let last = null;
  for (const day of Object.keys(answers)) {
    if (day <= today && (!last || day > last) && isDone(habit, get(day))) last = day;
  }
  // Un'abitudine nuova o ripresa parte come se fosse stata fatta il giorno prima.
  // Un focus preparato in anticipo parte dall'inizio del suo mese.
  const monthStart = habit.month ? `${habit.month}-01` : '';
  const dayZero = addDays(monthStart > habit.since ? monthStart : habit.since, -1);
  const base = last && last > dayZero ? last : dayZero;

  let skipped = 0, unanswered = 0;
  for (let d = addDays(base, 1); d <= today; d = addDays(d, 1)) {
    const a = get(d);
    if (a === SKIP) skipped++;
    else if (!a && d < today) unanswered++;
  }
  // I giorni "non previsto" fermano l'orologio.
  const elapsed = Math.max(0, diffDays(base, today) - skipped);
  const out = { last, unanswered, answeredToday: get(today) ?? null };

  if (habit.freq.type === 'sunday') {
    // Conta le domeniche di fila senza un "fatto"; "non previsto" non conta.
    let d = today;
    while (!isSunday(d)) d = addDays(d, -1);
    let missed = 0;
    const due = d === today && !get(today);
    if (due) d = addDays(d, -7);
    for (; d > dayZero; d = addDays(d, -7)) {
      const a = get(d);
      if (isDone(habit, a)) break;
      if (a !== SKIP) missed++;
    }
    const level = missed >= 2 ? 2 : missed || due ? 1 : 0;
    return { ...out, level, due, charge: [1, 0.5, 0][level], pressure: missed + (due ? 0.5 : 0) };
  }
  if (habit.freq.type === 'week') {
    const n = habit.freq.n;
    let count = 0, active = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, -i);
      const a = get(d);
      if (isDone(habit, a)) count++;
      if (d > dayZero && a !== SKIP) active++;
    }
    const expected = Math.floor((n * active) / 7);
    const missing = expected - count;
    const level = missing <= 0 ? 0 : missing >= 2 || elapsed > 7 ? 2 : 1;
    return { ...out, level, count, charge: expected ? Math.min(1, count / expected) : 1, pressure: (elapsed * n) / 7 };
  }
  const n = habit.freq.n;
  const level = elapsed < n ? 0 : elapsed === n ? 1 : 2;
  return { ...out, level, charge: Math.max(0, 1 - elapsed / (2 * n)), pressure: elapsed / n };
}

/** Abitudini attive, dalla più trascurata. */
export function ranked(state, today) {
  return state.habits
    .filter((h) => isActive(h, today))
    .map((habit) => ({ habit, st: status(habit, state.answers, today) }))
    .sort((a, b) => b.st.level - a.st.level || b.st.pressure - a.st.pressure);
}

export function setAnswer(state, day, habitId, value) {
  const row = (state.answers[day] ??= {});
  if (value) row[habitId] = value;
  else delete row[habitId];
  if (!Object.keys(row).length) delete state.answers[day];
}

export function initialState(today) {
  const [deep, strong, mid, , grey] = PALETTE;
  const opt = (label, color, done) => ({ id: newId(), label, color, done });
  const habit = (name, question, tiny, freq, options) => ({ id: newId(), name, question, tiny, freq, options, since: today, paused: false });
  return {
    version: 1,
    habits: [
      // Questi esempi sono pubblici: tenerli generici.
      habit('Acqua', 'Quanta acqua hai bevuto oggi?', 'un bicchiere adesso', { type: 'every', n: 1 },
        [opt('Abbastanza', deep, true), opt('Un po\' poca', mid, false), opt('Quasi niente', grey, false)]),
      habit('Lettura', 'Quanto hai letto oggi?', 'bastano due pagine', { type: 'every', n: 3 },
        [opt('Più di 30 minuti', deep, true), opt('10-30 minuti', strong, true), opt('Meno di 10 minuti', mid, true), opt('Niente', grey, false)]),
    ],
    answers: {},
  };
}

/** Controlla e ripulisce un backup. Lancia un errore se il file non è valido. */
export function parseBackup(text) {
  const bad = () => { throw new Error('backup non valido'); };
  const isDay = (k) => /^\d{4}-\d\d-\d\d$/.test(k) && !Number.isNaN(toUTC(k)) && addDays(k, 0) === k;
  const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : bad());
  let raw;
  try { raw = JSON.parse(text); } catch { bad(); }
  if (raw?.version !== 1 || !Array.isArray(raw.habits) || !raw.answers || typeof raw.answers !== 'object') bad();
  const habits = raw.habits.map((h) => {
    const n = h?.freq?.n;
    const type = ['week', 'sunday'].includes(h?.freq?.type) ? h.freq.type : 'every';
    if (!Number.isInteger(n) || n < 1 || n > { every: 60, week: 7, sunday: 1 }[type] || !Array.isArray(h.options) || !h.options.length || !isDay(h.since)) bad();
    return {
      id: str(h.id), name: str(h.name), question: str(h.question), tiny: str(h.tiny ?? ''),
      freq: { type, n }, since: h.since, paused: !!h.paused,
      ...(/^\d{4}-(0[1-9]|1[0-2])$/.test(h.month) ? { month: h.month, phrase: str(h.phrase ?? '') } : {}),
      options: h.options.map((o) => ({
        id: str(o?.id), label: str(o.label), color: PALETTE[OLD_COLORS[o.color]] ?? (/^#[0-9a-f]{6}$/i.test(o.color) ? o.color : PALETTE[4]),
        done: !!o.done, ...(o.archived ? { archived: true } : {}),
      })),
    };
  });
  const byId = new Map(habits.map((h) => [h.id, new Set([SKIP, ...h.options.map((o) => o.id)])]));
  const state = { version: 1, habits, answers: {} };
  for (const [day, row] of Object.entries(raw.answers)) {
    if (!isDay(day) || !row || typeof row !== 'object') bad();
    for (const [id, a] of Object.entries(row)) if (byId.get(id)?.has(a)) setAnswer(state, day, id, a);
  }
  return state;
}

/** Aggiunge un backup ai dati presenti. In caso di conflitto vince sempre ciò che c'è già. */
export function mergeBackup(state, incoming) {
  const merged = structuredClone(state);
  const known = new Set(merged.habits.map((h) => h.id));
  merged.habits.push(...structuredClone(incoming.habits.filter((h) => !known.has(h.id))));
  const byId = new Map(merged.habits.map((h) => [h.id, new Set([SKIP, ...h.options.map((o) => o.id)])]));
  for (const [day, row] of Object.entries(incoming.answers)) {
    for (const [id, a] of Object.entries(row)) {
      if (!merged.answers[day]?.[id] && byId.get(id)?.has(a)) setAnswer(merged, day, id, a);
    }
  }
  return merged;
}
