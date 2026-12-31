'use strict';
/* =====================================================================
   Advancements & levels.
   Everything here is derived from the logged workouts, so fixing a typo
   in history also fixes what it unlocked. Weights are in kg.
   ===================================================================== */

// Bump when advancements are added: what people have already earned is then recorded without fanfare
const ADVANCEMENTS_VERSION = 2;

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

/* ---------- Statistics ---------- */

// Which exercises count towards each lift (exact names, lower case)
const LIFTS = {
    bench: ['bench press', 'paused bench press'],
    squat: ['squat', 'high-bar squat', 'paused squat'],
    deadlift: ['deadlift', 'sumo deadlift', 'paused deadlift'],
    ohp: ['overhead press'],
    row: ['barbell row', 'pendlay row'],
    hipThrust: ['hip thrust', 'barbell glute bridge', 'smith machine hip thrust', 'hip thrust machine'],
    legPress: ['leg press', '45-degree leg press'],
    curl: ['barbell curl', 'ez-bar curl'],
    incline: ['incline bench press'],
};
// Bodyweight movements, counted by the most reps in one set
const REP_LIFTS = {
    pullUps: /^(weighted |neutral-grip )?(pull|chin)-up$/,
    pushUps: /^(weighted |deficit )?push-up$/,
    dips: /^(weighted )?dips$/,
};
const REGION_STATS = { Chest: 'chestSets', Back: 'backSets', Shoulders: 'shoulderSets', Arms: 'armSets', Legs: 'legSets', Core: 'coreSets' };

/** Body weight (kg) as last logged before `t`; the first entry if none is older. 0 = never logged. */
function bodyWeightAt(sorted, t) {
    let kg = sorted.length ? sorted[0].kg : 0;
    for (const p of sorted) {
        if (p.t > t) break;
        kg = p.kg;
    }
    return kg;
}

function computeStats(state) {
    const exMap = new Map(state.exercises.map((e) => [e.id, e]));
    const trained = state.workouts
        .filter((w) => w.entries.some((e) => workSets(e).length))
        .sort((a, b) => a.start - b.start);
    // Lifts in the running workout count straight away; workout counts only once finished
    const all = state.active ? [...trained, state.active] : trained;
    const weights = [...state.bodyweight].sort((a, b) => a.t - b.t);

    const st = {
        workouts: trained.length, streak: 0, goalWeeks: 0, goalStreak: 0, monthBest: 0, months: 0, hours: 0, weekend: 0,
        big3: 0, benchBw: 0, squatBw: 0, deadliftBw: 0, prs: 0,
        volume: 0, bestSession: 0, sets: 0, reps: 0, sessionSets: 0, setReps: 0,
        exercises: 0, muscles: 0, groupsInWeek: 0, routines: state.routines.length, bodyLogs: state.bodyweight.length, notes: 0, warmups: 0,
        early: 0, late: 0, lunch: 0, comeback: 0, sameRoutine: 0, weekdays: 0,
        breaksLogged: state.breaks.length, backups: state.lastExport ? 1 : 0,
        doubleDay: 0, marathon: 0, speedrun: 0, midnight: 0,
        newYear: 0, valentine: 0, leapDay: 0, friday13: 0, halloween: 0, christmas: 0, newYearsEve: 0,
    };
    for (const key of Object.keys(LIFTS)) st[key] = 0;
    for (const key of Object.keys(REP_LIFTS)) st[key] = 0;
    for (const key of Object.values(REGION_STATS)) st[key] = 0;

    const best = new Map(); // exercise id -> { w, e1, r }
    const distinct = new Set();
    const muscles = new Set();
    const weekdays = new Set();
    const days = new Set();
    const routineCount = new Map();
    const perWeek = new Map(); // week -> { days:Set, groups:Set }
    const perMonth = new Map(); // month -> Set of days
    let prevStart = null;
    let minutes = 0;

    for (const w of all) {
        let session = 0;
        let sessionSets = 0;
        const wk = weekStartOf(w.start);
        if (!perWeek.has(wk)) perWeek.set(wk, { days: new Set(), groups: new Set() });
        const bodyKg = bodyWeightAt(weights, w.start);
        for (const e of w.entries) {
            st.warmups += e.sets.filter((s) => s.done && s.warm).length;
            const sets = workSets(e);
            if (!sets.length) continue;
            const ex = exMap.get(e.ex);
            distinct.add(e.ex);
            if (ex) {
                const region = regionOf(ex.group);
                perWeek.get(wk).groups.add(region);
                muscles.add(ex.group);
                if (REGION_STATS[region]) st[REGION_STATS[region]] += sets.length;
            }
            const assisted = isAssisted(ex);
            let top = 0, e1 = 0, reps = 0;
            for (const s of sets) {
                st.sets++;
                sessionSets++;
                st.reps += s.r;
                if (!assisted) session += (s.w || 0) * s.r;
                top = Math.max(top, s.w || 0);
                e1 = Math.max(e1, e1rmOf(s));
                reps = Math.max(reps, s.r);
            }
            st.setReps = Math.max(st.setReps, reps);
            const name = ex ? ex.name.toLowerCase() : '';
            for (const [key, names] of Object.entries(LIFTS)) {
                if (names.includes(name)) st[key] = Math.max(st[key], top);
            }
            for (const [key, pattern] of Object.entries(REP_LIFTS)) {
                if (pattern.test(name)) st[key] = Math.max(st[key], reps);
            }
            if (bodyKg) {
                for (const key of ['bench', 'squat', 'deadlift']) {
                    if (LIFTS[key].includes(name)) st[key + 'Bw'] = Math.max(st[key + 'Bw'], top / bodyKg);
                }
            }
            const b = best.get(e.ex);
            if (b && (assisted
                ? sets.some((s) => beatsAssisted(s, b.sets))
                : top > b.w + 1e-6 || e1 > b.e1 + 1e-6 || (!top && !b.w && reps > b.r))) st.prs++;
            best.set(e.ex, { w: Math.max(top, b ? b.w : 0), e1: Math.max(e1, b ? b.e1 : 0), r: Math.max(reps, b ? b.r : 0), sets: assisted ? [...(b ? b.sets : []), ...sets] : null });
        }
        st.volume += session;
        st.bestSession = Math.max(st.bestSession, session);
        st.sessionSets = Math.max(st.sessionSets, sessionSets);

        if (w === state.active) continue;

        // ----- things about finished workouts -----
        const d = new Date(w.start);
        const day = d.toDateString();
        if (days.has(day)) st.doubleDay = 1;
        days.add(day);
        perWeek.get(wk).days.add(day);
        const month = d.getFullYear() * 12 + d.getMonth();
        if (!perMonth.has(month)) perMonth.set(month, new Set());
        perMonth.get(month).add(day);
        weekdays.add(d.getDay());
        if (w.note && w.note.trim()) st.notes++;
        if (w.name) {
            const key = w.name.toLowerCase();
            routineCount.set(key, (routineCount.get(key) || 0) + 1);
        }

        // Back-dated entries have end === start; their clock time isn't real
        if (!w.backdated && w.end !== w.start) {
            const hour = d.getHours();
            if (hour < 7) st.early++;
            if (hour >= 21) st.late++;
            if (hour === 12) st.lunch++;
            if (hour < 4) st.midnight = 1;
            const length = (w.end - w.start) / 60000;
            if (length > 0 && length <= 300) {
                minutes += length;
                if (length >= 120) st.marathon = 1;
                if (length <= 20 && sessionSets >= 10) st.speedrun = 1;
            }
        }
        if (d.getDay() === 0 || d.getDay() === 6) st.weekend++;

        const md = (d.getMonth() + 1) * 100 + d.getDate();
        if (md === 101) st.newYear = 1;
        if (md === 214) st.valentine = 1;
        if (md === 229) st.leapDay = 1;
        if (md === 1031) st.halloween = 1;
        if (md >= 1224 && md <= 1226) st.christmas = 1;
        if (md === 1231) st.newYearsEve = 1;
        if (d.getDay() === 5 && d.getDate() === 13) st.friday13 = 1;

        if (prevStart && w.start - prevStart >= 14 * 864e5) st.comeback++;
        prevStart = w.start;
    }

    const paused = state.settings.pauseStreak ? pausedWeeks(state.breaks) : new Set();
    const hit = new Set();
    for (const [week, info] of perWeek) {
        if (info.days.size >= state.settings.weeklyGoal) { st.goalWeeks++; hit.add(week); }
        st.groupsInWeek = Math.max(st.groupsInWeek, info.groups.size);
    }
    for (const week of hit) {
        let run = 0;
        for (let k = week; hit.has(k) || paused.has(k); k = prevWeek(k)) if (hit.has(k)) run++;
        st.goalStreak = Math.max(st.goalStreak, run);
    }
    for (const set of perMonth.values()) st.monthBest = Math.max(st.monthBest, set.size);
    st.months = perMonth.size;
    st.hours = minutes / 60;
    st.weekdays = weekdays.size;
    st.exercises = distinct.size;
    st.muscles = muscles.size;
    st.sameRoutine = Math.max(0, ...routineCount.values());
    st.big3 = st.bench + st.squat + st.deadlift;
    st.streak = weekStreaks(trained.map((w) => w.start), paused).best;
    return st;
}

/* ---------- The advancements ---------- */

const TIERS = { bronze: 50, silver: 150, gold: 400, platinum: 800, diamond: 1500 }; // XP for each
const TIER_CODES = { b: 'bronze', s: 'silver', g: 'gold', p: 'platinum', d: 'diamond' };
const CATEGORIES = ['Consistency', 'Strength', 'Volume', 'Explorer', 'Special'];
const FAMILIES = [];
const ADVANCEMENTS = [];

/**
 * A ladder of advancements about one thing.
 * `text`: description, # = the target. `levels`: [target, name, tier, id?, own description?]
 */
function family(key, group, icon, title, stat, text, levels, opts = {}) {
    const items = levels.map(([target, name, tier, id, desc]) => ({
        id: id || `${key}-${target}`, family: key, group, icon, name, stat, target, tier: TIER_CODES[tier] || tier,
        desc: desc || text.replace('#', target.toLocaleString('en-US')),
        kg: !!opts.kg, ratio: !!opts.ratio, secret: !!opts.secret,
    }));
    FAMILIES.push({ key, group, icon, title, items });
    ADVANCEMENTS.push(...items);
}
/** A one-off advancement. Secret ones stay hidden until earned. */
function single(id, icon, name, desc, stat, target, tier, secret) {
    family(id, 'Special', icon, name, stat, desc, [[target, name, tier, id]], { secret });
}

/* Consistency */
family('workouts', 'Consistency', '🏋️', 'Workouts', 'workouts', 'Finish # workouts', [
    [1, 'First Steps', 'b', 'first', 'Finish your first workout'], [5, 'Warming Up', 'b'], [10, 'Getting Serious', 'b', 'w10'],
    [25, 'Habit Formed', 's'], [50, 'Gym Regular', 's', 'w50'], [100, 'Centurion', 'g', 'w100'], [150, 'Iron Devotee', 'g'],
    [250, 'Part of the Furniture', 'p', 'w250'], [365, 'A Year of Sessions', 'p'], [500, 'Half a Thousand', 'd'], [1000, 'The Thousand', 'd'],
]);
family('streak', 'Consistency', '🔥', 'Week streak', 'streak', 'Train # weeks in a row', [
    [2, 'Back Again', 'b'], [4, 'On Fire', 'b', 's4'], [8, 'Two Months Strong', 's'], [12, 'Unstoppable', 's', 's12'],
    [26, 'Half-Year Hero', 'g'], [52, 'Year of Iron', 'p', 's52'], [104, 'Unbreakable', 'd'],
]);
family('goal', 'Consistency', '🎯', 'Weekly goals', 'goalWeeks', 'Reach your weekly goal # times', [
    [1, 'Target Hit', 'b', 'g1', 'Reach your weekly goal'], [5, 'Right on Track', 'b'], [10, 'Sharpshooter', 's', 'g10'],
    [25, 'Dead Centre', 'g'], [52, 'Goal Machine', 'p'], [104, 'Never Miss', 'd'],
]);
family('goalrun', 'Consistency', '🎩', 'Goals in a row', 'goalStreak', 'Reach your weekly goal # weeks in a row', [
    [3, 'Hat-Trick', 'b'], [6, 'Locked In', 's'], [12, 'Perfect Quarter', 'g'], [26, 'Perfect Half', 'p'], [52, 'Flawless Year', 'd'],
]);
family('month', 'Consistency', '📅', 'Best month', 'monthBest', '# gym days in one month', [
    [8, 'Busy Month', 'b'], [12, 'Big Month', 's'], [16, 'Monster Month', 'g'], [20, 'You Live Here', 'p'],
]);
family('months', 'Consistency', '🗓️', 'Months trained', 'months', 'Train in # different months', [
    [3, 'Settling In', 'b'], [6, 'Half a Year In', 's'], [12, 'Four Seasons', 'g'], [24, 'Veteran', 'p'], [60, 'Old Guard', 'd'],
]);
family('hours', 'Consistency', '⏱️', 'Time in the gym', 'hours', 'Train for # hours in total', [
    [10, 'Ten Hours In', 'b'], [50, 'Fifty Hours', 's'], [100, 'Hundred Hours', 'g'], [250, 'Time Well Spent', 'p'], [500, 'Second Home', 'd'],
]);
family('weekend', 'Consistency', '🛡️', 'Weekends', 'weekend', 'Train on # weekend days', [
    [1, 'Saturday Plans', 'b', '', 'Train on a weekend'], [10, 'Weekend Warrior', 's', 'wkd'], [25, 'No Lie-ins', 'g'], [52, 'Weekends Are for Lifting', 'p'],
]);

/* Strength */
const KG = { kg: true };
family('bench', 'Strength', '🛏️', 'Bench press', 'bench', 'Bench press #', [
    [20, 'Just the Bar', 'b'], [40, 'Bench Warmer No More', 'b', 'b40'], [60, 'One Plate Bench', 's', 'b60'], [80, 'Chest of Steel', 's'],
    [100, 'Two Plate Bench', 'g', 'b100'], [120, 'Press Baron', 'g'], [140, 'Three Plate Bench', 'p'], [180, 'Four Plate Bench', 'd'],
], KG);
family('squat', 'Strength', '🦵', 'Squat', 'squat', 'Squat #', [
    [40, 'First Squats', 'b'], [60, 'Leg Day Survivor', 'b', 'q60'], [80, 'Deep Diver', 's'], [100, 'Two Plate Squat', 's', 'q100'],
    [140, 'Three Plate Squat', 'g', 'q140'], [180, 'Four Plate Squat', 'p'], [220, 'Five Plate Squat', 'd'],
], KG);
family('deadlift', 'Strength', '⚓', 'Deadlift', 'deadlift', 'Deadlift #', [
    [60, 'Off the Floor', 'b'], [100, 'Anchor Puller', 'b', 'd100'], [140, 'Tractor', 's', 'd140'], [180, 'Elephant Lifter', 'g', 'd180'],
    [220, 'Five Plate Pull', 'p'], [260, 'Earth Mover', 'd'],
], KG);
family('ohp', 'Strength', '🗼', 'Overhead press', 'ohp', 'Overhead press #', [
    [20, 'Reach for the Sky', 'b'], [40, 'Strong Shoulders', 's'], [60, 'Pillar', 'g', 'o60'], [80, 'Atlas', 'p'], [100, 'Plates Overhead', 'd'],
], KG);
family('total', 'Strength', '👑', 'Big three total', 'big3', 'Bench + squat + deadlift best of #', [
    [150, '150 Club', 'b'], [200, '200 Club', 's'], [300, '300 Club', 'g', 't300'], [400, '400 Club', 'g'], [500, '500 Club', 'p'], [600, '600 Club', 'd'],
], KG);
family('row', 'Strength', '🚣', 'Barbell row', 'row', 'Barbell row #', [
    [40, 'Rower', 'b'], [60, 'Oarsman', 's'], [80, 'Thick Back', 'g'], [100, 'Galley Captain', 'p'], [140, 'Viking Longship', 'd'],
], KG);
family('thrust', 'Strength', '🍑', 'Hip thrust', 'hipThrust', 'Hip thrust #', [
    [60, 'Bridge Builder', 'b'], [100, 'Hundred Kilo Hips', 's'], [140, 'Powerhouse Hips', 'g'], [180, 'Glute Force', 'p'], [220, 'Hip Hercules', 'd'],
], KG);
family('legpress', 'Strength', '🦿', 'Leg press', 'legPress', 'Leg press #', [
    [100, 'Pushing Off', 'b'], [200, 'Wall Mover', 's'], [300, 'Car Pusher', 'g'], [400, 'Load the Whole Rack', 'p'],
], KG);
family('curl', 'Strength', '💪', 'Barbell curl', 'curl', 'Barbell curl #', [
    [20, 'Curl Curious', 'b'], [30, 'Sleeve Filler', 's'], [40, 'Gun Show', 'g'], [50, 'Cannons', 'p'], [60, 'Artillery', 'd'],
], KG);
family('incline', 'Strength', '📐', 'Incline bench', 'incline', 'Incline bench press #', [
    [40, 'On the Up', 'b'], [60, 'Upper Cut', 's'], [80, 'Steep Climb', 'g'], [100, 'Summit Press', 'p'],
], KG);
const BW = { ratio: true };
family('benchbw', 'Strength', '🪞', 'Bench vs body weight', 'benchBw', 'Bench # × your body weight', [
    [1, 'Press Yourself', 'g', '', 'Bench press your body weight'], [1.25, 'Pound for Pound', 'p'], [1.5, 'Pocket Rocket', 'd'],
], BW);
family('squatbw', 'Strength', '🐜', 'Squat vs body weight', 'squatBw', 'Squat # × your body weight', [
    [1, 'Carry a Friend', 's', '', 'Squat your body weight'], [1.5, 'Ant Strength', 'g'], [2, 'Double Trouble', 'p'], [2.5, 'Superhuman Legs', 'd'],
], BW);
family('deadbw', 'Strength', '🪨', 'Deadlift vs body weight', 'deadliftBw', 'Deadlift # × your body weight', [
    [1.5, 'Stronger Than You Look', 's'], [2, 'Twice the Person', 'g'], [2.5, 'Stone Lifter', 'p'], [3, 'Triple Threat', 'd'],
], BW);
family('pullups', 'Strength', '🐒', 'Pull-ups', 'pullUps', '# pull-ups or chin-ups in one set', [
    [1, 'Off the Ground', 'b', '', 'Do your first pull-up or chin-up'], [5, 'Bar Friend', 's'], [10, 'Monkey Business', 'g'], [15, 'Sky Climber', 'p'], [20, 'Gravity Who?', 'd'],
]);
family('pushups', 'Strength', '🫸', 'Push-ups', 'pushUps', '# push-ups in one set', [
    [10, 'Drop and Give Me Ten', 'b'], [25, 'Floor Boss', 's'], [50, 'Half Century', 'g'], [100, 'Hundred Without Stopping', 'd'],
]);
family('dips', 'Strength', '🤸', 'Dips', 'dips', '# dips in one set', [
    [5, 'First Dip', 'b'], [15, 'Deep End', 's'], [30, 'Dip Master', 'p'],
]);
family('prs', 'Strength', '📈', 'Personal records', 'prs', 'Set # personal records', [
    [1, 'New Heights', 'b', 'pr1', 'Set your first personal record'], [10, 'On the Rise', 'b'], [25, 'Record Breaker', 's', 'pr25'],
    [50, 'Better Every Week', 'g'], [100, 'Limitless', 'g', 'pr100'], [250, 'Record Collector', 'p'], [500, 'Beyond Belief', 'd'],
]);

/* Volume */
family('volume', 'Volume', '🚛', 'Total weight lifted', 'volume', 'Lift # in total', [
    [1500, 'Lift a Car', 'b', 'v1'], [12000, 'Lift a Bus', 'b', 'v10'], [40000, 'Lift a Humpback', 's'], [150000, 'Lift a Blue Whale', 's', 'v100'],
    [400000, 'Lift a Jumbo Jet', 'g'], [1000000, 'Move a Mountain', 'g', 'v1000'], [2000000, 'Lift a Space Shuttle', 'p'], [10000000, 'Lift the Eiffel Tower', 'd'],
], KG);
family('session', 'Volume', '💥', 'Biggest workout', 'bestSession', 'Lift # in one workout', [
    [2000, 'Solid Session', 'b'], [5000, 'Heavy Day', 's'], [10000, 'Monster Session', 'g', 'vs'], [20000, 'Titan Session', 'p'], [30000, 'Demolition Day', 'd'],
], KG);
family('sets', 'Volume', '🧱', 'Sets', 'sets', 'Log # sets', [
    [10, 'First Bricks', 'b'], [100, 'Brick by Brick', 'b', 'set100'], [500, 'Solid Wall', 's'], [1000, 'Master Builder', 'g', 'set1000'],
    [2500, 'Fortress', 'g'], [5000, 'Castle', 'p'], [10000, 'Great Wall', 'd'],
]);
family('reps', 'Volume', '♾️', 'Reps', 'reps', 'Do # reps', [
    [100, 'Counting Up', 'b'], [1000, 'A Thousand Reps', 'b'], [5000, 'Rep Grinder', 's'], [10000, 'Rep Machine', 'g', 'rep10k'],
    [25000, 'Rep Engine', 'g'], [50000, 'Rep Factory', 'p'], [100000, 'Perpetual Motion', 'd'],
]);
family('longsets', 'Volume', '🧮', 'Sets in one workout', 'sessionSets', '# sets in one workout', [
    [10, 'Full Session', 'b'], [20, 'Double Digits, Twice', 's'], [30, 'Overtime', 'g'], [40, 'Will Not Leave', 'p'],
]);
family('burn', 'Volume', '🥵', 'Longest set', 'setReps', '# reps in one set', [
    [15, 'Feel the Burn', 'b'], [25, 'Burnout', 's'], [50, 'Jelly Arms', 'g'], [100, 'The Hundred', 'p'],
]);

/* Explorer */
family('exercises', 'Explorer', '🧭', 'Different exercises', 'exercises', 'Try # different exercises', [
    [5, 'Curious', 'b'], [10, 'Explorer', 'b', 'e10'], [25, 'Seen It All', 's', 'e25'], [50, 'Machine Whisperer', 'g'], [100, 'Walking Encyclopedia', 'p'], [150, 'Tried Everything', 'd'],
]);
family('muscles', 'Explorer', '🫀', 'Muscles trained', 'muscles', 'Train # different muscles', [
    [5, 'Branching Out', 'b'], [10, 'Well Rounded', 's'], [15, 'No Muscle Left Behind', 'g'], [20, 'Anatomy Student', 'p'], [25, 'Anatomy Professor', 'd'],
]);
family('balance', 'Explorer', '🧩', 'Body areas in a week', 'groupsInWeek', 'Train # body areas in one week', [
    [3, 'Balanced', 'b'], [4, 'Four Corners', 'b'], [5, 'Nearly Everything', 's'], [6, 'Full Body', 'g', 'all'],
]);
const AREAS = [
    ['chest', 'chestSets', '🦍', 'Chest', ['Chest Opener', 'Proud Chest', 'Barrel Chest', 'Armour Plating']],
    ['back', 'backSets', '🐢', 'Back', ['Back to It', 'Strong Back', 'Wingspan', 'Wall of Back']],
    ['shoulders', 'shoulderSets', '🥥', 'Shoulders', ['Shrug It Off', 'Broad Shoulders', 'Boulder Shoulders', 'Doorframe Problem']],
    ['arms', 'armSets', '🦾', 'Arms', ['Arm Day', 'Tight Sleeves', 'Python Arms', 'Iron Arms']],
    ['legs', 'legSets', '🦘', 'Legs', ['Leg Day', 'Never Skips', 'Tree Trunks', 'Legend of Legs']],
    ['core', 'coreSets', '🍫', 'Core', ['Core Values', 'Solid Middle', 'Six Pack', 'Core of Steel']],
];
for (const [key, stat, icon, title, names] of AREAS) {
    family(key, 'Explorer', icon, `${title} sets`, stat, `Do # ${title.toLowerCase()} sets`,
        [25, 100, 500, 1000].map((n, i) => [n, names[i], 'bsgp'[i]]));
}
family('routines', 'Explorer', '📋', 'Your routines', 'routines', 'Save # of your own routines', [
    [1, 'Planner', 'b', 'rout', 'Save your own routine'], [3, 'Programme Writer', 's'], [6, 'Coach', 'g'],
]);
family('habit', 'Explorer', '🔂', 'Same routine', 'sameRoutine', 'Do the same named workout # times', [
    [5, 'Familiar Ground', 'b'], [15, 'Creature of Habit', 's'], [40, 'Perfected It', 'g'], [100, 'Ritual', 'p'],
]);
family('body', 'Explorer', '⚖️', 'Body weight log', 'bodyLogs', 'Log your body weight # times', [
    [1, 'Step on the Scale', 'b', '', 'Log your body weight'], [5, 'Know Thyself', 'b', 'body'], [25, 'Keeping Tabs', 's'], [100, 'Data Lover', 'g'],
]);
family('notes', 'Explorer', '📝', 'Workout notes', 'notes', 'Write notes on # workouts', [
    [1, 'Dear Diary', 'b', '', 'Write a note on a workout'], [10, 'Note Taker', 's'], [50, 'Autobiography', 'g'],
]);
family('warmups', 'Explorer', '🌡️', 'Warm-up sets', 'warmups', 'Log # warm-up sets', [
    [10, 'Safety First', 'b'], [100, 'Properly Warmed', 's'], [500, 'Never Cold', 'g'],
]);

/* Special: one-offs */
family('early', 'Special', '🌅', 'Early workouts', 'early', 'Start # workouts before 07:00', [
    [1, 'Early Bird', 'b', 'early', 'Start a workout before 07:00'], [10, 'Dawn Patrol', 's'], [50, 'Up Before the Sun', 'g'],
]);
family('late', 'Special', '🌙', 'Late workouts', 'late', 'Start # workouts after 21:00', [
    [1, 'Night Owl', 'b', 'late', 'Start a workout after 21:00'], [10, 'Night Shift', 's'], [50, 'Creature of the Night', 'g'],
]);
family('comebacks', 'Special', '🔁', 'Comebacks', 'comeback', 'Return # times after two weeks off', [
    [1, 'The Comeback', 'b', 'back', 'Return after two weeks off'], [3, 'Always Return', 's'],
]);
single('lunch', '🥪', 'Lunch Break Lifter', 'Start a workout between 12:00 and 13:00', 'lunch', 1, 'bronze');
single('allweek', '🌈', 'Any Day Will Do', 'Train on all seven days of the week (over time)', 'weekdays', 7, 'silver');
single('rest', '🛌', 'Rest Is Training Too', 'Log time off in History', 'breaksLogged', 1, 'bronze');
single('backup', '💾', 'Safe and Sound', 'Export a backup of your log', 'backups', 1, 'bronze');
single('double', '✌️', 'Double Day', 'Two workouts on the same day', 'doubleDay', 1, 'silver', true);
single('marathon', '🐢', 'Marathon Session', 'A workout lasting two hours or more', 'marathon', 1, 'silver', true);
single('speed', '⚡', 'Speedrun', 'Ten sets in 20 minutes or less', 'speedrun', 1, 'silver', true);
single('midnight', '🦇', 'Midnight Oil', 'Start a workout between midnight and 04:00', 'midnight', 1, 'silver', true);
single('newyear', '🎆', 'New Year, Same Me', 'Train on New Year’s Day', 'newYear', 1, 'gold', true);
single('valentine', '💘', 'Date With the Barbell', 'Train on Valentine’s Day', 'valentine', 1, 'silver', true);
single('leap', '🐸', 'Leap of Faith', 'Train on 29 February', 'leapDay', 1, 'platinum', true);
single('friday13', '🐈‍⬛', 'No Superstitions', 'Train on a Friday the 13th', 'friday13', 1, 'silver', true);
single('spooky', '🎃', 'Spooky Strong', 'Train on Halloween', 'halloween', 1, 'silver', true);
single('xmas', '🎄', 'Christmas Gains', 'Train on 24, 25 or 26 December', 'christmas', 1, 'gold', true);
single('nye', '🥂', 'One Last Set', 'Train on New Year’s Eve', 'newYearsEve', 1, 'gold', true);

const RANKS = ['Rookie', 'Beginner', 'Regular', 'Lifter', 'Athlete', 'Powerhouse', 'Beast', 'Titan', 'Champion', 'Legend', 'Mythic', 'Immortal'];

function evaluateAdvancements(state) {
    const stats = computeStats(state);
    const list = ADVANCEMENTS.map((a) => ({ ...a, value: Math.min(stats[a.stat], a.target), unlocked: stats[a.stat] >= a.target - 1e-6 }));
    const byId = new Map(list.map((a) => [a.id, a]));
    const families = FAMILIES.map((f) => ({ ...f, items: f.items.map((a) => byId.get(a.id)) }));
    const xp = stats.workouts * 100 + stats.sets * 5 + list.reduce((n, a) => n + (a.unlocked ? TIERS[a.tier] : 0), 0);
    const level = Math.floor(Math.sqrt(xp / 100)) + 1;
    const floor = 100 * (level - 1) ** 2;
    const next = 100 * level ** 2;
    return {
        stats, list, families, xp, level,
        rank: RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 4))],
        levelPct: ((xp - floor) / (next - floor)) * 100,
        toNext: next - xp,
        earned: list.filter((a) => a.unlocked).length,
    };
}
