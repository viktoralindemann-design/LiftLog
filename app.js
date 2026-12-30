'use strict';
(() => {

/* =====================================================================
   LiftLog – a tiny gym log. Everything is stored in localStorage.
   Weights are stored in kg internally and converted for display.
   ===================================================================== */

/* ---------- Constants ---------- */
const STORAGE_KEY = 'liftlog.v1';
const KG_PER_LB = 0.45359237;
const GROUPS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Other'];
const PRESETS = {
    Chest: ['Bench Press', 'Incline Bench Press', 'Incline Dumbbell Press', 'Chest Press Machine', 'Pec Deck', 'Cable Fly', 'Dips'],
    Back: ['Deadlift', 'Lat Pulldown', 'Seated Cable Row', 'Barbell Row', 'T-Bar Row', 'Pull-up', 'Assisted Pull-up'],
    Legs: ['Squat', 'Leg Press', 'Hack Squat', 'Leg Extension', 'Leg Curl', 'Romanian Deadlift', 'Hip Thrust', 'Calf Raise'],
    Shoulders: ['Overhead Press', 'Shoulder Press Machine', 'Lateral Raise', 'Rear Delt Fly', 'Face Pull'],
    Arms: ['Barbell Curl', 'Dumbbell Curl', 'Preacher Curl', 'Triceps Pushdown', 'Skull Crusher', 'Overhead Triceps Extension'],
    Core: ['Cable Crunch', 'Hanging Leg Raise', 'Ab Machine'],
};
const REST_PRESETS = [30, 45, 60, 90, 120, 180, 240, 300];

const ICON = {
    check: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    x: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    play: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M8 5v14l11-7z"/></svg>',
    stop: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect class="fill" x="6" y="6" width="12" height="12" rx="2"/></svg>',
    dumbbell: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/></svg>',
    history: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    chart: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>',
    sliders: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/></svg>',
};

/* ---------- Small helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round2 = (n) => Math.round(n * 100) / 100;

const fmtDur = (s) => {
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const fmtClock = (s) => {
    s = Math.max(0, Math.floor(s));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
const fmtDay = (t, weekday) => {
    const d = new Date(t);
    const o = { month: 'short', day: 'numeric' };
    if (weekday) o.weekday = 'short';
    if (d.getFullYear() !== new Date().getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString(undefined, o);
};
const ymd = (t) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* ---------- State ---------- */
function defaultState() {
    const exercises = [];
    for (const [group, names] of Object.entries(PRESETS)) {
        for (const name of names) exercises.push({ id: uid(), name, group });
    }
    return {
        v: 1,
        settings: { unit: 'kg', rest: 90, autoStart: true, sound: true, vibrate: true, wakeLock: true },
        exercises,
        workouts: [],
        active: null,
        timer: { startedAt: null, alerted: false },
    };
}

function normalize(s) {
    const d = defaultState();
    return {
        ...d,
        ...s,
        settings: { ...d.settings, ...(s.settings || {}) },
        timer: { ...d.timer, ...(s.timer || {}) },
        exercises: Array.isArray(s.exercises) ? s.exercises : d.exercises,
        workouts: Array.isArray(s.workouts) ? s.workouts : [],
    };
}

function load() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return normalize(JSON.parse(raw));
    } catch (e) { /* corrupt or unavailable storage: start fresh */ }
    return defaultState();
}

let state = load();
function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* storage full / private mode */ }
}

const ui = {
    tab: 'workout',
    year: new Date().getFullYear(),
    yearScroll: null, // horizontal scroll of the year overview (null = jump to current week)
    progress: { ex: null, metric: 'weight', range: 'All' },
};
let editor = null; // { wid, layer } while a past workout is open for editing

/* ---------- Units ---------- */
const unit = () => state.settings.unit;
// kg keeps 2 decimals (1.25 kg plates); lb needs only 1 (2.5 lb steps), which also keeps converted history tidy
const toDisp = (kg) => (unit() === 'lb' ? Math.round((kg / KG_PER_LB) * 10) / 10 : round2(kg));
const fromDisp = (v) => (unit() === 'lb' ? v * KG_PER_LB : v);
const fmtW = (kg) => String(toDisp(kg));
const fmtVol = (kg) => Math.round(toDisp(kg)).toLocaleString() + ' ' + unit();

/* ---------- Data helpers ---------- */
const isLogged = (s) => s.done && s.r > 0;
const exById = (id) => state.exercises.find((e) => e.id === id);
const exName = (id) => (exById(id) ? exById(id).name : 'Deleted exercise');
const sortedWorkouts = () => [...state.workouts].sort((a, b) => b.start - a.start);
const findWorkout = (id) => (state.active && state.active.id === id ? state.active : state.workouts.find((w) => w.id === id));
const setVolume = (s) => (isLogged(s) ? (s.w || 0) * s.r : 0);
const workoutVolume = (w) => w.entries.reduce((n, e) => n + e.sets.reduce((m, s) => m + setVolume(s), 0), 0);
const workoutSets = (w) => w.entries.reduce((n, e) => n + e.sets.filter(isLogged).length, 0);

function lastSession(exId, w) {
    let best = null;
    for (const h of state.workouts) {
        if (h.id === w.id || h.start >= w.start) continue;
        if (best && h.start <= best.workout.start) continue;
        for (const e of h.entries) {
            if (e.ex !== exId) continue;
            const sets = e.sets.filter(isLogged);
            if (sets.length) best = { workout: h, sets };
        }
    }
    return best;
}

function lastUsedMap() {
    const map = {};
    for (const w of state.workouts) for (const e of w.entries) map[e.ex] = Math.max(map[e.ex] || 0, w.start);
    return map;
}

function newEntry(exId, w, asDone) {
    const last = lastSession(exId, w);
    let sets = last ? last.sets.map((s) => ({ w: s.w, r: s.r, done: false })) : [{ w: null, r: null, done: false }];
    if (asDone) sets = sets.map((s) => ({ ...s, done: true }));
    return { id: uid(), ex: exId, sets };
}

function summarizeSets(sets) {
    const parts = sets.map((s) => (s.w ? `${fmtW(s.w)}×${s.r}` : `BW×${s.r}`));
    return parts.join(', ') + (sets.some((s) => s.w) ? ` ${unit()}` : '');
}

function pruneWorkout(w) {
    w.entries.forEach((e) => { e.sets = e.sets.filter(isLogged); });
    w.entries = w.entries.filter((e) => e.sets.length);
}

/* ---------- Toast ---------- */
let toastTimer = 0;
function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ---------- Layers: bottom sheets & dialogs ---------- */
const layers = [];
function openLayer({ title = '', variant = 'sheet', tall = false } = {}) {
    const back = document.createElement('div');
    back.className = 'layer-back ' + variant;
    back.innerHTML =
        `<div class="layer ${variant}${tall ? ' tall' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">` +
        `<div class="layer-head"><h2>${esc(title)}</h2><button class="icon-btn" data-layer-close aria-label="Close">${ICON.x}</button></div>` +
        '<div class="layer-sub"></div><div class="layer-body"></div><div class="layer-foot"></div></div>';
    $('#layers').appendChild(back);

    let closed = false;
    const layer = {
        back,
        el: back.firstElementChild,
        sub: $('.layer-sub', back),
        body: $('.layer-body', back),
        foot: $('.layer-foot', back),
        onClose: null,
        close() {
            if (closed) return;
            closed = true;
            const i = layers.indexOf(layer);
            if (i >= 0) layers.splice(i, 1);
            back.classList.remove('open');
            setTimeout(() => back.remove(), 220);
            if (layer.onClose) layer.onClose();
        },
    };
    back.addEventListener('click', (e) => {
        if (e.target === back || e.target.closest('[data-layer-close]')) layer.close();
    });
    layers.push(layer);
    requestAnimationFrame(() => back.classList.add('open'));
    return layer;
}

function confirmDialog({ title, message, confirm = 'OK', cancel = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
        const L = openLayer({ title, variant: 'dialog' });
        let settled = false;
        const finish = (v) => {
            if (settled) return;
            settled = true;
            resolve(v);
            L.close();
        };
        L.body.innerHTML = `<p class="dlg-msg">${esc(message)}</p>`;
        L.foot.innerHTML = `<button class="btn" data-r="0">${esc(cancel)}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-r="1">${esc(confirm)}</button>`;
        L.foot.addEventListener('click', (e) => {
            const b = e.target.closest('[data-r]');
            if (b) finish(b.dataset.r === '1');
        });
        L.onClose = () => finish(false);
    });
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && layers.length) layers[layers.length - 1].close();
});

/* ---------- Rendering: shell ---------- */
const TABS = [
    { id: 'workout', label: 'Workout', icon: ICON.dumbbell },
    { id: 'history', label: 'History', icon: ICON.history },
    { id: 'progress', label: 'Progress', icon: ICON.chart },
    { id: 'settings', label: 'Settings', icon: ICON.sliders },
];

function renderTabs() {
    $('#tabs').innerHTML = TABS.map((t) =>
        `<button class="tab ${ui.tab === t.id ? 'on' : ''}" data-action="tab" data-tab="${t.id}" ${ui.tab === t.id ? 'aria-current="page"' : ''}>${t.icon}<span>${t.label}</span></button>`
    ).join('');
}

function renderTopbar() {
    const el = $('#topbar');
    const titles = { workout: 'Workout', history: 'History', progress: 'Progress', settings: 'Settings' };
    if (ui.tab === 'workout' && state.active) {
        el.innerHTML = '<div><h1>Workout</h1><div class="sub" id="w-elapsed">0:00</div></div><button class="btn btn-primary btn-sm" data-action="finish">Finish</button>';
    } else {
        el.innerHTML = `<h1>${titles[ui.tab]}</h1>`;
    }
}

function renderView() {
    const v = $('#view');
    const y = v.scrollTop;
    const views = { workout: viewWorkout, history: viewHistory, progress: viewProgress, settings: viewSettings };
    v.innerHTML = views[ui.tab]();
    v.scrollTop = y;
    const ys = $('#yearscroll');
    if (ys) {
        // keep the user's horizontal position; first time, bring the current week into view
        ys.scrollLeft = ui.yearScroll != null
            ? ui.yearScroll
            : Math.max(0, (+ys.dataset.todayCol) * YEAR_COL - ys.clientWidth / 2);
    }
}

function renderAll() {
    renderTopbar();
    renderView();
    renderTimerbar();
    renderTabs();
    if (editor) renderEditor();
    syncWakeLock();
    updateTick();
}

/* ---------- Views: workout ---------- */
function viewWorkout() {
    const w = state.active;
    if (!w) return startScreen();
    return `<div class="stack" data-wid="${w.id}">${workoutBody(w, true)}` +
        '<button class="btn btn-primary btn-block btn-lg" data-action="add-exercise">+ Add exercise</button>' +
        '<button class="link danger" data-action="cancel-workout">Cancel workout</button></div>';
}

function startScreen() {
    const hist = sortedWorkouts();
    const last = hist[0];
    return `<div class="stack">
        <div class="hero card">
            <div class="hero-ico">${ICON.dumbbell}</div>
            <h2>Ready to lift?</h2>
            <p class="muted">Pick the machines and exercises you’re using, log each set and LiftLog remembers your weights for next time.</p>
            <button class="btn btn-primary btn-block btn-lg" data-action="start-workout">Start workout</button>
            ${last ? `<button class="btn btn-block" data-action="repeat-workout" data-id="${last.id}">Repeat last workout · ${esc(fmtDay(last.start))}</button>` : ''}
        </div>
        ${hist.length ? '<div class="section-title">Recent</div>' + hist.slice(0, 3).map(histCard).join('') : ''}
    </div>`;
}

function workoutBody(w, active) {
    const total = w.entries.reduce((n, e) => n + e.sets.length, 0);
    const done = w.entries.reduce((n, e) => n + e.sets.filter(isLogged).length, 0);
    let html = '';
    if (active) {
        html += `<div class="summary"><span><b>${w.entries.length}</b> exercise${w.entries.length === 1 ? '' : 's'}</span><span><b>${done}/${total}</b> sets</span><span><b>${fmtVol(workoutVolume(w))}</b> volume</span></div>`;
    } else {
        html += `<label class="field"><span>Date</span><input type="date" data-field="date" value="${ymd(w.start)}" max="${ymd(Date.now())}"></label>`;
    }
    html += w.entries.map((e) => entryCard(w, e, active)).join('');
    if (!w.entries.length) html += '<div class="card center muted pad">No exercises yet.<br>Add the machines you’re using.</div>';
    return html;
}

function entryCard(w, e, active) {
    const last = lastSession(e.ex, w);
    const hint = last
        ? `Last time · ${fmtDay(last.workout.start)}: ${summarizeSets(last.sets)}`
        : 'First time — no history yet';
    const rows = e.sets.map((s, i) => {
        const ref = last && last.sets[i];
        const wPh = ref && ref.w ? fmtW(ref.w) : '';
        const rPh = ref ? ref.r : '';
        const act = active
            ? `<button class="check ${s.done ? 'on' : ''}" data-action="toggle-set" aria-pressed="${s.done}" aria-label="Mark set ${i + 1} done">${ICON.check}</button>`
            : `<button class="check del" data-action="remove-set" aria-label="Delete set ${i + 1}">${ICON.x}</button>`;
        return `<div class="set-row ${active && s.done ? 'done' : ''}" data-si="${i}">
            <span class="set-n">${i + 1}</span>
            <input class="num" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" data-field="w" value="${s.w == null ? '' : fmtW(s.w)}" placeholder="${wPh}" aria-label="Weight in ${unit()}, set ${i + 1}">
            <input class="num" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" data-field="r" value="${s.r == null ? '' : s.r}" placeholder="${rPh}" aria-label="Reps, set ${i + 1}">
            ${act}
        </div>`;
    }).join('');
    return `<section class="card" data-eid="${e.id}">
        <div class="entry-head"><h3>${esc(exName(e.ex))}</h3></div>
        <div class="hint">${esc(hint)}</div>
        <div class="set-head"><span>Set</span><span>${unit()}</span><span>Reps</span><span></span></div>
        ${rows}
        <div class="entry-actions">
            <button class="btn" data-action="add-set">+ Set</button>
            ${active ? '<button class="btn" data-action="remove-last-set">− Set</button>' : ''}
            <button class="btn btn-danger" data-action="remove-entry">Remove</button>
        </div>
    </section>`;
}

/* ---------- Views: history ---------- */
function histCard(w) {
    const mins = w.end && w.end > w.start && w.end - w.start < 864e5 ? Math.max(1, Math.round((w.end - w.start) / 60000)) : 0;
    const names = w.entries.map((e) => exName(e.ex)).join(' · ');
    return `<button class="card hist" data-action="open-workout" data-id="${w.id}">
        <div class="hist-top"><strong>${esc(fmtDay(w.start, true))}</strong><span class="muted small">${mins ? mins + ' min' : ''}</span></div>
        <div class="hist-ex">${esc(names) || 'Empty workout'}</div>
        <div class="hist-meta">${w.entries.length} exercise${w.entries.length === 1 ? '' : 's'} · ${workoutSets(w)} set${workoutSets(w) === 1 ? '' : 's'} · ${fmtVol(workoutVolume(w))}</div>
    </button>`;
}

/* Year overview: one column per week (Mon–Sun rows), green = went to the gym */
const YEAR_COL = 26; // cell width + gap in px; keep in sync with .yd in styles.css
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function gymDays() {
    const map = {};
    for (const w of state.workouts) {
        if (!workoutSets(w)) continue;
        const k = ymd(w.start);
        (map[k] = map[k] || []).push(w.id);
    }
    return map;
}

function yearOverview() {
    const year = ui.year;
    const days = gymDays();
    const todayKey = ymd(Date.now());
    const thisYear = new Date().getFullYear();
    const firstYear = state.workouts.reduce((m, w) => Math.min(m, new Date(w.start).getFullYear()), thisYear);
    const offset = (new Date(year, 0, 1).getDay() + 6) % 7; // Monday = 0
    const total = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
    const cols = Math.ceil((offset + total) / 7);
    const now = new Date();
    const todayIdx = Math.round((Date.UTC(year, now.getMonth(), now.getDate()) - Date.UTC(year, 0, 1)) / 864e5);
    const todayCol = year === thisYear ? Math.floor((offset + todayIdx) / 7) : 0;

    let cells = '';
    let months = '';
    let trained = 0;
    const activeWeeks = new Set();
    for (let c = 0; c < cols; c++) {
        for (let r = 0; r < 7; r++) {
            const idx = c * 7 + r - offset;
            if (idx < 0 || idx >= total) { cells += '<span class="yd empty"></span>'; continue; }
            const d = new Date(year, 0, 1 + idx);
            const key = ymd(d);
            const on = !!days[key];
            const future = key > todayKey;
            if (d.getDate() === 1) months += `<span style="left:${c * YEAR_COL}px">${MONTH_NAMES[d.getMonth()]}</span>`;
            if (on) { trained++; activeWeeks.add(c); }
            const label = `${DAY_NAMES[r]} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}${on ? ', gym day' : future ? '' : ', rest day'}`;
            cells += `<button class="yd ${on ? 'on' : future ? 'future' : 'off'} ${key === todayKey ? 'today' : ''}" data-action="year-day" data-day="${key}" aria-label="${label}" ${future ? 'disabled' : ''}></button>`;
        }
    }
    const weeksElapsed = year < thisYear ? cols : year === thisYear ? todayCol + 1 : 0;
    const avg = weeksElapsed ? (trained / weeksElapsed).toFixed(1) : '0.0';

    return `<section class="card year">
        <div class="year-head">
            <button class="icon-btn" data-action="year-prev" aria-label="Previous year" ${year <= firstYear ? 'disabled' : ''}>‹</button>
            <h3>${year}</h3>
            <button class="icon-btn" data-action="year-next" aria-label="Next year" ${year >= thisYear ? 'disabled' : ''}>›</button>
        </div>
        <div class="year-body">
            <div class="year-days" aria-hidden="true">${DAY_NAMES.map((n) => `<span>${n}</span>`).join('')}</div>
            <div class="year-scroll" id="yearscroll" data-today-col="${todayCol}">
                <div class="year-inner">
                    <div class="year-months" aria-hidden="true">${months}</div>
                    <div class="year-grid" role="group" aria-label="Gym days in ${year}">${cells}</div>
                </div>
            </div>
        </div>
        <div class="year-meta"><span><b>${trained}</b> gym day${trained === 1 ? '' : 's'}</span><span><b>${activeWeeks.size}</b> active week${activeWeeks.size === 1 ? '' : 's'}</span><span><b>${avg}</b> / week</span></div>
        <div class="year-legend"><span><i class="yd on"></i>Gym day</span><span><i class="yd off"></i>Rest day</span></div>
    </section>`;
}

function viewHistory() {
    const list = sortedWorkouts();
    const now = new Date();
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const inWeek = list.filter((w) => w.start >= weekStart).length;
    const inMonth = list.filter((w) => w.start >= monthStart).length;
    return `<div class="stack">
        <div class="tiles">
            <div class="tile"><b>${inWeek}</b><span>This week</span></div>
            <div class="tile"><b>${inMonth}</b><span>This month</span></div>
            <div class="tile"><b>${list.length}</b><span>All time</span></div>
        </div>
        ${yearOverview()}
        ${list.length ? list.map(histCard).join('') : '<div class="card center muted pad">No workouts yet.<br>Finish a workout and it shows up here.</div>'}
        <button class="btn btn-block" data-action="log-past">+ Log a past workout</button>
    </div>`;
}

/* ---------- Views: progress ---------- */
function sessionsFor(exId) {
    const out = [];
    for (const w of state.workouts) {
        for (const e of w.entries) {
            if (e.ex !== exId) continue;
            const sets = e.sets.filter(isLogged);
            if (!sets.length) continue;
            out.push({
                t: w.start,
                sets,
                top: Math.max(...sets.map((s) => s.w || 0)),
                e1rm: Math.max(...sets.map((s) => (s.r === 1 ? s.w || 0 : (s.w || 0) * (1 + s.r / 30)))),
                vol: sets.reduce((n, s) => n + (s.w || 0) * s.r, 0),
                reps: sets.reduce((n, s) => n + s.r, 0),
            });
        }
    }
    return out.sort((a, b) => a.t - b.t);
}

function exercisesWithData() {
    const seen = [];
    for (const w of sortedWorkouts()) {
        for (const e of w.entries) {
            if (!seen.includes(e.ex) && e.sets.some(isLogged)) seen.push(e.ex);
        }
    }
    return seen;
}

const RANGES = { '1M': 30, '3M': 91, '6M': 182, '1Y': 365, All: Infinity };
let chartModel = null;

function viewProgress() {
    const ids = exercisesWithData();
    chartModel = null;
    if (!ids.length) {
        return '<div class="card center muted pad">No progress yet.<br>Finish a workout and your lifts are charted here.</div>';
    }
    const p = ui.progress;
    if (!ids.includes(p.ex)) p.ex = ids[0];
    const sess = sessionsFor(p.ex);

    let metric = p.metric;
    if ((metric === 'weight' || metric === 'e1rm') && sess.every((s) => s.top === 0)) metric = 'reps';
    const M = {
        weight: { label: 'Top weight', get: (s) => toDisp(s.top), fmt: (v) => `${v} ${unit()}` },
        e1rm: { label: 'Est. 1RM', get: (s) => toDisp(s.e1rm), fmt: (v) => `${round2(Math.round(v * 10) / 10)} ${unit()}` },
        volume: { label: 'Volume', get: (s) => toDisp(s.vol), fmt: (v) => `${Math.round(v).toLocaleString()} ${unit()}` },
        reps: { label: 'Total reps', get: (s) => s.reps, fmt: (v) => `${v} reps` },
    }[metric];

    const cutoff = RANGES[p.range] === Infinity ? 0 : Date.now() - RANGES[p.range] * 864e5;
    const pts = sess.filter((s) => s.t >= cutoff).map((s) => ({ t: s.t, v: M.get(s) }));

    // Personal-record flags (top weight beats everything before it)
    let runMax = -1;
    const prFlags = new Map();
    sess.forEach((s, i) => {
        if (i > 0 && s.top > runMax && s.top > 0) prFlags.set(s.t, true);
        runMax = Math.max(runMax, s.top);
    });

    const bestTop = Math.max(...sess.map((s) => s.top));
    const bestE1 = Math.max(...sess.map((s) => s.e1rm));
    const seg = (action, items, cur) => `<div class="seg" role="group">${items.map(([v, l]) => `<button data-action="${action}" data-value="${v}" class="${v === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;

    const chart = pts.length
        ? buildChart(pts, M)
        : '<div class="center muted pad">No sessions in this range.</div>';

    return `<div class="stack">
        <select class="select" data-field="prog-ex" aria-label="Exercise">${ids.map((id) => `<option value="${id}" ${id === p.ex ? 'selected' : ''}>${esc(exName(id))}</option>`).join('')}</select>
        <div class="tiles two">
            <div class="tile"><b>${bestTop ? fmtW(bestTop) + ' ' + unit() : '—'}</b><span>Best weight</span></div>
            <div class="tile"><b>${bestE1 ? round2(Math.round(toDisp(bestE1) * 10) / 10) + ' ' + unit() : '—'}</b><span>Best est. 1RM</span></div>
            <div class="tile"><b>${sess.length}</b><span>Sessions</span></div>
            <div class="tile"><b>${esc(fmtDay(sess[sess.length - 1].t))}</b><span>Last session</span></div>
        </div>
        ${seg('prog-metric', [['weight', 'Weight'], ['e1rm', '1RM'], ['volume', 'Volume'], ['reps', 'Reps']], metric)}
        <div class="card chart-wrap">${chart}</div>
        ${seg('prog-range', Object.keys(RANGES).map((k) => [k, k]), p.range)}
        <div class="card"><h3>Sessions</h3>${[...sess].reverse().map((s) => `<div class="sess">
            <div><strong>${esc(fmtDay(s.t, true))}</strong>${prFlags.get(s.t) ? '<span class="badge">PR</span>' : ''}<div class="muted small">${esc(summarizeSets(s.sets))}</div></div>
            <div class="sess-val">${esc(M.fmt(M.get(s)))}</div></div>`).join('')}</div>
    </div>`;
}

function buildChart(points, M) {
    const W = 340, H = 210, L = 42, R = 14, T = 14, B = 28;
    const pw = W - L - R, ph = H - T - B;
    const vals = points.map((p) => p.v);
    const min = Math.min(...vals), max = Math.max(...vals);
    const span = max - min;
    const pad = span ? span * 0.18 : (max ? max * 0.1 : 1);
    const lo = Math.max(0, min - pad), hi = max + pad;
    const t0 = points[0].t, t1 = points[points.length - 1].t;
    const X = (t) => (t1 === t0 ? L + pw / 2 : L + ((t - t0) / (t1 - t0)) * pw);
    const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * ph;
    const axis = (v) => (v >= 10000 ? Math.round(v / 1000) + 'k' : v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));

    const pts = points.map((p) => ({ ...p, x: X(p.t), y: Y(p.v) }));
    const line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L');
    const first = pts[0], last = pts[pts.length - 1];
    // "Nice" round tick values (1, 2, 2.5, 5 × 10^n) inside the visible range
    const raw = (hi - lo) / 3;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm <= 1.5 ? 1 : norm <= 3 ? 2 : norm <= 3.5 ? 2.5 : norm <= 7 ? 5 : 10) * mag;
    const ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(round2(v));
    if (ticks.length < 2) ticks.push(lo, hi);

    chartModel = { W, pts, M };
    return `<div class="readout" id="chart-readout"><b>${esc(M.fmt(last.v))}</b><span>${esc(fmtDay(last.t))}</span></div>
    <svg id="chart" class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(M.label)} over time">
        <defs><linearGradient id="chart-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c6ff3d" stop-opacity=".28"/><stop offset="1" stop-color="#c6ff3d" stop-opacity="0"/></linearGradient></defs>
        ${ticks.map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${L - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${axis(v)}</text>`).join('')}
        ${pts.length > 1 ? `<path d="M${line}L${last.x.toFixed(1)},${T + ph}L${first.x.toFixed(1)},${T + ph}Z" fill="url(#chart-grad)"/>` : ''}
        <path class="line" d="M${line}"/>
        ${pts.length <= 60 ? pts.map((p) => `<circle class="pt" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.2"/>`).join('') : ''}
        <circle id="chart-dot" r="5.5" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}"/>
        <text x="${first.x.toFixed(1)}" y="${H - 8}" text-anchor="${pts.length > 1 ? 'start' : 'middle'}">${esc(fmtDay(first.t))}</text>
        ${pts.length > 1 ? `<text x="${last.x.toFixed(1)}" y="${H - 8}" text-anchor="end">${esc(fmtDay(last.t))}</text>` : ''}
    </svg>`;
}

function selectChartPoint(p) {
    const dot = $('#chart-dot');
    const out = $('#chart-readout');
    if (!dot || !out) return;
    dot.setAttribute('cx', p.x.toFixed(1));
    dot.setAttribute('cy', p.y.toFixed(1));
    out.innerHTML = `<b>${esc(chartModel.M.fmt(p.v))}</b><span>${esc(fmtDay(p.t))}</span>`;
}

function chartPointer(e) {
    const svg = e.target.closest && e.target.closest('#chart');
    if (!svg || !chartModel) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * chartModel.W;
    let best = null, d = Infinity;
    for (const p of chartModel.pts) {
        const dd = Math.abs(p.x - x);
        if (dd < d) { d = dd; best = p; }
    }
    if (best) selectChartPoint(best);
}
// remember the year overview's horizontal scroll (scroll events don't bubble, so listen in the capture phase)
document.addEventListener('scroll', (e) => { if (e.target && e.target.id === 'yearscroll') ui.yearScroll = e.target.scrollLeft; }, true);
document.addEventListener('pointerdown', chartPointer);
document.addEventListener('pointermove', chartPointer);

/* ---------- Views: settings ---------- */
function switchRow(key, label) {
    return `<label class="switch-row"><span>${label}</span><input type="checkbox" class="switch" data-setting="${key}" ${state.settings[key] ? 'checked' : ''}></label>`;
}

function viewSettings() {
    const s = state.settings;
    return `<div class="stack">
        <section class="card"><h3>Weight unit</h3>
            <div class="seg" role="group">
                <button data-action="set-unit" data-value="kg" class="${s.unit === 'kg' ? 'on' : ''}">kg</button>
                <button data-action="set-unit" data-value="lb" class="${s.unit === 'lb' ? 'on' : ''}">lb</button>
            </div>
        </section>
        <section class="card"><h3>Rest timer</h3>
            <button class="row-btn" data-action="timer-settings"><span>Target rest time</span><span>${fmtDur(s.rest)}</span></button>
            ${switchRow('autoStart', 'Start timer when I log a set')}
            ${switchRow('sound', 'Sound when rest is over')}
            ${switchRow('vibrate', 'Vibrate when rest is over')}
            ${switchRow('wakeLock', 'Keep screen on during workout')}
        </section>
        <section class="card"><h3>Exercises</h3>
            <button class="row-btn" data-action="manage-exercises"><span>Manage exercises &amp; machines</span><span>›</span></button>
        </section>
        <section class="card"><h3>Your data</h3>
            <p class="muted small" style="margin-bottom:12px">Everything is stored on this device only. Export a backup now and then — clearing browser data deletes your log.</p>
            <div class="btn-row"><button class="btn" data-action="export">Export backup</button><button class="btn" data-action="import">Import backup</button></div>
            <button class="link danger btn-block" data-action="reset-data">Erase all data</button>
        </section>
    </div>`;
}

/* ---------- Rest timer ---------- */
function renderTimerbar() {
    const el = $('#timerbar');
    if (!state.active) {
        el.hidden = true;
        el.innerHTML = '';
        return;
    }
    el.hidden = false;
    el.innerHTML = `<div class="tb-bar"><div id="t-fill"></div></div>
        <div class="tb-row">
            <div class="tb-time"><span class="tb-label" id="t-label">Rest</span><span class="tb-elapsed" id="t-elapsed">0:00</span></div>
            <button class="tb-btn main" id="t-toggle" data-action="timer-toggle" aria-label="Start rest timer"></button>
            <div class="tb-target">
                <button class="tb-btn" data-action="timer-adj" data-delta="-15" aria-label="15 seconds less">−15</button>
                <button class="tb-goal" data-action="timer-settings" aria-label="Edit rest timer"><small>Target</small>${fmtDur(state.settings.rest)}</button>
                <button class="tb-btn" data-action="timer-adj" data-delta="15" aria-label="15 seconds more">+15</button>
            </div>
        </div>`;
    $('#t-toggle').dataset.mode = '';
}

function startTimer() {
    state.timer = { startedAt: Date.now(), alerted: false };
    save();
    updateTick();
}
function stopTimer() {
    state.timer = { startedAt: null, alerted: false };
    save();
    updateTick();
}

function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }

function updateTick() {
    const now = Date.now();
    const w = state.active;
    if (w) setText($('#w-elapsed'), fmtClock((now - w.start) / 1000));

    const bar = $('#timerbar');
    if (!w || bar.hidden) return;
    const t = state.timer;
    const target = state.settings.rest;
    let elapsed = t.startedAt ? Math.floor((now - t.startedAt) / 1000) : 0;
    if (t.startedAt && elapsed > 3600) { stopTimer(); return; }

    const running = !!t.startedAt;
    const ready = running && elapsed >= target;
    if (running && elapsed < target && t.alerted) t.alerted = false;
    if (ready && !t.alerted) {
        t.alerted = true;
        save();
        fireAlert();
    }

    bar.classList.toggle('running', running);
    bar.classList.toggle('ready', ready);
    setText($('#t-elapsed'), fmtDur(elapsed));
    setText($('#t-label'), ready ? (elapsed > target ? `Ready · +${fmtDur(elapsed - target)}` : 'Ready!') : running ? 'Resting' : 'Rest');
    const fill = $('#t-fill');
    if (fill) fill.style.width = (running ? clamp((elapsed / target) * 100, 0, 100) : 0) + '%';
    const btn = $('#t-toggle');
    const mode = running ? 'stop' : 'start';
    if (btn && btn.dataset.mode !== mode) {
        btn.dataset.mode = mode;
        btn.innerHTML = running ? ICON.stop : ICON.play;
        btn.setAttribute('aria-label', running ? 'Stop rest timer' : 'Start rest timer');
    }
}

let audioCtx = null;
function ensureAudio() {
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = audioCtx || new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { /* audio unavailable */ }
}
function beep() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    [[0, 880], [0.22, 1175]].forEach(([d, f]) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, now + d);
        g.gain.exponentialRampToValueAtTime(0.35, now + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.18);
        o.connect(g).connect(audioCtx.destination);
        o.start(now + d);
        o.stop(now + d + 0.2);
    });
}
function fireAlert() {
    if (state.settings.sound) beep();
    if (state.settings.vibrate && navigator.vibrate) navigator.vibrate([200, 100, 200]);
    toast('Rest over — time for the next set');
}
document.addEventListener('pointerdown', ensureAudio, { passive: true });

function openTimerSheet() {
    const L = openLayer({ title: 'Rest timer' });
    const render = () => {
        const r = state.settings.rest;
        L.body.innerHTML = `<p class="muted small" style="margin-bottom:12px">Your target rest between sets. The timer counts up from the moment you log a set, so you always see how long you actually rested.</p>
            <div class="chips wrap">${REST_PRESETS.map((s) => `<button class="chip ${s === r ? 'on' : ''}" data-preset="${s}">${fmtDur(s)}</button>`).join('')}</div>
            <div class="custom"><span>Custom</span>
                <input id="rm" type="text" inputmode="numeric" value="${Math.floor(r / 60)}" aria-label="Minutes"><span>min</span>
                <input id="rs" type="text" inputmode="numeric" value="${r % 60}" aria-label="Seconds"><span>sec</span></div>
            ${switchRow('autoStart', 'Start timer when I log a set')}
            ${switchRow('sound', 'Sound when rest is over')}
            ${switchRow('vibrate', 'Vibrate when rest is over')}`;
    };
    render();
    L.foot.innerHTML = '<button class="btn btn-primary" data-layer-close>Done</button>';
    const applyRest = (sec) => {
        state.settings.rest = clamp(Math.round(sec), 5, 3600);
        save();
        renderTimerbar();
        updateTick();
    };
    L.body.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-preset]');
        if (chip) { applyRest(+chip.dataset.preset); render(); }
    });
    L.body.addEventListener('input', (e) => {
        if (e.target.id !== 'rm' && e.target.id !== 'rs') return;
        const m = parseInt($('#rm', L.body).value, 10) || 0;
        const s = parseInt($('#rs', L.body).value, 10) || 0;
        applyRest(m * 60 + s);
        L.body.querySelectorAll('[data-preset]').forEach((c) => c.classList.toggle('on', +c.dataset.preset === state.settings.rest));
    });
    L.onClose = () => renderAll();
}

/* ---------- Wake lock (keep the screen on while lifting) ---------- */
let wakeLock = null;
async function syncWakeLock() {
    const want = state.settings.wakeLock && state.active && document.visibilityState === 'visible';
    try {
        if (want && !wakeLock && 'wakeLock' in navigator) {
            wakeLock = await navigator.wakeLock.request('screen');
            wakeLock.addEventListener('release', () => { wakeLock = null; });
        } else if (!want && wakeLock) {
            await wakeLock.release();
            wakeLock = null;
        }
    } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { syncWakeLock(); updateTick(); });

/* ---------- Pickers & forms ---------- */
function openPicker(w) {
    const inWorkout = new Set(w.entries.map((e) => e.ex));
    const selected = new Set();
    const used = lastUsedMap();
    let query = '', group = 'All';

    const L = openLayer({ title: 'Add exercises', tall: true });
    L.sub.innerHTML = '<input class="search" type="search" placeholder="Search machines &amp; exercises" aria-label="Search" autocomplete="off"><div class="chips scroll"></div>';
    const input = $('.search', L.sub);
    const chips = $('.chips', L.sub);

    const renderChips = () => {
        chips.innerHTML = ['All', ...GROUPS].map((g) => `<button class="chip ${g === group ? 'on' : ''}" data-group="${g}">${g}</button>`).join('');
    };
    const renderList = () => {
        const q = query.trim().toLowerCase();
        const items = state.exercises
            .filter((x) => !x.archived && (group === 'All' || x.group === group) && (!q || x.name.toLowerCase().includes(q)))
            .sort((a, b) => (used[b.id] || 0) - (used[a.id] || 0) || a.name.localeCompare(b.name));
        L.body.innerHTML = items.length
            ? items.map((x) => {
                const added = inWorkout.has(x.id), sel = selected.has(x.id);
                return `<button class="pick-row ${sel ? 'sel' : ''}" data-id="${x.id}" ${added ? 'disabled' : ''}>
                    <span class="pick-main"><span class="pick-name">${esc(x.name)}</span><span class="pick-meta">${esc(x.group)}${added ? ' · already added' : ''}</span></span>
                    <span class="pick-check">${sel || added ? ICON.check : ''}</span></button>`;
            }).join('')
            : '<p class="muted center pad">No match. Tap “+ New” to create it.</p>';
        L.foot.innerHTML = `<button class="btn" data-new>+ New</button><button class="btn btn-primary" data-confirm ${selected.size ? '' : 'disabled'}>${selected.size ? 'Add ' + selected.size : 'Select exercises'}</button>`;
    };
    renderChips();
    renderList();

    input.addEventListener('input', () => { query = input.value; renderList(); });
    L.el.addEventListener('click', (e) => {
        const g = e.target.closest('[data-group]');
        if (g) { group = g.dataset.group; renderChips(); renderList(); return; }
        const row = e.target.closest('.pick-row');
        if (row && !row.disabled) {
            const id = row.dataset.id;
            if (selected.has(id)) selected.delete(id); else selected.add(id);
            renderList();
            return;
        }
        if (e.target.closest('[data-new]')) {
            openExerciseForm({
                name: query.trim(),
                group: group === 'All' ? 'Other' : group,
                onSave: (ex) => { selected.add(ex.id); query = ''; input.value = ''; renderList(); },
            });
            return;
        }
        if (e.target.closest('[data-confirm]') && selected.size) {
            addExercises(w, [...selected]);
            L.close();
        }
    });
}

function addExercises(w, ids) {
    const active = w === state.active;
    for (const id of ids) {
        if (w.entries.some((e) => e.ex === id)) continue;
        w.entries.push(newEntry(id, w, !active));
    }
    save();
    renderAll();
}

function openExerciseForm({ ex = null, name = '', group = 'Other', onSave = null }) {
    const L = openLayer({ title: ex ? 'Edit exercise' : 'New exercise', variant: 'dialog' });
    const cur = ex ? ex.group : group;
    L.body.innerHTML = `<label class="field"><span>Name</span><input type="text" id="ex-name" maxlength="40" autocomplete="off" value="${esc(ex ? ex.name : name)}" placeholder="e.g. Chest press machine"></label>
        <label class="field"><span>Muscle group</span><select id="ex-group">${GROUPS.map((g) => `<option ${g === cur ? 'selected' : ''}>${g}</option>`).join('')}</select></label>`;
    L.foot.innerHTML = `${ex ? '<button class="btn btn-danger" data-del>Delete</button>' : '<button class="btn" data-layer-close>Cancel</button>'}<button class="btn btn-primary" data-save>Save</button>`;
    const nameInput = $('#ex-name', L.body);
    setTimeout(() => nameInput.focus(), 60);

    const doSave = () => {
        const n = nameInput.value.trim();
        if (!n) { toast('Give it a name'); return; }
        if (state.exercises.some((x) => !x.archived && x.id !== (ex && ex.id) && x.name.toLowerCase() === n.toLowerCase())) {
            toast('You already have that exercise');
            return;
        }
        const g = $('#ex-group', L.body).value;
        let target = ex;
        if (target) { target.name = n; target.group = g; }
        else { target = { id: uid(), name: n, group: g }; state.exercises.push(target); }
        save();
        L.close();
        if (onSave) onSave(target);
        renderAll();
    };
    L.foot.addEventListener('click', async (e) => {
        if (e.target.closest('[data-save]')) doSave();
        if (e.target.closest('[data-del]')) {
            const ok = await confirmDialog({ title: 'Delete exercise?', message: `“${ex.name}” will be removed from your lists. Your logged history for it is kept.`, confirm: 'Delete', danger: true });
            if (ok) {
                ex.archived = true;
                save();
                L.close();
                if (onSave) onSave(null);
                renderAll();
            }
        }
    });
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSave(); });
}

function openManageExercises() {
    const L = openLayer({ title: 'Exercises & machines', tall: true });
    const render = () => {
        const items = state.exercises
            .filter((x) => !x.archived)
            .sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.name.localeCompare(b.name));
        L.body.innerHTML = items.map((x) => `<button class="pick-row" data-id="${x.id}"><span class="pick-main"><span class="pick-name">${esc(x.name)}</span><span class="pick-meta">${esc(x.group)}</span></span><span class="muted">Edit</span></button>`).join('')
            || '<p class="muted center pad">No exercises.</p>';
    };
    render();
    L.foot.innerHTML = '<button class="btn btn-primary" data-new>+ New exercise</button>';
    L.el.addEventListener('click', (e) => {
        if (e.target.closest('[data-new]')) { openExerciseForm({ onSave: render }); return; }
        const row = e.target.closest('.pick-row');
        if (row) openExerciseForm({ ex: exById(row.dataset.id), onSave: render });
    });
}

/* ---------- Past workout editor ---------- */
function openEditor(wid) {
    const w = findWorkout(wid);
    if (!w) return;
    const L = openLayer({ title: fmtDay(w.start, true), tall: true });
    L.el.dataset.wid = wid;
    L.body.classList.add('stack');
    L.foot.innerHTML = '<button class="btn btn-danger" data-action="delete-workout">Delete</button><button class="btn" data-action="repeat-workout">Do again</button><button class="btn btn-primary" data-layer-close>Done</button>';
    editor = { wid, layer: L };
    L.onClose = () => {
        const cur = findWorkout(wid);
        if (cur) {
            pruneWorkout(cur);
            if (!cur.entries.length) state.workouts = state.workouts.filter((x) => x.id !== wid);
            save();
        }
        editor = null;
        renderAll();
    };
    renderEditor();
}

function renderEditor() {
    const w = findWorkout(editor.wid);
    if (!w) { editor.layer.close(); return; }
    editor.layer.body.innerHTML = workoutBody(w, false) + '<button class="btn btn-block" data-action="add-exercise">+ Add exercise</button>';
}

/* ---------- Actions ---------- */
function ctx(el) {
    const wEl = el.closest('[data-wid]');
    const w = wEl ? findWorkout(wEl.dataset.wid) : null;
    const eEl = el.closest('[data-eid]');
    const entry = w && eEl ? w.entries.find((x) => x.id === eEl.dataset.eid) : null;
    const sEl = el.closest('[data-si]');
    return { w, entry, si: sEl ? +sEl.dataset.si : -1, active: !!w && w === state.active };
}

function startWorkout(template) {
    if (state.active) { toast('Finish your current workout first'); return; }
    const w = { id: uid(), start: Date.now(), end: null, entries: [] };
    state.active = w;
    state.timer = { startedAt: null, alerted: false };
    if (template) for (const e of template.entries) w.entries.push(newEntry(e.ex, w, false));
    save();
    ui.tab = 'workout';
    renderAll();
    if (!template) openPicker(w);
}

async function finishWorkout() {
    const w = state.active;
    if (!w) return;
    const logged = workoutSets(w);
    if (!logged) {
        const ok = await confirmDialog({ title: 'Nothing logged', message: 'You haven’t completed any sets. Discard this workout?', confirm: 'Discard', cancel: 'Keep going', danger: true });
        if (ok) discardActive();
        return;
    }
    const open = w.entries.reduce((n, e) => n + e.sets.filter((s) => !isLogged(s)).length, 0);
    const msg = `${logged} set${logged === 1 ? '' : 's'} logged` + (open ? ` · ${open} unchecked set${open === 1 ? '' : 's'} will be dropped` : '');
    const ok = await confirmDialog({ title: 'Finish workout?', message: msg, confirm: 'Finish', cancel: 'Keep going' });
    if (!ok || state.active !== w) return;
    w.end = Date.now();
    pruneWorkout(w);
    state.workouts.push(w);
    state.active = null;
    state.timer = { startedAt: null, alerted: false };
    save();
    ui.tab = 'history';
    renderAll();
    toast('Workout saved 💪');
}

function discardActive() {
    state.active = null;
    state.timer = { startedAt: null, alerted: false };
    save();
    renderAll();
}

function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `liftlog-backup-${ymd(Date.now())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const actions = {
    tab(el) {
        ui.tab = el.dataset.tab;
        renderAll();
        $('#view').scrollTop = 0;
    },
    'start-workout'() { startWorkout(); },
    'repeat-workout'(el) {
        const src = findWorkout(el.dataset.id || (ctx(el).w || {}).id);
        if (!src) return;
        if (state.active) { toast('Finish your current workout first'); return; }
        if (editor) editor.layer.close();
        startWorkout(src);
    },
    'add-exercise'(el) { const c = ctx(el); if (c.w) openPicker(c.w); },
    'toggle-set'(el) {
        const c = ctx(el);
        if (!c.entry || c.si < 0) return;
        const s = c.entry.sets[c.si];
        if (!s.done) {
            if (!(s.r > 0)) {
                toast('Enter the reps first');
                const input = el.closest('.set-row').querySelector('[data-field="r"]');
                if (input) input.focus();
                return;
            }
            s.done = true;
            if (c.active && state.settings.autoStart) startTimer();
        } else {
            s.done = false;
        }
        save();
        renderAll();
    },
    'add-set'(el) {
        const c = ctx(el);
        if (!c.entry) return;
        const prev = c.entry.sets[c.entry.sets.length - 1];
        c.entry.sets.push({ w: prev ? prev.w : null, r: prev ? prev.r : null, done: !c.active });
        save();
        renderAll();
    },
    'remove-last-set'(el) {
        const c = ctx(el);
        if (!c.entry) return;
        if (c.entry.sets.length > 1) c.entry.sets.pop();
        else toast('Use Remove to delete the exercise');
        save();
        renderAll();
    },
    'remove-set'(el) {
        const c = ctx(el);
        if (!c.entry || c.si < 0) return;
        c.entry.sets.splice(c.si, 1);
        if (!c.entry.sets.length) c.w.entries = c.w.entries.filter((x) => x !== c.entry);
        save();
        renderAll();
    },
    async 'remove-entry'(el) {
        const c = ctx(el);
        if (!c.entry) return;
        if (c.entry.sets.some(isLogged)) {
            const ok = await confirmDialog({ title: 'Remove exercise?', message: `“${exName(c.entry.ex)}” and its logged sets will be removed from this workout.`, confirm: 'Remove', danger: true });
            if (!ok) return;
        }
        c.w.entries = c.w.entries.filter((x) => x !== c.entry);
        save();
        renderAll();
    },
    finish() { finishWorkout(); },
    async 'cancel-workout'() {
        const ok = await confirmDialog({ title: 'Cancel workout?', message: 'Everything you logged in this workout will be thrown away.', confirm: 'Discard', cancel: 'Keep it', danger: true });
        if (ok) discardActive();
    },
    'timer-toggle'() { if (state.timer.startedAt) stopTimer(); else startTimer(); },
    'timer-adj'(el) {
        state.settings.rest = clamp(state.settings.rest + (+el.dataset.delta), 5, 3600);
        save();
        renderTimerbar();
        updateTick();
        if (ui.tab === 'settings') renderView();
    },
    'timer-settings'() { openTimerSheet(); },
    'open-workout'(el) { openEditor(el.dataset.id); },
    'year-prev'() { ui.year -= 1; ui.yearScroll = null; renderView(); },
    'year-next'() { ui.year += 1; ui.yearScroll = null; renderView(); },
    'year-day'(el) {
        const ids = gymDays()[el.dataset.day];
        if (ids) { openEditor(ids[ids.length - 1]); return; }
        const [y, m, d] = el.dataset.day.split('-').map(Number);
        toast(`${fmtDay(new Date(y, m - 1, d).getTime(), true)} · rest day`);
    },
    'log-past'() {
        const w = { id: uid(), start: Date.now(), end: null, entries: [] };
        w.end = w.start;
        state.workouts.push(w);
        save();
        openEditor(w.id);
        openPicker(w);
    },
    async 'delete-workout'(el) {
        const c = ctx(el);
        if (!c.w) return;
        const ok = await confirmDialog({ title: 'Delete workout?', message: 'This removes the workout from your history. It can’t be undone.', confirm: 'Delete', danger: true });
        if (!ok) return;
        const id = c.w.id;
        state.workouts = state.workouts.filter((x) => x.id !== id);
        save();
        if (editor) editor.layer.close();
        else renderAll();
        toast('Workout deleted');
    },
    'set-unit'(el) { state.settings.unit = el.dataset.value; save(); renderAll(); },
    'manage-exercises'() { openManageExercises(); },
    export() { exportData(); },
    import() { $('#import-file').click(); },
    async 'reset-data'() {
        const ok = await confirmDialog({ title: 'Erase everything?', message: 'All workouts, exercises and settings on this device will be deleted. Export a backup first if you want to keep them.', confirm: 'Erase all', danger: true });
        if (!ok) return;
        localStorage.removeItem(STORAGE_KEY);
        state = defaultState();
        ui.tab = 'workout';
        renderAll();
        toast('All data erased');
    },
    'prog-metric'(el) { ui.progress.metric = el.dataset.value; renderView(); },
    'prog-range'(el) { ui.progress.range = el.dataset.value; renderView(); },
};

document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const fn = actions[el.dataset.action];
    if (fn) fn(el, e);
});

/* ---------- Input handling ---------- */
document.addEventListener('input', (e) => {
    const el = e.target;
    const f = el.dataset && el.dataset.field;
    if (f !== 'w' && f !== 'r') return;
    const c = ctx(el);
    if (!c.entry || c.si < 0) return;
    const s = c.entry.sets[c.si];
    const raw = el.value.trim().replace(',', '.');
    if (f === 'w') {
        const n = parseFloat(raw);
        s.w = raw === '' || isNaN(n) || n < 0 ? null : fromDisp(n);
    } else {
        const n = parseInt(raw, 10);
        s.r = raw === '' || isNaN(n) || n < 0 ? null : n;
    }
    save();
});

document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.setting) {
        state.settings[el.dataset.setting] = el.checked;
        save();
        if (el.dataset.setting === 'wakeLock') syncWakeLock();
        return;
    }
    const f = el.dataset.field;
    if (f === 'prog-ex') {
        ui.progress.ex = el.value;
        renderView();
    } else if (f === 'date') {
        const c = ctx(el);
        const [y, m, d] = el.value.split('-').map(Number);
        if (!c.w || !y) return;
        const old = new Date(c.w.start);
        const delta = new Date(y, m - 1, d, old.getHours(), old.getMinutes()).getTime() - c.w.start;
        c.w.start += delta;
        if (c.w.end) c.w.end += delta;
        save();
        if (editor) $('h2', editor.layer.el).textContent = fmtDay(c.w.start, true);
    }
});

document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (el.classList && el.classList.contains('num')) setTimeout(() => { try { el.select(); } catch (err) { /* ignore */ } }, 0);
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('num')) e.target.blur();
});

$('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
        const data = JSON.parse(await file.text());
        if (!data || !Array.isArray(data.exercises) || !Array.isArray(data.workouts)) throw new Error('bad shape');
        const ok = await confirmDialog({ title: 'Import backup?', message: `This replaces everything on this device with the backup (${data.workouts.length} workouts).`, confirm: 'Replace', danger: true });
        if (!ok) return;
        state = normalize(data);
        save();
        renderAll();
        toast('Backup imported');
    } catch (err) {
        toast('That file isn’t a LiftLog backup');
    }
});

/* ---------- Boot ---------- */
if (state.timer.startedAt && Date.now() - state.timer.startedAt > 3600 * 1000) state.timer = { startedAt: null, alerted: false };
renderAll();
setInterval(updateTick, 250);

if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
}

})();
