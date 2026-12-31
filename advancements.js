'use strict';
/* =====================================================================
   Advancements & levels.
   Everything here is derived from the logged workouts, so fixing a typo
   in history also fixes what it unlocked. Weights are in kg.
   ===================================================================== */

const workSets = (entry) => entry.sets.filter((s) => s.done && s.r > 0 && !s.warm);
const e1rmOf = (s) => (s.r === 1 ? s.w || 0 : (s.w || 0) * (1 + s.r / 30));
const weekStartOf = (t) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
};
// The Monday one week earlier (calendar maths, so DST changes don't matter)
const prevWeek = (t) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7).getTime();
};

// On assisted machines the weight helps you, so less is better and it isn't weight you lifted
const isAssisted = (ex) => !!ex && /^assisted\b/i.test(ex.name);

/** Is `set` a record compared with earlier sets of an assisted exercise? */
function beatsAssisted(set, previous) {
    const least = Math.min(...previous.map((s) => s.w || 0));
    const w = set.w || 0;
    if (w < least - 1e-6) return true;
    return Math.abs(w - least) <= 1e-6 && set.r > Math.max(...previous.filter((s) => Math.abs((s.w || 0) - least) <= 1e-6).map((s) => s.r));
}

/** Weeks with at least three days of time off: they pause a streak instead of breaking it. */
function pausedWeeks(breaks) {
    const days = new Set();
    for (const b of breaks) {
        const [y, m, d] = b.from.split('-').map(Number);
        const [y2, m2, d2] = b.to.split('-').map(Number);
        const end = new Date(y2, m2 - 1, d2).getTime();
        for (let i = 0; i < 732; i++) {
            const t = new Date(y, m - 1, d + i).getTime();
            if (t > end) break;
            days.add(t);
        }
    }
    const perWeek = new Map();
    for (const t of days) perWeek.set(weekStartOf(t), (perWeek.get(weekStartOf(t)) || 0) + 1);
    return new Set([...perWeek].filter(([, n]) => n >= 3).map(([week]) => week));
}

/** Consecutive weeks with at least one workout: current run and best ever. */
function weekStreaks(starts, paused = new Set(), now = Date.now()) {
    const weeks = new Set(starts.map(weekStartOf));
    // walk back over trained and paused weeks, counting only the trained ones
    const run = (from) => {
        let n = 0;
        for (let k = from; weeks.has(k) || paused.has(k); k = prevWeek(k)) if (weeks.has(k)) n++;
        return n;
    };
    let best = 0;
    for (const w of weeks) best = Math.max(best, run(w));
    let cursor = weekStartOf(now);
    if (!weeks.has(cursor)) cursor = prevWeek(cursor); // this week isn't over yet
    return { current: run(cursor), best };
}

const LIFT_NAMES = { bench: 'bench press', squat: 'squat', deadlift: 'deadlift', ohp: 'overhead press' };

function computeStats(state) {
    const exMap = new Map(state.exercises.map((e) => [e.id, e]));
    const trained = state.workouts
        .filter((w) => w.entries.some((e) => workSets(e).length))
        .sort((a, b) => a.start - b.start);
    // Lifts in the running workout count straight away; workout counts only once finished
    const all = state.active ? [...trained, state.active] : trained;

    const st = {
        workouts: trained.length, sets: 0, reps: 0, volume: 0, exercises: 0,
        bench: 0, squat: 0, deadlift: 0, ohp: 0, big3: 0,
        prs: 0, bestSession: 0, early: 0, late: 0, weekend: 0, goalWeeks: 0,
        groupsInWeek: 0, routines: state.routines.length, bodyLogs: state.bodyweight.length,
        streak: 0, comeback: 0,
    };

    const best = new Map(); // exercise id -> { w, e1, r }
    const distinct = new Set();
    const perWeek = new Map(); // week -> { days:Set, groups:Set }
    let prevStart = null;

    for (const w of all) {
        let session = 0;
        const wk = weekStartOf(w.start);
        if (!perWeek.has(wk)) perWeek.set(wk, { days: new Set(), groups: new Set() });
        for (const e of w.entries) {
            const sets = workSets(e);
            if (!sets.length) continue;
            const ex = exMap.get(e.ex);
            distinct.add(e.ex);
            if (ex) perWeek.get(wk).groups.add(regionOf(ex.group));
            const assisted = isAssisted(ex);
            let top = 0, e1 = 0, reps = 0;
            for (const s of sets) {
                st.sets++;
                st.reps += s.r;
                if (!assisted) session += (s.w || 0) * s.r;
                top = Math.max(top, s.w || 0);
                e1 = Math.max(e1, e1rmOf(s));
                reps = Math.max(reps, s.r);
            }
            const name = ex ? ex.name.toLowerCase() : '';
            for (const key of Object.keys(LIFT_NAMES)) {
                if (name === LIFT_NAMES[key]) st[key] = Math.max(st[key], top);
            }
            const b = best.get(e.ex);
            if (b && (assisted
                ? sets.some((s) => beatsAssisted(s, b.sets))
                : top > b.w + 1e-6 || e1 > b.e1 + 1e-6 || (!top && !b.w && reps > b.r))) st.prs++;
            best.set(e.ex, { w: Math.max(top, b ? b.w : 0), e1: Math.max(e1, b ? b.e1 : 0), r: Math.max(reps, b ? b.r : 0), sets: assisted ? [...(b ? b.sets : []), ...sets] : null });
        }
        st.volume += session;
        st.bestSession = Math.max(st.bestSession, session);

        if (w === state.active) continue;
        perWeek.get(wk).days.add(new Date(w.start).toDateString());
        const d = new Date(w.start);
        // Back-dated entries have end === start; their clock time isn't real
        if (!w.backdated && w.end !== w.start) {
            if (d.getHours() < 7) st.early++;
            if (d.getHours() >= 21) st.late++;
        }
        if (d.getDay() === 0 || d.getDay() === 6) st.weekend++;
        if (prevStart && w.start - prevStart >= 14 * 864e5) st.comeback = 1;
        prevStart = w.start;
    }

    for (const wk of perWeek.values()) {
        if (wk.days.size >= state.settings.weeklyGoal) st.goalWeeks++;
        st.groupsInWeek = Math.max(st.groupsInWeek, wk.groups.size);
    }
    st.exercises = distinct.size;
    st.big3 = st.bench + st.squat + st.deadlift;
    st.streak = weekStreaks(trained.map((w) => w.start), state.settings.pauseStreak ? pausedWeeks(state.breaks) : undefined).best;
    return st;
}

const TIERS = { bronze: 50, silver: 150, gold: 400 };

function adv(id, group, icon, name, desc, stat, target, tier, kg) {
    return { id, group, icon, name, desc, stat, target, tier, kg: !!kg };
}

const ADVANCEMENTS = [
    adv('first', 'Consistency', '👟', 'First Steps', 'Finish your first workout', 'workouts', 1, 'bronze'),
    adv('w10', 'Consistency', '🔟', 'Getting Serious', 'Finish 10 workouts', 'workouts', 10, 'bronze'),
    adv('w50', 'Consistency', '🏋️', 'Gym Regular', 'Finish 50 workouts', 'workouts', 50, 'silver'),
    adv('w100', 'Consistency', '💯', 'Centurion', 'Finish 100 workouts', 'workouts', 100, 'gold'),
    adv('w250', 'Consistency', '🏛️', 'Part of the Furniture', 'Finish 250 workouts', 'workouts', 250, 'gold'),
    adv('s4', 'Consistency', '🔥', 'On Fire', 'Train 4 weeks in a row', 'streak', 4, 'bronze'),
    adv('s12', 'Consistency', '☄️', 'Unstoppable', 'Train 12 weeks in a row', 'streak', 12, 'silver'),
    adv('s52', 'Consistency', '🌋', 'Year of Iron', 'Train 52 weeks in a row', 'streak', 52, 'gold'),
    adv('g1', 'Consistency', '🎯', 'Target Hit', 'Reach your weekly goal', 'goalWeeks', 1, 'bronze'),
    adv('g10', 'Consistency', '🏹', 'Sharpshooter', 'Reach your weekly goal 10 times', 'goalWeeks', 10, 'silver'),

    adv('b40', 'Strength', '🥉', 'Bench Warmer No More', 'Bench press 40', 'bench', 40, 'bronze', true),
    adv('b60', 'Strength', '🍽️', 'One Plate Bench', 'Bench press 60', 'bench', 60, 'bronze', true),
    adv('b100', 'Strength', '🦍', 'Two Plate Bench', 'Bench press 100', 'bench', 100, 'gold', true),
    adv('q60', 'Strength', '🦵', 'Leg Day Survivor', 'Squat 60', 'squat', 60, 'bronze', true),
    adv('q100', 'Strength', '🐂', 'Two Plate Squat', 'Squat 100', 'squat', 100, 'silver', true),
    adv('q140', 'Strength', '🦏', 'Three Plate Squat', 'Squat 140', 'squat', 140, 'gold', true),
    adv('d100', 'Strength', '⚓', 'Anchor Puller', 'Deadlift 100', 'deadlift', 100, 'bronze', true),
    adv('d140', 'Strength', '🚜', 'Tractor', 'Deadlift 140', 'deadlift', 140, 'silver', true),
    adv('d180', 'Strength', '🐘', 'Elephant Lifter', 'Deadlift 180', 'deadlift', 180, 'gold', true),
    adv('o60', 'Strength', '🗼', 'Pillar', 'Overhead press 60', 'ohp', 60, 'gold', true),
    adv('t300', 'Strength', '👑', '300 Club', 'Bench + squat + deadlift best of 300', 'big3', 300, 'gold', true),
    adv('pr1', 'Strength', '📈', 'New Heights', 'Set your first personal record', 'prs', 1, 'bronze'),
    adv('pr25', 'Strength', '🚀', 'Record Breaker', 'Set 25 personal records', 'prs', 25, 'silver'),
    adv('pr100', 'Strength', '🛸', 'Limitless', 'Set 100 personal records', 'prs', 100, 'gold'),

    adv('v1', 'Volume', '🚗', 'Lift a Car', 'Lift 1,500 in total', 'volume', 1500, 'bronze', true),
    adv('v10', 'Volume', '🚌', 'Lift a Bus', 'Lift 12,000 in total', 'volume', 12000, 'bronze', true),
    adv('v100', 'Volume', '🐋', 'Lift a Blue Whale', 'Lift 150,000 in total', 'volume', 150000, 'silver', true),
    adv('v1000', 'Volume', '🗽', 'Move a Mountain', 'Lift 1,000,000 in total', 'volume', 1000000, 'gold', true),
    adv('vs', 'Volume', '💥', 'Monster Session', 'Lift 10,000 in one workout', 'bestSession', 10000, 'silver', true),
    adv('set100', 'Volume', '🧱', 'Brick by Brick', 'Log 100 sets', 'sets', 100, 'bronze'),
    adv('set1000', 'Volume', '🏗️', 'Master Builder', 'Log 1,000 sets', 'sets', 1000, 'gold'),
    adv('rep10k', 'Volume', '♾️', 'Rep Machine', 'Do 10,000 reps', 'reps', 10000, 'gold'),

    adv('e10', 'Explorer', '🧭', 'Explorer', 'Try 10 different exercises', 'exercises', 10, 'bronze'),
    adv('e25', 'Explorer', '🗺️', 'Seen It All', 'Try 25 different exercises', 'exercises', 25, 'silver'),
    adv('all', 'Explorer', '🧩', 'Full Body', 'Train 6 body areas in one week', 'groupsInWeek', 6, 'silver'),
    adv('early', 'Explorer', '🌅', 'Early Bird', 'Start a workout before 07:00', 'early', 1, 'bronze'),
    adv('late', 'Explorer', '🌙', 'Night Owl', 'Start a workout after 21:00', 'late', 1, 'bronze'),
    adv('wkd', 'Explorer', '🛡️', 'Weekend Warrior', 'Train on 10 weekend days', 'weekend', 10, 'silver'),
    adv('back', 'Explorer', '🔁', 'The Comeback', 'Return after two weeks off', 'comeback', 1, 'bronze'),
    adv('rout', 'Explorer', '📋', 'Planner', 'Save your own routine', 'routines', 1, 'bronze'),
    adv('body', 'Explorer', '⚖️', 'Know Thyself', 'Log your body weight 5 times', 'bodyLogs', 5, 'bronze'),
];

const RANKS = ['Rookie', 'Beginner', 'Regular', 'Lifter', 'Athlete', 'Powerhouse', 'Beast', 'Titan', 'Legend'];

function evaluateAdvancements(state) {
    const stats = computeStats(state);
    const list = ADVANCEMENTS.map((a) => ({ ...a, value: Math.min(stats[a.stat], a.target), unlocked: stats[a.stat] >= a.target - 1e-6 }));
    const xp = stats.workouts * 100 + stats.sets * 5 + list.reduce((n, a) => n + (a.unlocked ? TIERS[a.tier] : 0), 0);
    const level = Math.floor(Math.sqrt(xp / 100)) + 1;
    const floor = 100 * (level - 1) ** 2;
    const next = 100 * level ** 2;
    return {
        stats, list, xp, level,
        rank: RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 4))],
        levelPct: ((xp - floor) / (next - floor)) * 100,
        toNext: next - xp,
        earned: list.filter((a) => a.unlocked).length,
    };
}
