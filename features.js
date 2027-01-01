'use strict';
/* =====================================================================
   LiftLog features: advancements UI, routines, exercise tools, plate
   calculator, workout summary, weekly goal and overview stats.
   Uses helpers from app.js; nothing here runs before app.js has loaded.
   ===================================================================== */

const STARTER_ROUTINES = [
    { name: 'Push', ex: ['Bench Press', 'Overhead Press', 'Incline Dumbbell Press', 'Lateral Raise', 'Triceps Pushdown'] },
    { name: 'Pull', ex: ['Deadlift', 'Lat Pulldown', 'Seated Cable Row', 'Face Pull', 'Dumbbell Curl'] },
    { name: 'Legs', ex: ['Squat', 'Leg Press', 'Romanian Deadlift', 'Leg Curl', 'Calf Raise'] },
    { name: 'Full body', ex: ['Squat', 'Bench Press', 'Barbell Row', 'Overhead Press', 'Cable Crunch'] },
];

const ACCENTS = {
    lime: ['#c6ff3d', '#0d1105'],
    blue: ['#5ab4ff', '#04121f'],
    orange: ['#ff9f43', '#1f0f02'],
    pink: ['#ff6fae', '#210510'],
    purple: ['#b18cff', '#10061f'],
    gold: ['#ffd23d', '#1c1502'],
};

const PLATES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
const BARS = { kg: [20, 15, 10, 0], lb: [45, 35, 15, 0] };


/* ---------- Celebrations ---------- */
function confetti(count = 70) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div');
    box.className = 'confetti';
    const theme = currentTheme();
    const colors = theme ? theme.confetti : ['var(--accent)', '#ffd23d', '#5ab4ff', '#ff6fae', '#fff'];
    for (let i = 0; i < count; i++) {
        const p = document.createElement('i');
        p.style.left = Math.random() * 100 + '%';
        p.style.background = colors[i % colors.length];
        p.style.animationDelay = Math.random() * 0.35 + 's';
        p.style.animationDuration = 1.3 + Math.random() * 1.1 + 's';
        p.style.setProperty('--dx', (Math.random() * 140 - 70) + 'px');
        box.appendChild(p);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 3000);
}

const bannerQueue = [];
let bannerBusy = false;
function showNextBanner() {
    if (bannerBusy || !bannerQueue.length) return;
    bannerBusy = true;
    const a = bannerQueue.shift();
    const el = $('#banner');
    el.innerHTML = `<span class="banner-ico">${a.icon}</span><span><b>Advancement made!</b><span>${esc(a.name)}</span></span>`;
    el.classList.add('show');
    if (state.settings.vibrate && navigator.vibrate) navigator.vibrate(120);
    setTimeout(() => {
        el.classList.remove('show');
        setTimeout(() => { bannerBusy = false; showNextBanner(); }, 350);
    }, 2600);
}

/**
 * Compare unlocked advancements with the ones already announced.
 * Returns the newly unlocked ones; `quiet` records them without fanfare.
 */
function checkAdvancements({ quiet = false, banner = true } = {}) {
    const res = evaluateAdvancements(state);
    const fresh = [];
    for (const a of res.list) {
        if (a.unlocked && !(a.id in state.seen)) {
            state.seen[a.id] = quiet ? 0 : Date.now();
            fresh.push(a);
        } else if (!a.unlocked && a.id in state.seen) {
            delete state.seen[a.id];
        }
    }
    save();
    if (!quiet && banner && fresh.length) {
        // one workout can unlock many at once: show the best three and count the rest
        const best = [...fresh].sort((a, b) => TIERS[b.tier] - TIERS[a.tier]);
        bannerQueue.push(...best.slice(0, 3));
        if (best.length > 3) bannerQueue.push({ icon: '🎉', name: `And ${best.length - 3} more` });
        showNextBanner();
    }
    return fresh;
}

/* ---------- Advancements tab ---------- */
let awardsCache = null;

const advValue = (a, v) => (a.ratio ? String(Math.floor(v * 100) / 100) : Math.floor(a.kg ? toDisp(v) : v).toLocaleString());
const advDesc = (a) => (a.kg ? a.desc.replace(/\d[\d,]*/, (m) => Math.round(toDisp(+m.replace(/,/g, ''))).toLocaleString() + ' ' + unit()) : a.desc);
const tierName = (tier) => tier[0].toUpperCase() + tier.slice(1);
const advProgress = (a) => `<span class="bar thin"><i style="width:${((a.value / a.target) * 100).toFixed(1)}%"></i></span><span class="adv-count">${advValue(a, a.value)} / ${advValue(a, a.target)}</span>`;

/** One advancement. Secret ones keep quiet until they are earned. */
function advCard(a) {
    const hidden = a.secret && !a.unlocked;
    return `<div class="adv ${a.unlocked ? 'on ' + a.tier : ''}">
        <span class="adv-ico">${hidden ? '❓' : a.icon}</span>
        <span class="adv-main">
            <span class="adv-name">${hidden ? 'Secret' : esc(a.name)}</span>
            <span class="adv-desc">${hidden ? 'Keep training to find out' : esc(advDesc(a))}</span>
            ${a.unlocked
                ? `<span class="adv-done">✓ ${tierName(a.tier)}${state.seen[a.id] ? ' · ' + esc(fmtDay(state.seen[a.id])) : ''}</span>`
                : hidden || a.target === 1 ? '' : advProgress(a)}
        </span>
    </div>`;
}

/** A whole ladder in one card: the medals so far and what comes next. */
function familyCard(f) {
    const done = f.items.filter((a) => a.unlocked);
    const top = done[done.length - 1];
    const next = f.items.find((a) => !a.unlocked);
    return `<button class="adv fam ${top ? 'on ' + top.tier : ''}" data-action="adv-family" data-key="${f.key}">
        <span class="adv-ico">${f.icon}</span>
        <span class="adv-main">
            <span class="fam-top"><span class="adv-name">${esc(f.title)}</span><span class="muted small">${done.length}/${f.items.length}</span></span>
            <span class="adv-desc">${next ? `Next: ${esc(next.name)} · ${esc(advDesc(next))}` : `All done: ${esc(top.name)} 🏁`}</span>
            ${next ? advProgress(next) : ''}
            <span class="pips" aria-hidden="true">${f.items.map((a) => `<i class="${a.unlocked ? a.tier : ''}"></i>`).join('')}</span>
        </span>
    </button>`;
}

function levelCard(res, compact) {
    return `<${compact ? 'button data-action="tab" data-tab="awards"' : 'div'} class="card level${compact ? ' compact' : ''}">
        <div class="level-badge"><small>LVL</small>${res.level}</div>
        <div class="level-main">
            <div class="level-top"><strong>${res.rank}</strong><span class="muted small">${res.earned}/${res.list.length} advancements</span></div>
            <div class="bar"><i style="width:${res.levelPct.toFixed(1)}%"></i></div>
            <div class="muted small">${res.toNext.toLocaleString()} XP to level ${res.level + 1}</div>
        </div>
    </${compact ? 'button' : 'div'}>`;
}

function viewAwards() {
    const res = evaluateAdvancements(state);
    awardsCache = res;
    const cat = CATEGORIES.includes(ui.awardCat) ? ui.awardCat : CATEGORIES[0];
    const medals = Object.keys(TIERS).map((t) => `<span class="medal ${t}"><b>${res.list.filter((a) => a.unlocked && a.tier === t).length}</b><small>${tierName(t)}</small></span>`).join('');
    const next = res.families
        .map((f) => f.items.find((a) => !a.unlocked))
        .filter((a) => a && !a.secret && a.value > 0)
        .sort((a, b) => b.value / b.target - a.value / a.target)
        .slice(0, 3);
    const recent = res.list
        .filter((a) => a.unlocked && state.seen[a.id])
        .sort((a, b) => state.seen[b.id] - state.seen[a.id])
        .slice(0, 3);
    const chips = CATEGORIES.map((g) => {
        const items = res.list.filter((a) => a.group === g);
        return `<button class="chip sub ${g === cat ? 'on' : ''}" data-action="adv-cat" data-value="${g}" aria-pressed="${g === cat}">${g} ${items.filter((a) => a.unlocked).length}/${items.length}</button>`;
    }).join('');

    return `<div class="stack">
        ${levelCard(res, false)}
        <div class="card medals">${medals}</div>
        ${next.length ? '<div class="section-title">Almost there</div>' + next.map(advCard).join('') : ''}
        ${recent.length ? '<div class="section-title">Latest earned</div>' + recent.map(advCard).join('') : ''}
        <div class="section-title">All advancements</div>
        <div class="chips wrap">${chips}</div>
        ${res.families.filter((f) => f.group === cat).map((f) => (f.items.length > 1 ? familyCard(f) : advCard(f.items[0]))).join('')}
    </div>`;
}

function openFamily(key) {
    const f = evaluateAdvancements(state).families.find((x) => x.key === key);
    if (!f) return;
    const L = openLayer({ title: `${f.icon} ${f.title}`, tall: true });
    L.body.classList.add('stack');
    L.body.innerHTML = f.items.map(advCard).join('');
}

/* ---------- Weekly goal ---------- */
function weekCard() {
    const goal = state.settings.weeklyGoal;
    const trained = state.workouts.filter((w) => w.entries.some((e) => workSets(e).length));
    const weekStart = weekStartOf(Date.now());
    const dayKeys = new Set(trained.filter((w) => w.start >= weekStart).map((w) => ymd(w.start)));
    const done = dayKeys.size;
    const streak = weekStreaks(trained.map((w) => w.start), state.settings.pauseStreak ? pausedWeeks(state.breaks) : undefined).current;
    const d0 = new Date(weekStart);
    const today = ymd(Date.now());
    const dots = DAY_NAMES.map((n, i) => {
        const key = ymd(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i));
        const planned = key >= today && planRoutine(state.plan[i]) ? 'planned' : '';
        return `<span class="wd ${dayKeys.has(key) ? 'on' : ''} ${key === today ? 'today' : ''} ${planned}">${n[0]}</span>`;
    }).join('');
    const C = 2 * Math.PI * 26;
    const pct = Math.min(1, done / goal);
    return `<div class="card week">
        <svg class="ring" viewBox="0 0 64 64" role="img" aria-label="${done} of ${goal} gym days this week">
            <circle cx="32" cy="32" r="26"/><circle class="val" cx="32" cy="32" r="26" stroke-dasharray="${(C * pct).toFixed(1)} ${C.toFixed(1)}" ${pct ? '' : 'style="display:none"'}/>
            <text x="32" y="37" text-anchor="middle">${done}/${goal}</text>
        </svg>
        <div class="week-main">
            <div class="level-top"><strong>${done >= goal ? 'Goal reached! 🎉' : 'This week'}</strong><span class="streak">🔥 ${streak} week${streak === 1 ? '' : 's'}</span></div>
            <div class="week-days">${dots}</div>
        </div>
    </div>`;
}

function backupNudge() {
    const n = state.workouts.length;
    if (n < 5) return '';
    const since = state.lastExport || Math.min(...state.workouts.map((w) => w.start));
    if (Date.now() - since < 30 * 864e5) return '';
    return '<div class="card nudge"><span>💾 You haven’t saved a backup in a while.</span><button class="btn btn-sm" data-action="export">Export</button></div>';
}

/* ---------- Routines ---------- */
function routineSection() {
    const mine = state.routines;
    const chips = mine.length
        ? mine.map((r) => `<div class="routine">
                <button class="routine-go" data-action="start-routine" data-id="${r.id}"><b>${esc(r.name)}</b><span>${esc(r.ex.map(exName).join(' · '))}</span></button>
                <button class="icon-btn" data-action="edit-routine" data-id="${r.id}" aria-label="Edit ${esc(r.name)}">⋯</button>
            </div>`).join('')
        : STARTER_ROUTINES.map((r, i) => `<div class="routine">
                <button class="routine-go" data-action="start-starter" data-id="${i}"><b>${r.name}</b><span>${r.ex.join(' · ')}</span></button>
            </div>`).join('');
    return `<div class="section-title">${mine.length ? 'My routines' : 'Starter routines'}</div>${chips}<button class="btn btn-block" data-action="new-routine">+ New routine</button>`;
}

function starterIds(r) {
    return r.ex.map((n) => state.exercises.find((e) => !e.archived && e.name === n)).filter(Boolean).map((e) => e.id);
}

function saveAsRoutine(w) {
    const ids = [...new Set(w.entries.map((e) => e.ex))];
    if (!ids.length) { toast('Nothing to save yet'); return; }
    openRoutineForm({ name: w.name || '', ex: ids });
}

function openRoutineForm({ id = null, name = '', ex = [] }) {
    const L = openLayer({ title: id ? 'Edit routine' : ex.length ? 'Save routine' : 'New routine', variant: 'dialog' });
    let list = [...ex];
    const render = () => {
        const current = $('#rt-name', L.body) ? $('#rt-name', L.body).value : name;
        L.body.innerHTML = `<label class="field"><span>Name</span><input type="text" id="rt-name" maxlength="30" autocomplete="off" value="${esc(current)}" placeholder="e.g. Push day"></label>
            <div class="routine-list">${list.map((x, i) => `<div class="routine-item"><span>${esc(exName(x))}</span>
                <button class="mini" data-up="${i}" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button>
                <button class="mini" data-drop="${i}" aria-label="Remove">✕</button></div>`).join('')}</div>
            <button class="btn btn-block" data-add>+ Add exercises</button>`;
    };
    render();
    L.foot.innerHTML = `${id ? '<button class="btn btn-danger" data-del>Delete</button>' : '<button class="btn" data-layer-close>Cancel</button>'}<button class="btn btn-primary" data-save>Save</button>`;
    L.body.addEventListener('click', (e) => {
        const up = e.target.closest('[data-up]');
        const drop = e.target.closest('[data-drop]');
        if (up) { const i = +up.dataset.up; [list[i - 1], list[i]] = [list[i], list[i - 1]]; render(); }
        if (drop) { list.splice(+drop.dataset.drop, 1); render(); }
        if (e.target.closest('[data-add]')) {
            openPicker({ entries: list.map((x) => ({ ex: x })) }, (ids) => { list.push(...ids); render(); });
        }
    });
    L.foot.addEventListener('click', (e) => {
        if (e.target.closest('[data-save]')) {
            const n = $('#rt-name', L.body).value.trim();
            if (!n) { toast('Give it a name'); return; }
            if (!list.length) { toast('Add at least one exercise'); return; }
            const existing = state.routines.find((r) => r.id === id);
            if (existing) { existing.name = n; existing.ex = list; }
            else state.routines.push({ id: uid(), name: n, ex: list });
            save();
            L.close();
            renderAll();
            toast('Routine saved');
            checkAdvancements();
        }
        if (e.target.closest('[data-del]')) {
            const i = state.routines.findIndex((r) => r.id === id);
            const [removed] = state.routines.splice(i, 1);
            save();
            L.close();
            renderAll();
            toast('Routine deleted', 'Undo', () => { state.routines.splice(i, 0, removed); save(); renderAll(); });
        }
    });
}

/* ---------- Personal records & suggestions ---------- */
/** Is this freshly ticked set better than anything done before for the exercise? */
function isPersonalRecord(w, entry, set) {
    if (set.warm) return false;
    const previous = [];
    for (const h of state.workouts) {
        if (h.id === w.id || h.start >= w.start) continue;
        for (const e of h.entries) if (e.ex === entry.ex) previous.push(...workSets(e));
    }
    if (!previous.length) return false; // the first time is not a record
    for (const e of w.entries) if (e.ex === entry.ex) previous.push(...workSets(e).filter((s) => s !== set));
    if (isAssisted(exById(entry.ex))) return beatsAssisted(set, previous);
    const top = Math.max(...previous.map((s) => s.w || 0));
    const e1 = Math.max(...previous.map(e1rmOf));
    if (!set.w) return !top && set.r > Math.max(...previous.map((s) => s.r));
    return set.w > top + 1e-6 || e1rmOf(set) > e1 + 1e-6;
}

/** After hitting the rep target on every top set, propose the next step: more weight, or less assistance. */
function suggestion(last, assisted = false) {
    if (!last) return null;
    const sets = last.sets.filter((s) => !s.warm && s.w > 0);
    if (!sets.length) return null;
    const top = (assisted ? Math.min : Math.max)(...sets.map((s) => s.w));
    if (!sets.filter((s) => s.w === top).every((s) => s.r >= state.settings.repTarget)) return null;
    const step = unit() === 'lb' ? fromDisp(5) : 2.5;
    return { from: top, to: assisted ? Math.max(0, top - step) : top + step };
}

/* ---------- Exercise menu ---------- */
function openExerciseMenu(w, entry) {
    const ex = exById(entry.ex);
    if (!ex) return;
    const L = openLayer({ title: ex.name });
    const active = w === state.active;
    const idx = w.entries.indexOf(entry);
    const rest = ex.rest || 0;
    const past = sessionsFor(ex.id).filter((s) => s.t < w.start).slice(-3).reverse();
    L.body.innerHTML = `
        ${past.length ? `<div class="em-past">${past.map((s) => `<div class="sess"><span class="muted small">${esc(fmtDay(s.t, true))}</span><span class="small">${esc(summarizeSets(s.sets))}</span></div>`).join('')}</div>` : ''}
        <label class="field"><span>Note (seat height, grip, pin…)</span><input type="text" id="em-note" maxlength="120" autocomplete="off" value="${esc(ex.note || '')}" placeholder="e.g. Seat 4, narrow grip"></label>
        <label class="field"><span>Rest time for this exercise</span><select id="em-rest">
            <option value="0">Default (${fmtDur(state.settings.rest)})</option>
            ${[...new Set([...REST_PRESETS, ...(rest ? [rest] : [])])].sort((a, b) => a - b).map((s) => `<option value="${s}" ${s === rest ? 'selected' : ''}>${fmtDur(s)}</option>`).join('')}
        </select></label>
        <div class="menu">
            <button class="menu-item" data-do="swap">🔁 ${active ? 'Machine taken? Swap exercise' : 'Change exercise'}</button>
            <button class="menu-item" data-do="warmup">🔥 Add warm-up sets</button>
            <button class="menu-item" data-do="plates">🧮 Plate calculator</button>
            <button class="menu-item" data-do="progress">📈 See progress</button>
            <button class="menu-item" data-do="up" ${idx > 0 ? '' : 'disabled'}>⬆️ Move up</button>
            <button class="menu-item" data-do="down" ${idx < w.entries.length - 1 ? '' : 'disabled'}>⬇️ Move down</button>
            <button class="menu-item danger" data-do="remove">🗑️ Remove from workout</button>
        </div>`;
    L.foot.innerHTML = '<button class="btn btn-primary" data-layer-close>Done</button>';
    $('#em-note', L.body).addEventListener('input', (e) => { ex.note = e.target.value; save(); });
    $('#em-rest', L.body).addEventListener('change', (e) => { ex.rest = +e.target.value || null; save(); });
    L.onClose = () => renderAll();

    L.body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-do]');
        if (!b) return;
        const what = b.dataset.do;
        const heaviest = Math.max(0, ...entry.sets.map((s) => s.w || 0));
        if (what === 'swap') {
            L.close();
            openPicker(w, (ids) => swapExercise(w, entry, ids));
        } else if (what === 'warmup') {
            if (!heaviest) { toast('Enter a working weight first'); return; }
            if (entry.sets.some((s) => s.warm)) { toast('Warm-up sets already added'); return; }
            const step = unit() === 'lb' ? 5 : 2.5;
            const round = (kg) => fromDisp(Math.round(toDisp(kg) / step) * step);
            entry.sets.unshift(...[[0.4, 10], [0.6, 6], [0.8, 3]].map(([p, r]) => ({ w: round(heaviest * p), r, done: !active, warm: true })));
            save();
            L.close();
        } else if (what === 'plates') {
            openPlates(heaviest);
        } else if (what === 'progress') {
            L.close();
            if (editor) editor.layer.close();
            ui.tab = 'progress';
            ui.progress.view = 'lifts';
            ui.progress.ex = ex.id;
            renderAll();
            $('#view').scrollTop = 0;
        } else if (what === 'up' || what === 'down') {
            const j = idx + (what === 'up' ? -1 : 1);
            [w.entries[idx], w.entries[j]] = [w.entries[j], w.entries[idx]];
            save();
            L.close();
        } else if (what === 'remove') {
            L.close();
            removeEntry(w, entry);
        }
    });
}

function swapExercise(w, entry, ids) {
    const i = w.entries.indexOf(entry);
    if (i < 0) return;
    if (w !== state.active) {
        // fixing a past log: keep the sets, change what they were done on
        entry.ex = ids[0];
        entry.sets.forEach((s) => delete s.pr);
        save();
        renderAll();
        return;
    }
    // sets already done stay where they are; otherwise the new exercise takes its place
    const keep = entry.sets.some(isLogged);
    w.entries.splice(keep ? i + 1 : i, keep ? 0 : 1, ...ids.map((id) => newEntry(id, w, false)));
    save();
    renderAll();
}

function removeEntry(w, entry) {
    const i = w.entries.indexOf(entry);
    w.entries.splice(i, 1);
    save();
    renderAll();
    toast(`Removed ${exName(entry.ex)}`, 'Undo', () => { w.entries.splice(i, 0, entry); save(); renderAll(); });
}

/* ---------- Plate calculator ---------- */
function openPlates(kg = 0) {
    const u = unit();
    const L = openLayer({ title: 'Plate calculator' });
    let bar = BARS[u][0];
    let target = kg ? toDisp(kg) : '';
    L.body.innerHTML = `<label class="field"><span>Total weight (${u})</span><input type="text" id="pl-w" inputmode="decimal" autocomplete="off" value="${target}"></label>
        <div class="field"><span>Bar</span><div class="chips wrap" id="pl-bars"></div></div>
        <div id="pl-out"></div>`;
    L.foot.innerHTML = '<button class="btn btn-primary" data-layer-close>Done</button>';
    const render = () => {
        $('#pl-bars', L.body).innerHTML = BARS[u].map((b) => `<button class="chip ${b === bar ? 'on' : ''}" data-bar="${b}">${b ? b + ' ' + u : 'No bar'}</button>`).join('');
        const out = $('#pl-out', L.body);
        const total = parseFloat(String(target).replace(',', '.'));
        if (!(total > 0)) { out.innerHTML = '<p class="muted center pad">Type a weight to see the plates.</p>'; return; }
        if (total < bar) { out.innerHTML = '<p class="muted center pad">That’s lighter than the bar.</p>'; return; }
        let side = (total - bar) / 2;
        const used = [];
        for (const p of PLATES[u]) while (side >= p - 1e-6) { used.push(p); side -= p; }
        const max = PLATES[u][0];
        out.innerHTML = `<p class="muted small center">On each side</p>
            <div class="plates"><span class="sleeve"></span>${used.map((p) => `<span class="plate" style="height:${34 + (p / max) * 74}px">${p}</span>`).join('') || '<span class="muted">Empty bar</span>'}</div>
            ${side > 0.01 ? `<p class="muted small center">${round2(side * 2)} ${u} can’t be made with standard plates.</p>` : ''}`;
    };
    render();
    $('#pl-w', L.body).addEventListener('input', (e) => { target = e.target.value; render(); });
    L.body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-bar]');
        if (b) { bar = +b.dataset.bar; render(); }
    });
}

/* ---------- Workout summary ---------- */
function showSummary(w, fresh) {
    const res = evaluateAdvancements(state);
    const prs = w.entries.flatMap((e) => e.sets.filter((s) => s.pr).map((s) => `${exName(e.ex)}: ${s.w ? fmtW(s.w) + ' ' + unit() + ' × ' : ''}${s.r}${s.w ? '' : ' reps'}`));
    const mins = Math.max(1, Math.round((w.end - w.start) / 60000));
    const text = `${w.name || 'Workout'} done 💪 ${mins} min · ${workoutSets(w)} sets · ${fmtVol(workoutVolume(w))}${prs.length ? ` · ${prs.length} PR` : ''}`;
    const L = openLayer({ title: 'Workout complete! 💪', tall: true });
    L.body.classList.add('stack');
    L.body.innerHTML = `
        <div class="tiles two">
            <div class="tile"><b>${mins} min</b><span>Duration</span></div>
            <div class="tile"><b>${workoutSets(w)}</b><span>Working sets</span></div>
            <div class="tile"><b>${fmtVol(workoutVolume(w))}</b><span>Volume</span></div>
            <div class="tile ${prs.length ? 'pr-card' : ''}"><b>${prs.length}</b><span>Personal records</span></div>
        </div>
        ${prs.length ? `<div class="card pr-card"><h3>New records</h3>${prs.map((p) => `<div class="sess"><span>🏆 ${esc(p)}</span></div>`).join('')}</div>` : ''}
        ${fresh.length ? `<div class="card"><h3>Advancements made</h3>${[...fresh].sort((a, b) => TIERS[b.tier] - TIERS[a.tier]).slice(0, 6).map((a) => `<div class="sess"><span>${a.icon} <strong>${esc(a.name)}</strong><div class="muted small">${esc(advDesc(a))}</div></span></div>`).join('')}${fresh.length > 6 ? `<p class="muted small center">…and ${fresh.length - 6} more in Awards</p>` : ''}</div>` : ''}
        ${levelCard(res, false)}
        <button class="btn btn-block" data-do="routine">📋 Save as routine</button>
        ${navigator.share ? '<button class="btn btn-block" data-do="share">📤 Share</button>' : ''}`;
    L.foot.innerHTML = '<button class="btn btn-primary" data-layer-close>Done</button>';
    L.body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-do]');
        if (!b) return;
        if (b.dataset.do === 'routine') saveAsRoutine(w);
        else navigator.share({ text }).catch(() => {});
    });
    if (prs.length || fresh.length) confetti(100);
}

/* ---------- Overview: totals, muscle balance, body weight ---------- */
// Main muscles are always listed (so gaps stand out); "general" and minor ones only once trained
function muscleBars(counts, max) {
    const minor = ['Rotator Cuff', 'Adductors', 'Abductors', 'Shins', 'Hip Flexors'];
    return Object.entries(REGIONS).map(([region, list]) => {
        const total = list.reduce((n, g) => n + counts[g], 0);
        const rows = list.filter((g) => counts[g] || (region !== 'Other' && !minor.includes(g) && (g !== region || region === 'Chest')));
        if (!rows.length) return '';
        return `<div class="muscle-region"><span>${region}</span><span>${total} set${total === 1 ? '' : 's'}</span></div>` +
            rows.map((g) => `<div class="muscle"><span>${region === 'Chest' && g === 'Chest' ? 'Mid Chest' : g}</span><span class="bar"><i style="width:${(counts[g] / max) * 100}%"></i></span><b>${counts[g]}</b></div>`).join('');
    }).join('');
}

function viewOverview() {
    const stats = computeStats(state);
    const since = Date.now() - 7 * 864e5;
    const counts = Object.fromEntries(GROUPS.map((g) => [g, 0]));
    for (const w of state.workouts) {
        if (w.start < since) continue;
        for (const e of w.entries) {
            const ex = exById(e.ex);
            if (ex) counts[ex.group in counts ? ex.group : 'Other'] += workSets(e).length;
        }
    }
    const max = Math.max(1, ...Object.values(counts));
    const minutes = state.workouts.reduce((n, w) => n + (w.end > w.start && w.end - w.start < 864e5 ? (w.end - w.start) / 60000 : 0), 0);
    const body = [...state.bodyweight].sort((a, b) => a.t - b.t);
    const latest = body[body.length - 1];
    const M = { label: 'Body weight', fmt: (v) => `${v} ${unit()}` };
    chartModel = null;

    return `<div class="tiles two">
            <div class="tile"><b>${fmtVol(stats.volume)}</b><span>Total lifted</span></div>
            <div class="tile"><b>${Math.round(minutes / 60)} h</b><span>Time in the gym</span></div>
            <div class="tile"><b>${stats.reps.toLocaleString()}</b><span>Total reps</span></div>
            <div class="tile"><b>${stats.prs}</b><span>Personal records</span></div>
        </div>
        <div class="card"><h3>Sets per muscle · last 7 days</h3>${muscleBars(counts, max)}
        </div>
        <div class="card chart-wrap"><h3>Body weight</h3>
            ${body.length ? buildChart(body.map((p) => ({ t: p.t, v: toDisp(p.kg) })), M) : '<p class="muted center pad">Log your weight to see the trend.</p>'}
            <div class="bw-row"><input type="text" id="bw-input" inputmode="decimal" autocomplete="off" placeholder="${latest ? fmtW(latest.kg) : 'Weight'} ${unit()}" aria-label="Body weight in ${unit()}"><button class="btn btn-primary" data-action="log-body">Log today</button></div>
            ${latest ? `<button class="link btn-block" data-action="undo-body">Remove last entry (${esc(fmtDay(latest.t))})</button>` : ''}
        </div>`;
}

/* ---------- Workout length ---------- */
// 0 means unknown (back-dated entry, or left open for more than a day)
const workoutMinutes = (w) => (w.end > w.start && w.end - w.start < 864e5 ? Math.max(1, Math.round((w.end - w.start) / 60000)) : 0);
const fmtMins = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`);

// Same routine = same name; unnamed workouts match if they used the same exercises
const routineKey = (w) => (w.name ? 'n:' + w.name.toLowerCase() : 'e:' + [...new Set(w.entries.map((e) => e.ex))].sort().join(','));
function routineLabel(w) {
    if (w.name) return w.name;
    const names = [...new Set(w.entries.map((e) => exName(e.ex)))];
    return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '');
}

/** Longest, shortest and average length for every routine done at least twice (newest first). */
function lengthStats() {
    const groups = new Map();
    for (const w of sortedWorkouts()) {
        const mins = workoutMinutes(w);
        if (!mins || !w.entries.length) continue;
        const key = routineKey(w);
        if (!groups.has(key)) groups.set(key, { label: routineLabel(w), list: [] });
        groups.get(key).list.push({ w, mins });
    }
    return [...groups.values()].filter((g) => g.list.length > 1).map((g) => {
        const byLength = [...g.list].sort((a, b) => a.mins - b.mins);
        return {
            label: g.label,
            count: g.list.length,
            shortest: byLength[0],
            longest: byLength[byLength.length - 1],
            average: Math.round(g.list.reduce((n, x) => n + x.mins, 0) / g.list.length),
        };
    });
}

/** Workout id -> 'Longest' / 'Shortest' badge for the history list. */
function lengthBadges(stats) {
    const marks = new Map();
    for (const g of stats) {
        if (g.longest.mins === g.shortest.mins) continue;
        marks.set(g.longest.w.id, 'Longest');
        marks.set(g.shortest.w.id, 'Shortest');
    }
    return marks;
}

function lengthCard(stats) {
    const row = (title, x) => `<button class="len" data-action="open-workout" data-id="${x.w.id}"><span>${title}</span><b>${fmtMins(x.mins)}</b><small>${esc(fmtDay(x.w.start))}</small></button>`;
    return `<section class="card"><h3>Workout length by routine</h3>
        ${stats.map((g) => `<div class="len-group">
            <div class="level-top"><strong>${esc(g.label)}</strong><span class="muted small">${g.count}× · avg ${fmtMins(g.average)}</span></div>
            <div class="len-row">${row('Longest', g.longest)}${row('Shortest', g.shortest)}</div>
        </div>`).join('') || '<p class="muted small">Do the same routine twice to compare your longest and shortest session.</p>'}
    </section>`;
}

/* ---------- Time off (vacation, sick …) ---------- */
// Stored as { id, type, from, to, note } with local 'YYYY-MM-DD' dates, both days included
const TIME_OFF = {
    vacation: { icon: '🏖️', label: 'Vacation' },
    sick: { icon: '🤒', label: 'Sick' },
    injury: { icon: '🤕', label: 'Injury' },
    busy: { icon: '📅', label: 'Busy' },
    other: { icon: '📝', label: 'Other' },
};
const offType = (b) => (Object.hasOwn(TIME_OFF, b.type) ? b.type : 'other');
const dayTime = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const offLength = (b) => Math.round((dayTime(b.to) - dayTime(b.from)) / 864e5) + 1;
const breakOn = (key) => [...state.breaks].reverse().find((b) => b.from <= key && key <= b.to);

function offCard(b) {
    const t = TIME_OFF[offType(b)];
    const n = offLength(b);
    const range = b.from === b.to ? fmtDay(dayTime(b.from), true) : `${fmtDay(dayTime(b.from))} – ${fmtDay(dayTime(b.to))}`;
    return `<button class="card hist off-card off-${offType(b)}" data-action="edit-timeoff" data-id="${esc(b.id)}">
        <div class="hist-top"><strong>${t.icon} ${t.label}</strong><span class="hist-len">${n} day${n === 1 ? '' : 's'}</span></div>
        <div class="hist-ex">${esc(range)}</div>
        ${b.note ? `<div class="hist-note">“${esc(b.note)}”</div>` : ''}
    </button>`;
}

function openTimeOff(existing, day = ymd(Date.now())) {
    const L = openLayer({ title: existing ? 'Edit time off' : 'Add time off', variant: 'dialog' });
    let type = existing ? offType(existing) : 'vacation';
    L.body.classList.add('stack');
    L.body.innerHTML = `<div class="chips" id="off-types">${Object.entries(TIME_OFF).map(([k, t]) => `<button class="chip ${k === type ? 'on' : ''}" data-type="${k}" aria-pressed="${k === type}">${t.icon} ${t.label}</button>`).join('')}</div>
        <div class="off-dates">
            <label class="field"><span>From</span><input type="date" id="off-from" value="${existing ? existing.from : day}"></label>
            <label class="field"><span>To</span><input type="date" id="off-to" value="${existing ? existing.to : day}"></label>
        </div>
        <label class="field"><span>Note (optional)</span><input type="text" id="off-note" maxlength="80" autocomplete="off" placeholder="e.g. Trip to Spain, flu" value="${esc(existing ? existing.note : '')}"></label>`;
    L.foot.innerHTML = `${existing ? '<button class="btn btn-danger" data-del>Delete</button>' : '<button class="btn" data-layer-close>Cancel</button>'}<button class="btn btn-primary" data-save>Save</button>`;

    const from = $('#off-from', L.body);
    const to = $('#off-to', L.body);
    from.addEventListener('change', () => { if (to.value < from.value) to.value = from.value; });

    L.el.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-type]');
        if (chip) {
            type = chip.dataset.type;
            for (const c of $('#off-types', L.body).children) {
                c.classList.toggle('on', c === chip);
                c.setAttribute('aria-pressed', c === chip);
            }
            return;
        }
        if (e.target.closest('[data-save]')) {
            const a = from.value || to.value;
            const z = to.value || from.value;
            if (!a) { toast('Pick a date first'); return; }
            const entry = { id: existing ? existing.id : uid(), type, from: a < z ? a : z, to: a < z ? z : a, note: $('#off-note', L.body).value.trim() };
            state.breaks = [...state.breaks.filter((b) => b.id !== entry.id), entry];
            save();
            L.close();
            renderView();
        } else if (e.target.closest('[data-del]')) {
            state.breaks = state.breaks.filter((b) => b.id !== existing.id);
            save();
            L.close();
            renderView();
            toast('Time off deleted', 'Undo', () => { state.breaks.push(existing); save(); renderView(); });
        }
    });
}

/* Starting takes one tap, so ask first in case it was an accident */
async function askToStart(template, title) {
    if (state.active) { toast('Finish your current workout first'); return; }
    const names = template.entries.filter((e) => exById(e.ex)).map((e) => exName(e.ex)).join(' · ');
    const ok = await confirmDialog({ title, message: names || 'This starts an empty workout.', confirm: 'Start', cancel: 'Cancel' });
    if (!ok || state.active) return;
    if (editor) editor.layer.close();
    startWorkout(template);
}

/* ---------- Weekly plan ---------- */
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const planDay = (t) => (new Date(t).getDay() + 6) % 7; // Monday = 0

/** What a plan entry ('r:<routine id>' or 's:<starter number>') stands for; null = rest day. */
function planRoutine(ref) {
    if (!ref) return null;
    if (ref.startsWith('r:')) {
        const r = state.routines.find((x) => x.id === ref.slice(2));
        return r ? { name: r.name, ids: r.ex.filter((id) => exById(id)) } : null;
    }
    const r = STARTER_ROUTINES[+ref.slice(2)];
    return r ? { name: r.name, ids: starterIds(r) } : null;
}

/* Today's part of the plan, on the start screen */
function planCard() {
    if (!state.plan.some(planRoutine)) return '<button class="btn btn-block" data-action="edit-plan">📅 Set up a weekly plan</button>';
    const now = Date.now();
    const today = planDay(now);
    const routine = planRoutine(state.plan[today]);
    const away = breakOn(ymd(now));
    const trained = state.workouts.some((w) => ymd(w.start) === ymd(now) && w.entries.some((e) => workSets(e).length));

    let title, detail, button = '';
    if (away) {
        title = 'Time off';
        detail = 'Nothing planned until you are back.';
    } else if (routine) {
        title = routine.name;
        detail = trained ? '✓ You’ve trained today. Nice work.' : routine.ids.map(exName).join(' · ');
        if (!trained) button = `<button class="btn btn-primary btn-block" data-action="start-plan">Start ${esc(routine.name)}</button>`;
    } else {
        title = 'Rest day';
        const ahead = [1, 2, 3, 4, 5, 6, 7].find((n) => planRoutine(state.plan[(today + n) % 7]));
        detail = `Next: ${planRoutine(state.plan[(today + ahead) % 7]).name}, ${ahead === 1 ? 'tomorrow' : 'on ' + WEEKDAYS[(today + ahead) % 7]}.`;
    }
    return `<div class="card plan">
        <div class="level-top"><span class="muted small">Today · ${WEEKDAYS[today]}</span><button class="link plan-edit" data-action="edit-plan">Edit plan</button></div>
        <strong class="plan-title">${esc(title)}</strong>
        <p class="muted small">${esc(detail)}</p>
        ${button}
    </div>`;
}

function openPlan() {
    const L = openLayer({ title: 'Weekly plan', tall: true });
    const group = (label, items, ref) => (items.length
        ? `<optgroup label="${label}">${items.map(([value, name]) => `<option value="${value}" ${value === ref ? 'selected' : ''}>${esc(name)}</option>`).join('')}</optgroup>`
        : '');
    L.body.classList.add('stack');
    L.body.innerHTML = '<p class="muted small">Pick a routine for each day you want to train. The start screen then shows what’s on today.</p>' +
        WEEKDAYS.map((day, i) => `<label class="plan-row"><span>${day}</span><select class="select" data-day="${i}">
            <option value="">Rest</option>
            ${group('My routines', state.routines.map((r) => ['r:' + r.id, r.name]), state.plan[i])}
            ${group('Starter routines', STARTER_ROUTINES.map((r, n) => ['s:' + n, r.name]), state.plan[i])}
        </select></label>`).join('');
    L.body.addEventListener('change', (e) => {
        const day = e.target.dataset.day;
        if (day === undefined) return;
        state.plan[+day] = e.target.value || null;
        save();
        renderView();
    });
}

/* ---------- Records ---------- */
/** The best ever for every exercise that has been logged, warm-ups left out. */
function allRecords() {
    const out = new Map();
    const workouts = [...state.workouts].sort((a, b) => a.start - b.start); // finished ones, like the charts
    for (const w of workouts) {
        for (const e of w.entries) {
            const sets = workSets(e);
            const ex = exById(e.ex);
            if (!sets.length || !ex) continue;
            const assisted = isAssisted(ex);
            let rec = out.get(e.ex);
            if (!rec) out.set(e.ex, (rec = { ex, assisted, first: w.start, weight: null, reps: 0, repsAt: w.start, e1rm: 0, at: w.start }));
            for (const s of sets) {
                const kg = s.w || 0;
                const better = rec.weight === null || (assisted ? kg < rec.weight : kg > rec.weight);
                if (better || (kg === rec.weight && s.r > rec.weightReps)) {
                    rec.weight = kg;
                    rec.weightReps = s.r;
                    rec.at = w.start;
                }
                if (s.r > rec.reps) { rec.reps = s.r; rec.repsAt = w.start; }
                if (!assisted) rec.e1rm = Math.max(rec.e1rm, e1rmOf(s));
            }
        }
    }
    return [...out.values()];
}

function viewRecords() {
    const records = allRecords();
    if (!records.length) return '<div class="card center muted pad">No records yet.<br>Finish a workout and your bests show up here.</div>';
    const heaviest = records.filter((r) => !r.assisted && r.weight > 0).sort((a, b) => b.weight - a.weight)[0];
    const regions = [...Object.keys(REGIONS)].map((region) => [region, records.filter((r) => regionOf(r.ex.group) === region).sort((a, b) => a.ex.name.localeCompare(b.ex.name))]);

    const row = (r) => {
        const bodyweight = !r.assisted && !r.weight;
        const best = bodyweight ? `${r.reps} reps` : `${fmtW(r.weight)} ${unit()} × ${r.weightReps}`;
        const when = bodyweight ? r.repsAt : r.at;
        const extra = r.assisted ? 'Least assistance' : bodyweight ? 'Most reps in a set' : `Est. 1RM ${round2(Math.round(toDisp(r.e1rm) * 10) / 10)} ${unit()}`;
        const fresh = when > r.first && Date.now() - when < 14 * 864e5;
        return `<button class="rec" data-action="open-record" data-id="${r.ex.id}">
            <span class="rec-main"><span class="rec-name">${esc(r.ex.name)}${fresh ? '<span class="badge">New</span>' : ''}</span><span class="muted small">${extra} · ${esc(fmtDay(when))}</span></span>
            <span class="rec-val">${best}</span>
        </button>`;
    };

    return `
        <div class="tiles two">
            <div class="tile"><b>${records.length}</b><span>Exercises with a record</span></div>
            <div class="tile"><b>${heaviest ? fmtW(heaviest.weight) + ' ' + unit() : '—'}</b><span>${heaviest ? 'Heaviest: ' + esc(heaviest.ex.name) : 'No weights yet'}</span></div>
        </div>
        ${regions.filter(([, list]) => list.length).map(([region, list]) => `<div class="card"><h3>${region}</h3>${list.map(row).join('')}</div>`).join('')}`;
}

/* ---------- Actions added by these features ---------- */
const featureActions = {
    'add-timeoff'() { openTimeOff(); },
    'new-routine'() { openRoutineForm({}); },
    'edit-timeoff'(el) {
        const b = state.breaks.find((x) => x.id === el.dataset.id);
        if (b) openTimeOff(b);
    },
    'start-routine'(el) {
        const r = state.routines.find((x) => x.id === el.dataset.id);
        if (r) askToStart({ name: r.name, entries: r.ex.map((ex) => ({ ex })) }, `Start ${r.name}?`);
    },
    'start-starter'(el) {
        const r = STARTER_ROUTINES[+el.dataset.id];
        askToStart({ name: r.name, entries: starterIds(r).map((ex) => ({ ex })) }, `Start ${r.name}?`);
    },
    'edit-routine'(el) {
        const r = state.routines.find((x) => x.id === el.dataset.id);
        if (r) openRoutineForm(r);
    },
    'save-routine'(el) { const c = ctx(el); if (c.w) saveAsRoutine(c.w); },
    'exercise-menu'(el) { const c = ctx(el); if (c.entry) openExerciseMenu(c.w, c.entry); },
    'toggle-warm'(el) {
        const c = ctx(el);
        if (!c.entry || c.si < 0) return;
        const s = c.entry.sets[c.si];
        s.warm = !s.warm;
        if (s.warm) delete s.pr;
        save();
        renderAll();
        toast(s.warm ? 'Warm-up set: not counted in stats' : 'Working set');
    },
    'apply-suggestion'(el) {
        const c = ctx(el);
        if (!c.entry) return;
        const sug = suggestion(lastSession(c.entry.ex, c.w), isAssisted(exById(c.entry.ex)));
        if (!sug) return;
        c.entry.sets.forEach((s) => { if (!s.done && !s.warm && s.w != null && Math.abs(s.w - sug.from) < 1e-6) s.w = sug.to; });
        save();
        renderAll();
    },
    plates() { openPlates(); },
    'prog-view'(el) { ui.progress.view = el.dataset.value; renderView(); },
    'log-body'() {
        const v = parseFloat($('#bw-input').value.replace(',', '.'));
        if (!(v > 0)) { toast('Type your weight first'); return; }
        const today = ymd(Date.now());
        state.bodyweight = state.bodyweight.filter((p) => ymd(p.t) !== today);
        state.bodyweight.push({ t: Date.now(), kg: fromDisp(v) });
        save();
        renderView();
        toast('Body weight logged');
        checkAdvancements();
    },
    'undo-body'() {
        const sorted = [...state.bodyweight].sort((a, b) => a.t - b.t);
        const last = sorted.pop();
        state.bodyweight = sorted;
        save();
        renderView();
        checkAdvancements();
        toast('Entry removed', 'Undo', () => { state.bodyweight.push(last); save(); renderView(); checkAdvancements({ quiet: true }); });
    },
    'set-accent'(el) { state.settings.accent = el.dataset.value; save(); applyTheme(); renderAll(); },
    'set-goal'(el) { state.settings.weeklyGoal = +el.dataset.value; save(); renderAll(); checkAdvancements(); },
    'adv-cat'(el) { ui.awardCat = el.dataset.value; renderView(); },
    'adv-family'(el) { openFamily(el.dataset.key); },
    'edit-plan'() { openPlan(); },
    'start-plan'() {
        const r = planRoutine(state.plan[planDay(Date.now())]);
        if (r) askToStart({ name: r.name, entries: r.ids.map((ex) => ({ ex })) }, `Start ${r.name}?`);
    },
    'open-record'(el) {
        ui.progress.ex = el.dataset.id;
        ui.progress.view = 'lifts';
        renderView();
        $('#view').scrollTop = 0;
    },
    'set-reps'(el) { state.settings.repTarget = +el.dataset.value; save(); renderAll(); },
    'history-more'() { ui.historyCount += 30; renderView(); },
    async 'install-app'() {
        if (!installPrompt) return;
        installPrompt.prompt();
        await installPrompt.userChoice;
        installPrompt = null;
        renderAll();
    },
};

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
});
