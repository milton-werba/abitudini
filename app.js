import { SKIP, PALETTE, dayKey, addDays, diffDays, newId, isDone, isSunday, isAsked, status, ranked, setAnswer, initialState, parseBackup, mergeBackup } from './logic.js';

const STORE = 'abitudini.v1';
const $ = (id) => document.getElementById(id);
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

/** Crea un elemento; il testo passa sempre da nodi di testo, mai da HTML. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'vars') for (const [n, x] of Object.entries(v)) el.style.setProperty(n, x);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}

const ICONS = {
  today: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8.3 12.3l2.6 2.6 4.8-5.3',
  history: 'M5.5 4h3A1.5 1.5 0 0 1 10 5.5v3A1.5 1.5 0 0 1 8.5 10h-3A1.5 1.5 0 0 1 4 8.5v-3A1.5 1.5 0 0 1 5.5 4M15.500 4h3A1.5 1.5 0 0 1 20 5.5v3a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 14 8.500v-3A1.5 1.5 0 0 1 15.500 4M5.500 14h3a1.5 1.5 0 0 1 1.5 1.5v3A1.5 1.5 0 0 1 8.500 20h-3A1.5 1.5 0 0 1 4 18.500v-3A1.5 1.5 0 0 1 5.500 14M15.500 14h3a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-3a1.5 1.5 0 0 1-1.5-1.5v-3a1.5 1.5 0 0 1 1.5-1.5',
  manage: 'M4 8h8M18 8h2M15 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M4 16h2M12 16h8M9 13.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5',
  next: 'M9 5l7 7-7 7', prev: 'M15 5l-7 7 7 7', check: 'M5 12.500l4.500 4.500L19 7.500', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
};
function svg(tag, attrs, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
const icon = (name) => svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));

// Il grigio dei "niente" cambia col tema, così non risalta più dei giorni fatti.
const paint = (color) => (color === PALETTE[4] ? 'var(--no)' : color);

const IOS = /iPhone|iPad/.test(navigator.userAgent);
const ANDROID = /Android/.test(navigator.userAgent);
let installPrompt = null; // offerto da Chrome quando l'app si può installare

// ---------- Dati ----------
let state, storageBroken = false;
function load() {
  const saved = localStorage.getItem(STORE);
  if (!saved) { state = initialState(dayKey()); return; }
  try { state = parseBackup(saved); } catch {
    // Non sovrascrivere mai dati illeggibili: ne teniamo una copia.
    localStorage.setItem(`${STORE}.rovinato.${Date.now()}`, saved);
    state = initialState(dayKey());
    storageBroken = true;
  }
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); }
  catch { toast('Non riesco a salvare: memoria del browser piena o bloccata.'); }
}

// ---------- Testi ----------
const longDate = (k) => { const [, m, d] = k.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };
const weekday = (k) => new Date(`${k}T12:00`).toLocaleDateString('it-IT', { weekday: 'long' });
const dayName = (k) => { const n = diffDays(k, dayKey()); return n === 0 ? 'Oggi' : n === 1 ? 'Ieri' : `${weekday(k)} ${longDate(k)}`; };
const monthName = (m) => { const [y, n] = m.split('-').map(Number); return `${MONTHS[n - 1]}${y === new Date().getFullYear() ? '' : ` ${y}`}`; };
const freqText = ({ type, n }) => type === 'sunday' ? 'ogni domenica' : type === 'week' ? (n === 1 ? '1 volta a settimana' : `${n} volte a settimana`) : n === 1 ? 'ogni giorno' : `ogni ${n} giorni`;
const lastText = (st) => {
  if (!st.last) return 'Ancora mai';
  const n = diffDays(st.last, dayKey());
  return n === 0 ? 'Fatto oggi' : n === 1 ? 'Ultima volta ieri' : `Ultima volta ${n} giorni fa`;
};
const levelText = (st) => st.level === 0 ? 'In pari' : st.level === 2 ? 'Trascurata' : st.due === false ? 'Da riprendere' : st.answeredToday ? 'Riprendi domani' : 'Tocca oggi';

// ---------- Finestre ----------
let toastTimer;
function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3500);
}
/** Restituisce 'ok', 'alt' (se c'è una seconda scelta) oppure '' se si annulla. */
function ask(title, body, ok, alt) {
  const box = $('ask');
  return new Promise((resolve) => {
    box.replaceChildren(
      h('h2', {}, title), h('p', {}, body),
      alt ? h('div', { class: 'stack' },
        h('button', { class: 'btn', onclick: () => box.close('ok') }, ok),
        h('button', { class: 'btn quiet', onclick: () => box.close('alt') }, alt),
        h('button', { class: 'link', onclick: () => box.close('') }, 'Annulla'))
        : h('div', { class: 'row' },
          h('button', { class: 'btn quiet', onclick: () => box.close('') }, 'Annulla'),
          h('button', { class: 'btn', onclick: () => box.close('ok') }, ok)));
    box.returnValue = '';
    box.addEventListener('close', () => resolve(box.returnValue), { once: true });
    box.showModal();
  });
}
function openSheet(...kids) {
  $('sheet').replaceChildren(...kids);
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop = 0;
}
// Ridisegna subito: l'evento "close" arriva in ritardo e lascerebbe pulsanti legati a dati vecchi.
let closing = false;
const closeSheet = () => { closing = true; $('sheet').close(); render(); };
// Il tasto Indietro di Android può chiudere il pannello senza passare da closeSheet.
$('sheet').addEventListener('close', () => { if (!closing) render(); closing = false; });
$('sheet').addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); });

const sheetHead = (title, right, close = 'Chiudi') => h('header', { class: 'sheet-head' },
  h('button', { class: 'link', onclick: closeSheet }, close), h('h2', {}, title), right ?? h('span'));

// ---------- Oggi ----------
function viewToday() {
  const today = dayKey();
  const list = ranked(state, today);
  const asked = list.filter(({ habit }) => isAsked(habit, today));
  const todo = asked.filter(({ st }) => !st.answeredToday).length;
  const focus = list.filter(({ habit }) => habit.month && habit.phrase);
  const worst = list.find(({ st }) => st.level === 2);

  return [
    h('header', { class: 'top' }, h('p', {}, weekday(today)), h('h1', {}, longDate(today))),
    storageBroken && h('p', { class: 'note' }, 'I dati salvati non erano leggibili. Ne ho tenuto una copia e sono ripartito dagli esempi: se hai un backup, importalo da Abitudini.'),
    installNote(),
    ...focus.map(({ habit }) => h('section', { class: 'focus' }, h('p', {}, `Focus di ${monthName(habit.month)}`), h('h2', {}, habit.phrase))),
    asked.length > 0 && h('button', { class: `hero${todo ? '' : ' done'}`, onclick: () => checkin(today) },
      h('span', { class: 'hero-text' },
        h('strong', {}, todo ? 'Com\'è andata oggi?' : 'Check-in completato'),
        h('span', {}, !todo ? 'Tocca per rivedere le risposte' : todo === asked.length ? `${todo === 1 ? 'Una domanda' : `${todo} domande`}, pochi secondi` : todo === 1 ? 'Manca una risposta' : `Mancano ${todo} risposte`)),
      h('span', { class: 'hero-go' }, icon(todo ? 'next' : 'check')),
      todo > 0 && steps(asked.length, asked.length - todo)),
    worst && h('section', { class: 'nudge' },
      h('p', {}, 'Riparti da qui'),
      h('h2', {}, worst.habit.name),
      h('p', {}, lastText(worst.st), worst.habit.tiny ? `. Per ricominciare: ${worst.habit.tiny}.` : '.')),
    list.length
      ? h('ul', { class: 'habits' }, list.map(({ habit, st }) => h('li', {},
        h('button', { class: `habit l${st.level}`, onclick: () => { ui.habit = habit.id; go('history'); } },
          ring(st, today),
          h('span', { class: 'habit-main' },
            h('span', { class: 'line' }, h('strong', {}, habit.name), h('span', { class: 'tag' }, levelText(st))),
            h('span', { class: 'sub' }, lastText(st)),
            h('span', { class: 'line foot' }, week(habit, today),
              h('span', { class: 'sub' }, habit.freq.type === 'week' ? `${st.count} su ${habit.freq.n} in 7 giorni` : freqText(habit.freq))))))))
      : h('div', { class: 'empty' }, h('p', {}, 'Nessuna abitudine attiva.'),
        h('button', { class: 'btn', onclick: () => go('manage') }, 'Vai alle abitudini')),
  ];
}
function installNote() {
  if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) return null;
  if (IOS) return h('p', { class: 'note' }, 'Prima di iniziare, tocca Condividi e poi "Aggiungi alla schermata Home". L\'app sulla Home tiene i suoi dati separati da Safari.');
  if (installPrompt) {
    return h('div', { class: 'note install' }, h('p', {}, 'Installa l\'app per aprirla dalla schermata Home, anche senza rete.'),
      h('button', { class: 'btn', onclick: async () => {
        const prompt = installPrompt;
        installPrompt = null; // si può usare una volta sola
        await prompt.prompt();
        render();
      } }, 'Installa'));
  }
  return ANDROID ? h('p', { class: 'note' }, 'Per installarla, apri questa pagina in Chrome, tocca il menu con i tre puntini e scegli "Installa app" o "Aggiungi a schermata Home".') : null;
}
const steps = (total, done) => h('span', { class: 'steps', 'aria-hidden': 'true' },
  Array.from({ length: total }, (_, i) => h('i', { class: i < done ? 'on' : null })));
/** Anello che si scarica, con al centro i giorni passati dall'ultima volta. */
function ring(st, today) {
  const days = st.last ? diffDays(st.last, today) : null;
  const arc = svg('circle', { cx: 28, cy: 28, r: 24, pathLength: 100, class: 'arc', 'stroke-dasharray': `${Math.round(st.charge * 100)} 100` });
  return h('span', { class: 'ring', 'aria-hidden': 'true' },
    svg('svg', { viewBox: '0 0 56 56' }, svg('circle', { cx: 28, cy: 28, r: 24, class: 'track' }), ...(st.charge > 0 ? [arc] : [])),
    h('b', {}, days === 0 ? icon('check') : days == null ? '–' : `${days}g`));
}
/** Ultimi 7 giorni, oppure ultime 7 domeniche per le domande settimanali. */
const week = (habit, today) => h('span', { class: 'week', 'aria-hidden': 'true' }, [6, 5, 4, 3, 2, 1, 0].map((n) => {
  const sundays = habit.freq.type === 'sunday';
  const sinceSunday = new Date(`${today}T12:00`).getDay();
  const a = state.answers[addDays(today, sundays ? -sinceSunday - n * 7 : -n)]?.[habit.id];
  const o = habit.options.find((y) => y.id === a);
  return h('i', { class: `dot${o ? ' on' : a === SKIP ? ' skip' : ''}`, vars: o && { '--o': paint(o.color) } });
}));

// ---------- Check-in ----------
function checkin(day, index) {
  const habits = state.habits.filter((x) => isAsked(x, day));
  const today = dayKey();
  if (index == null) {
    index = habits.findIndex((x) => !state.answers[day]?.[x.id]);
    if (index < 0) index = habits.length; // tutto risposto: mostra il riepilogo
  }
  const dayPick = h('div', { class: 'seg' }, [addDays(today, -1), today].map((d) =>
    h('button', { 'aria-pressed': String(d === day), onclick: () => checkin(d) }, dayName(d))));

  if (index >= habits.length) {
    openSheet(sheetHead('Check-in'), dayPick,
      h('section', { class: 'question' }, h('span', { class: 'badge' }, icon('check')), h('h1', {}, 'Fatto.'),
        h('ul', { class: 'card recap' }, habits.map((x, i) => {
          const o = x.options.find((y) => y.id === state.answers[day]?.[x.id]);
          return h('li', {}, h('button', { onclick: () => checkin(day, i) },
            h('i', { class: `dot${o ? ' on' : state.answers[day]?.[x.id] === SKIP ? ' skip' : ''}`, vars: o && { '--o': paint(o.color) } }), h('span', {}, x.name),
            h('strong', {}, o ? o.label : state.answers[day]?.[x.id] === SKIP ? 'Non previsto' : 'Senza risposta')));
        }))),
      h('button', { class: 'btn wide', onclick: closeSheet }, 'Vedi come stai andando'));
    return;
  }
  const x = habits[index];
  openSheet(sheetHead('Check-in', h('span', { class: 'count' }, `${index + 1} di ${habits.length}`)), steps(habits.length, index + 1), dayPick,
    h('section', { class: 'question' }, h('p', {}, x.name), h('h1', {}, x.question),
      choices(x, day, () => checkin(day, index + 1))),
    h('div', { class: 'row' },
      index > 0 ? h('button', { class: 'link', onclick: () => checkin(day, index - 1) }, 'Indietro') : h('span'),
      h('button', { class: 'link', onclick: () => checkin(day, index + 1) }, 'Salta')));
}
function choices(habit, day, then) {
  const current = state.answers[day]?.[habit.id];
  const box = h('div', { class: 'choices' });
  const choice = (value, label, mark, cls = '') => h('button', {
    class: `choice ${cls}`, 'aria-pressed': String(value === current),
    onclick: (e) => {
      setAnswer(state, day, habit.id, value); save();
      // Mostra la scelta per un attimo, poi prosegue; nel frattempo ignora altri tocchi.
      for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      box.inert = true;
      setTimeout(() => { if (box.isConnected && $('sheet').open) then(); }, 220);
    },
  }, mark, h('span', {}, label), h('span', { class: 'tick' }, icon('check')));
  box.append(
    ...habit.options.filter((o) => !o.archived || o.id === current).map((o) => choice(o.id, o.label, h('i', { class: 'dot on', vars: { '--o': paint(o.color) } }))),
    choice(SKIP, 'Non previsto (riposo, malattia)', h('i', { class: 'dot skip' }), 'minor'));
  return box;
}

// ---------- Storico ----------
function viewHistory() {
  const habit = state.habits.find((x) => x.id === ui.habit) ?? state.habits[0];
  if (!habit) return [h('header', { class: 'top' }, h('h1', {}, 'Storico')), h('p', { class: 'empty' }, 'Crea un\'abitudine per vedere il suo anno.')];
  const today = dayKey();
  const thisYear = Number(today.slice(0, 4));
  const { year } = ui;
  const counts = {};
  const cells = [h('span')];
  MONTHS.forEach((m) => cells.push(h('abbr', { title: m }, m[0].toUpperCase())));
  for (let d = 1; d <= 31; d++) {
    cells.push(h('b', {}, String(d)));
    for (let m = 1; m <= 12; m++) {
      const k = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (addDays(k, 0) !== k) { cells.push(h('span')); continue; }
      const a = state.answers[k]?.[habit.id];
      const o = habit.options.find((y) => y.id === a);
      if (a) counts[a] = (counts[a] ?? 0) + 1;
      const label = o ? o.label : a === SKIP ? 'non previsto' : 'senza risposta';
      cells.push(h('button', {
        class: `cell${o ? ' on' : a === SKIP ? ' skip' : ''}${k === today ? ' today' : ''}`,
        vars: o && { '--o': paint(o.color) }, disabled: k > today || (habit.freq.type === 'sunday' && !isSunday(k) && !a), 'aria-label': `${longDate(k)}: ${label}`,
        onclick: () => editDay(habit, k),
      }));
    }
  }
  const done = habit.options.filter((o) => o.done).reduce((s, o) => s + (counts[o.id] ?? 0), 0);
  const recent = Array.from({ length: 30 }, (_, i) => state.answers[addDays(today, -i)]?.[habit.id]).filter((a) => isDone(habit, a)).length;
  const last = status(habit, state.answers, today).last;
  const stat = (value, label) => h('div', {}, h('strong', {}, value), h('span', {}, label));
  return [
    h('header', { class: 'top' }, h('p', {}, 'Storico'), h('h1', {}, habit.name)),
    h('div', { class: 'chips' }, state.habits.map((x) =>
      h('button', { 'aria-pressed': String(x === habit), onclick: () => { ui.habit = x.id; render(); } }, x.name))),
    h('div', { class: 'stats' }, stat(String(done), `fatti nel ${year}`), stat(String(recent), 'negli ultimi 30 giorni'),
      stat(!last ? '–' : last === today ? 'Oggi' : `${diffDays(last, today)}g`, !last ? 'ancora mai' : last === today ? 'ultima volta' : 'dall\'ultima volta')),
    h('section', { class: 'card cal' }, h('div', { class: 'year' },
      h('button', { 'aria-label': 'Anno precedente', onclick: () => { ui.year--; render(); } }, icon('prev')), h('strong', {}, String(year)),
      h('button', { 'aria-label': 'Anno successivo', disabled: year >= thisYear, onclick: () => { ui.year++; render(); } }, icon('next'))),
    h('div', { class: 'grid' }, cells),
    h('p', { class: 'hint' }, 'Tocca un giorno per correggerlo.')),
    h('ul', { class: 'card legend' },
      habit.options.filter((o) => !o.archived || counts[o.id]).map((o) => h('li', {}, h('i', { class: 'dot on', vars: { '--o': paint(o.color) } }), h('span', {}, o.label), h('strong', {}, String(counts[o.id] ?? 0)))),
      h('li', {}, h('i', { class: 'dot skip' }), h('span', {}, 'Non previsto'), h('strong', {}, String(counts[SKIP] ?? 0))),
      h('li', {}, h('i', { class: 'dot' }), h('span', {}, 'Senza risposta'))),
  ];
}
function editDay(habit, day) {
  openSheet(sheetHead(dayName(day)),
    h('section', { class: 'question' }, h('p', {}, habit.name), h('h1', {}, habit.question), choices(habit, day, closeSheet)),
    state.answers[day]?.[habit.id] && h('button', { class: 'link danger', onclick: () => { setAnswer(state, day, habit.id, null); save(); closeSheet(); } }, 'Cancella la risposta') || '');
}

// ---------- Abitudini ----------
function viewManage() {
  return [
    h('header', { class: 'top' }, h('h1', {}, 'Abitudini')),
    h('ul', { class: 'card manage' }, state.habits.map((x) => h('li', {},
      h('button', { onclick: () => editHabit(x) }, h('span', { class: 'manage-main' }, h('strong', {}, x.name), h('span', { class: 'sub' }, [x.paused ? 'In pausa' : freqText(x.freq), x.month && `focus di ${monthName(x.month)}${x.month < dayKey().slice(0, 7) ? ', concluso' : ''}`].filter(Boolean).join(', '))),
        h('span', { class: 'week', 'aria-hidden': 'true' }, x.options.filter((o) => !o.archived).map((o) => h('i', { class: 'dot on', vars: { '--o': paint(o.color) } }))), icon('next'))))),
    state.habits.length > 0 && h('p', { class: 'hint' }, 'Tocca un\'abitudine per modificarla, metterla in pausa o rimuoverla.'),
    h('button', { class: 'btn wide', onclick: () => editHabit(null) }, icon('plus'), 'Nuova abitudine'),
    h('section', { class: 'card block' }, h('h2', {}, 'Promemoria serale'),
      h('p', {}, ANDROID ? 'In Google Calendar crea l\'attività "Check-in abitudini", imposta le 21:00 e scegli di ripeterla ogni giorno. Basta farlo una volta.'
        : 'Nell\'app Promemoria di iPhone crea "Check-in abitudini", imposta le 21:00 e scegli Ripeti: ogni giorno. Basta farlo una volta.')),
    h('section', { class: 'card block' }, h('h2', {}, 'Backup'),
      h('p', {}, 'Le risposte stanno solo su questo dispositivo. Se rimuovi l\'app o cancelli i dati del browser le perdi, quindi ogni tanto salva una copia.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn quiet', onclick: exportData }, 'Esporta'),
        h('label', { class: 'btn quiet' }, 'Importa', h('input', { type: 'file', accept: '.json,application/json', class: 'hide', onchange: importData })))),
  ];
}
async function exportData() {
  const file = new File([JSON.stringify(state, null, 1)], `abitudini-${dayKey()}.json`, { type: 'application/json' });
  if (IOS && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Esportazione non riuscita. Riprova.'); }
    return;
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function importData(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let next;
  try { next = parseBackup(await file.text()); } catch { toast('Questo file non è un backup di Abitudini.'); return; }
  const days = Object.keys(next.answers).length;
  const mode = await ask('Importare il file?', `Contiene ${next.habits.length} abitudini e ${days} giorni di risposte. "Aggiungi" non tocca quello che hai già. "Sostituisci tutto" cancella prima abitudini e risposte attuali.`, 'Aggiungi', 'Sostituisci tutto');
  if (!mode) return;
  const mine = Object.keys(state.answers).length;
  if (mode === 'alt' && mine && !await ask('Confermi la sostituzione?', `${mine === 1 ? 'Perderai 1 giorno' : `Perderai ${mine} giorni`} di risposte che hai già dato.`, 'Sostituisci')) return;
  // Le abitudini mai usate partono da oggi, non dal giorno in cui è stato creato il file.
  const used = new Set(Object.values(next.answers).flatMap(Object.keys));
  for (const x of next.habits) if (!used.has(x.id)) x.since = dayKey();
  const before = state.habits.length;
  state = mode === 'ok' ? mergeBackup(state, next) : next;
  storageBroken = false; save(); render();
  const added = state.habits.length - before;
  toast(mode === 'alt' ? 'Dati sostituiti.' : added ? `Abitudini aggiunte: ${added}.` : 'Nessuna abitudine nuova: le avevi già tutte.');
}

function editHabit(original) {
  const draft = original ? structuredClone(original) : {
    id: newId(), name: '', question: '', tiny: '', freq: { type: 'every', n: 1 }, since: dayKey(), paused: false,
    options: [{ id: newId(), label: 'Sì', color: PALETTE[0], done: true }, { id: newId(), label: 'No', color: PALETTE[4], done: false }],
  };
  const field = (label, key, placeholder) => h('label', { class: 'field' }, h('span', {}, label),
    h('input', { value: draft[key], placeholder, maxlength: 100, oninput: (e) => { draft[key] = e.target.value; } }));

  const freqBox = h('div', { class: 'card freq' });
  const drawFreq = () => {
    const f = draft.freq, maxOf = { every: 60, week: 7, sunday: 1 }, max = maxOf[f.type];
    const step = (d) => { f.n = Math.min(max, Math.max(1, f.n + d)); drawFreq(); };
    freqBox.replaceChildren(
      h('div', { class: 'seg' }, [['every', 'Giorni'], ['week', 'Settimana'], ['sunday', 'Domenica']].map(([t, l]) =>
        h('button', { 'aria-pressed': String(f.type === t), onclick: () => { f.type = t; f.n = Math.min(f.n, maxOf[t]); drawFreq(); } }, l))),
      f.type === 'sunday' ? h('p', { class: 'sub' }, 'La domanda compare solo nel check-in della domenica.') : h('div', { class: 'stepper' },
        h('button', { 'aria-label': 'Meno', disabled: f.n <= 1, onclick: () => step(-1) }, icon('minus')), h('strong', {}, freqText(f)),
        h('button', { 'aria-label': 'Più', disabled: f.n >= max, onclick: () => step(1) }, icon('plus'))));
  };
  drawFreq();

  const focusBox = h('div', { class: 'card freq' });
  const thisMonth = dayKey().slice(0, 7);
  const drawFocus = () => {
    const shift = (d) => {
      const [y, m] = draft.month.split('-').map(Number), t = y * 12 + m - 1 + d;
      draft.month = `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`;
      drawFocus();
    };
    focusBox.replaceChildren(
      h('label', { class: 'check' }, h('span', {}, 'Chiedila solo per un mese'), h('input', { type: 'checkbox', role: 'switch', checked: !!draft.month, onchange: (e) => {
        if (e.target.checked) { draft.month = thisMonth; draft.phrase ??= ''; } else { delete draft.month; delete draft.phrase; }
        drawFocus();
      } })),
      ...(draft.month ? [
        h('div', { class: 'stepper' },
          h('button', { 'aria-label': 'Mese precedente', disabled: draft.month <= thisMonth, onclick: () => shift(-1) }, icon('prev')), h('strong', {}, monthName(draft.month)),
          h('button', { 'aria-label': 'Mese successivo', onclick: () => shift(1) }, icon('next'))),
        h('label', { class: 'field' }, h('span', {}, 'Frase da rileggere in Oggi (facoltativa)'),
          h('textarea', { rows: 2, maxlength: 160, placeholder: 'Una cosa alla volta.', value: draft.phrase, oninput: (e) => { draft.phrase = e.target.value; } })),
      ] : []));
  };
  drawFocus();

  const optBox = h('div', { class: 'card opts' });
  let openColor = null;
  const drawOpts = () => {
    const live = draft.options.filter((o) => !o.archived);
    optBox.replaceChildren(...live.map((o) => h('div', { class: 'opt' },
      h('div', { class: 'opt-main' },
        h('button', { class: 'swatch', vars: { '--o': paint(o.color) }, 'aria-label': `Cambia colore di ${o.label || 'questa risposta'}`, 'aria-expanded': String(openColor === o.id), onclick: () => { openColor = openColor === o.id ? null : o.id; drawOpts(); } }),
        h('input', { value: o.label, placeholder: 'Risposta', 'aria-label': 'Testo della risposta', maxlength: 60, oninput: (e) => { o.label = e.target.value; } }),
        live.length > 2 && h('button', { class: 'link', 'aria-label': `Togli ${o.label || 'questa risposta'}`, onclick: () => removeOpt(o) }, 'Togli')),
      openColor === o.id && h('div', { class: 'swatches' }, PALETTE.map((c, i) =>
        h('button', { class: 'swatch', vars: { '--o': paint(c) }, 'aria-label': `Colore ${i + 1}`, 'aria-pressed': String(c === o.color), onclick: () => { o.color = c; openColor = null; drawOpts(); } }))),
      h('label', { class: 'check' }, h('span', {}, 'Conta come fatto'), h('input', { type: 'checkbox', role: 'switch', checked: o.done, onchange: (e) => { o.done = e.target.checked; } })))));
    if (live.length < 8) optBox.append(h('button', { class: 'link', onclick: () => {
      draft.options.push({ id: newId(), label: '', color: PALETTE.find((c) => !live.some((o) => o.color === c)) ?? PALETTE[4], done: false });
      drawOpts(); [...optBox.querySelectorAll('.opt-main input')].at(-1).focus();
    } }, 'Aggiungi risposta'));
  };
  const removeOpt = (o) => {
    // Le risposte già usate restano nello storico, ma spariscono dal check-in.
    if (Object.values(state.answers).some((r) => r[draft.id] === o.id)) o.archived = true;
    else draft.options = draft.options.filter((y) => y !== o);
    drawOpts();
  };
  drawOpts();

  const error = h('p', { class: 'error', role: 'alert' });
  const submit = () => {
    const live = draft.options.filter((o) => !o.archived);
    for (const k of ['name', 'question', 'tiny']) draft[k] = draft[k].trim();
    if (draft.month) draft.phrase = draft.phrase.trim();
    live.forEach((o) => { o.label = o.label.trim(); });
    error.textContent = !draft.name ? 'Dai un nome all\'abitudine.'
      : !draft.question ? 'Scrivi la domanda del check-in.'
        : live.some((o) => !o.label) ? 'Completa il testo di tutte le risposte.'
          : !live.some((o) => o.done) ? 'Almeno una risposta deve contare come fatto.' : '';
    if (error.textContent) { error.scrollIntoView({ block: 'center' }); return; }
    if (original) state.habits[state.habits.indexOf(original)] = draft; else state.habits.push(draft);
    save(); closeSheet();
  };
  const togglePause = () => {
    original.paused = !original.paused;
    if (!original.paused) original.since = dayKey(); // alla ripresa si riparte puliti
    save(); closeSheet();
  };
  const remove = async () => {
    const days = Object.values(state.answers).filter((r) => r[original.id]).length;
    if (!await ask(`Rimuovere "${original.name}"?`, 'Se vuoi solo fermarti per un po\', puoi metterla in pausa e tenere lo storico.', 'Continua')) return;
    if (!await ask('Confermi la rimozione?', `${days === 0 ? `"${original.name}" sparirà` : `"${original.name}" e ${days === 1 ? '1 giorno' : `${days} giorni`} di risposte spariranno`} per sempre. Non si può annullare.`, 'Rimuovi')) return;
    state.habits = state.habits.filter((x) => x !== original);
    for (const d of Object.keys(state.answers)) setAnswer(state, d, original.id, null);
    save(); closeSheet();
  };

  openSheet(sheetHead(original ? 'Modifica' : 'Nuova abitudine', h('button', { class: 'link strong', onclick: submit }, 'Salva'), 'Annulla'),
    h('div', { class: 'form' }, error,
      h('section', { class: 'card fields' }, field('Nome', 'name', 'Lettura'), field('Domanda del check-in', 'question', 'Quanto hai letto oggi?'),
      field('Il minimo per ricominciare (facoltativo)', 'tiny', 'bastano due pagine')),
      h('h3', {}, 'Quanto spesso'), freqBox, h('h3', {}, 'Focus del mese'), focusBox, h('h3', {}, 'Risposte'), optBox,
      original && h('div', { class: 'row end' },
        h('button', { class: 'btn quiet', onclick: togglePause }, original.paused ? 'Riprendi' : 'Metti in pausa'),
        h('button', { class: 'btn quiet danger', onclick: remove }, 'Rimuovi'))));
}

// ---------- Avvio ----------
const ui = { tab: 'today', habit: null, year: new Date().getFullYear() };
const TABS = { today: ['Oggi', viewToday], history: ['Storico', viewHistory], manage: ['Abitudini', viewManage] };
function go(tab) { ui.tab = tab; render(); scrollTo(0, 0); }
function render() {
  $('view').replaceChildren(...TABS[ui.tab][1]().flat().filter(Boolean));
  $('tabs').replaceChildren(...Object.entries(TABS).map(([k, [label]]) =>
    h('button', { 'aria-current': k === ui.tab ? 'page' : null, onclick: () => go(k) }, icon(k), label)));
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; render(); });
addEventListener('appinstalled', () => { installPrompt = null; render(); toast('App installata.'); });
load(); save(); render();

// Se l'app resta aperta e cambia giorno, aggiorna la schermata.
let shownDay = dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || shownDay === dayKey()) return;
  shownDay = dayKey(); ui.year = new Date().getFullYear();
  if ($('sheet').open) closeSheet(); else render();
});
navigator.storage?.persist?.().catch(() => {});
navigator.serviceWorker?.register('sw.js').catch(() => {});
