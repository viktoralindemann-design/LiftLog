'use strict';
/* =====================================================================
   Built-in exercise library, grouped by muscle.
   To add exercises later: add the names here and bump CATALOG_VERSION,
   and existing users get them too.
   ===================================================================== */

const CATALOG_VERSION = 2;

// Body region -> muscles. A region's own name is the "general" choice
// (and keeps exercises saved by earlier versions valid).
const REGIONS = {
    Chest: ['Upper Chest', 'Chest', 'Lower Chest'],
    Back: ['Back', 'Lats', 'Upper Back', 'Lower Back', 'Traps'],
    Shoulders: ['Shoulders', 'Front Delts', 'Side Delts', 'Rear Delts', 'Rotator Cuff'],
    Arms: ['Arms', 'Biceps', 'Triceps', 'Forearms'],
    Legs: ['Legs', 'Quads', 'Hamstrings', 'Glutes', 'Adductors', 'Abductors', 'Calves', 'Shins', 'Hip Flexors'],
    Core: ['Core', 'Abs', 'Obliques'],
    Other: ['Neck', 'Full Body', 'Other'],
};
const GROUPS = Object.values(REGIONS).flat();
const regionOf = (group) => Object.keys(REGIONS).find((r) => REGIONS[r].includes(group)) || 'Other';
// How a muscle is shown in lists: "Back" becomes "Back (general)"
const groupLabel = (g) => (REGIONS[g] && REGIONS[g].length > 1 && g !== 'Chest' && g !== 'Other' ? `${g} (general)` : g);

const LIBRARY = {
    'Upper Chest': 'Incline Bench Press|Incline Dumbbell Press|Incline Smith Machine Press|Incline Chest Press Machine|Incline Hammer Strength Press|Incline Dumbbell Fly|Incline Cable Fly|Low-to-High Cable Fly|Reverse-Grip Bench Press|Landmine Press|Incline Push-up Feet Elevated|Incline Squeeze Press',
    Chest: 'Bench Press|Dumbbell Bench Press|Smith Machine Bench Press|Chest Press Machine|Hammer Strength Chest Press|Seated Cable Chest Press|Floor Press|Dumbbell Floor Press|Paused Bench Press|Close-Stance Board Press|Pec Deck|Machine Fly|Cable Fly|Cable Crossover|Dumbbell Fly|Push-up|Weighted Push-up|Deficit Push-up|Svend Press|Hex Press|Dumbbell Pullover',
    'Lower Chest': 'Decline Bench Press|Decline Dumbbell Press|Decline Smith Machine Press|Decline Chest Press Machine|Decline Dumbbell Fly|High-to-Low Cable Fly|Dips|Weighted Dips|Assisted Dips|Machine Dip|Decline Push-up Hands Elevated',

    Lats: 'Lat Pulldown|Wide-Grip Lat Pulldown|Close-Grip Lat Pulldown|Neutral-Grip Lat Pulldown|Reverse-Grip Lat Pulldown|Single-Arm Lat Pulldown|Hammer Strength Pulldown|Pull-up|Weighted Pull-up|Assisted Pull-up|Chin-up|Weighted Chin-up|Neutral-Grip Pull-up|Straight-Arm Pulldown|Rope Pullover|Machine Pullover|Single-Arm Dumbbell Row|Single-Arm Cable Row|Kneeling Cable Pulldown',
    'Upper Back': 'Barbell Row|Pendlay Row|Yates Row|T-Bar Row|Chest-Supported T-Bar Row|Seated Cable Row|Wide-Grip Cable Row|Seated Row Machine|Hammer Strength Row|Chest-Supported Dumbbell Row|Seal Row|Meadows Row|Kroc Row|Smith Machine Row|Landmine Row|Inverted Row|High Row Machine|Renegade Row|Helms Row',
    'Lower Back': 'Deadlift|Rack Pull|Deficit Deadlift|Paused Deadlift|Good Morning|Seated Good Morning|Back Extension|Weighted Back Extension|Back Extension Machine|Reverse Hyperextension|45-Degree Hyperextension|Jefferson Curl|Superman|Bird Dog',
    Traps: 'Barbell Shrug|Dumbbell Shrug|Smith Machine Shrug|Trap Bar Shrug|Shrug Machine|Cable Shrug|Behind-the-Back Shrug|Upright Row|Cable Upright Row|Snatch-Grip High Pull|Incline Shrug|Overhead Shrug',

    'Front Delts': 'Overhead Press|Seated Barbell Shoulder Press|Dumbbell Shoulder Press|Arnold Press|Shoulder Press Machine|Smith Machine Shoulder Press|Hammer Strength Shoulder Press|Push Press|Behind-the-Neck Press|Z Press|Single-Arm Landmine Press|Dumbbell Front Raise|Barbell Front Raise|Cable Front Raise|Plate Front Raise|Pike Push-up|Handstand Push-up',
    'Side Delts': 'Lateral Raise|Seated Lateral Raise|Cable Lateral Raise|Machine Lateral Raise|Behind-the-Back Cable Lateral Raise|Leaning Lateral Raise|Lying Incline Lateral Raise|Lu Raise|Dumbbell Upright Row|Lateral Raise Partials',
    'Rear Delts': 'Rear Delt Fly|Reverse Pec Deck|Bent-Over Dumbbell Reverse Fly|Cable Reverse Fly|Chest-Supported Rear Delt Raise|Face Pull|Rear Delt Row|Band Pull-Apart|Rope Rear Delt Pull',
    'Rotator Cuff': 'Cable External Rotation|Cable Internal Rotation|Dumbbell External Rotation|Cuban Press|Band External Rotation|Prone Y Raise',

    Biceps: 'Barbell Curl|EZ-Bar Curl|Dumbbell Curl|Alternating Dumbbell Curl|Incline Dumbbell Curl|Hammer Curl|Cross-Body Hammer Curl|Rope Hammer Curl|Preacher Curl|Dumbbell Preacher Curl|Preacher Curl Machine|Biceps Curl Machine|Cable Curl|Single-Arm Cable Curl|Bayesian Cable Curl|High Cable Curl|Concentration Curl|Spider Curl|Drag Curl|Zottman Curl|Waiter Curl|21s',
    Triceps: 'Triceps Pushdown|Rope Pushdown|Straight-Bar Pushdown|V-Bar Pushdown|Reverse-Grip Pushdown|Single-Arm Pushdown|Skull Crusher|Dumbbell Skull Crusher|Overhead Triceps Extension|Overhead Cable Extension|Single-Arm Overhead Extension|Triceps Extension Machine|Close-Grip Bench Press|JM Press|Triceps Kickback|Cable Kickback|Bench Dip|Triceps Dip|Diamond Push-up|Tate Press|French Press|Katana Extension',
    Forearms: 'Wrist Curl|Reverse Wrist Curl|Behind-the-Back Wrist Curl|Reverse Curl|Cable Reverse Curl|Wrist Roller|Plate Pinch|Hand Gripper|Finger Curl|Dumbbell Pronation|Dumbbell Supination',

    Quads: 'Squat|Front Squat|High-Bar Squat|Paused Squat|Box Squat|Zercher Squat|Smith Machine Squat|Hack Squat|Pendulum Squat|Belt Squat|V-Squat Machine|Leg Press|45-Degree Leg Press|Horizontal Leg Press|Single-Leg Press|Leg Extension|Single-Leg Extension|Goblet Squat|Bulgarian Split Squat|Split Squat|Walking Lunge|Reverse Lunge|Forward Lunge|Step-up|Sissy Squat|Spanish Squat|Heel-Elevated Squat|Pistol Squat|Trap Bar Deadlift',
    Hamstrings: 'Romanian Deadlift|Dumbbell Romanian Deadlift|Stiff-Leg Deadlift|Single-Leg Romanian Deadlift|Leg Curl|Lying Leg Curl|Seated Leg Curl|Standing Leg Curl|Nordic Curl|Glute Ham Raise|Cable Pull-Through|Slider Leg Curl|Swiss Ball Leg Curl',
    Glutes: 'Hip Thrust|Barbell Glute Bridge|Smith Machine Hip Thrust|Hip Thrust Machine|Single-Leg Hip Thrust|Sumo Deadlift|Glute Kickback Machine|Cable Glute Kickback|Curtsy Lunge|Frog Pump|Kettlebell Swing|Sumo Squat',
    Adductors: 'Hip Adduction Machine|Cable Hip Adduction|Copenhagen Raise|Cossack Squat|Wide-Stance Leg Press|Side Lunge',
    Abductors: 'Hip Abduction Machine|Cable Hip Abduction|Banded Lateral Walk|Banded Clamshell|Side-Lying Leg Raise',
    Calves: 'Calf Raise|Standing Calf Raise|Seated Calf Raise|Smith Machine Calf Raise|Leg Press Calf Raise|Donkey Calf Raise|Single-Leg Calf Raise|Calf Raise Machine|Hack Squat Calf Raise',
    Shins: 'Tibialis Raise|Tibialis Machine Raise|Kettlebell Dorsiflexion',
    'Hip Flexors': 'Cable Knee Raise|Hip Flexion Machine|Banded March|Weighted Knee Raise',

    Abs: 'Cable Crunch|Ab Machine|Crunch|Weighted Crunch|Decline Sit-up|Sit-up|Hanging Leg Raise|Hanging Knee Raise|Captain’s Chair Leg Raise|Lying Leg Raise|Reverse Crunch|Ab Wheel Rollout|Barbell Rollout|Toes-to-Bar|V-up|Dragon Flag|Swiss Ball Crunch|Dead Bug|Bicycle Crunch',
    Obliques: 'Russian Twist|Cable Woodchop|Low-to-High Woodchop|Pallof Press|Dumbbell Side Bend|Hanging Oblique Raise|Landmine Twist|Oblique Crunch|Torso Rotation Machine|Side Plank Hip Dip',

    Neck: 'Neck Flexion|Neck Extension|Lateral Neck Flexion|Neck Machine|Neck Harness Extension',
    'Full Body': 'Power Clean|Hang Clean|Clean and Jerk|Snatch|Hang Snatch|Clean and Press|Thruster|Dumbbell Thruster|Burpee|Turkish Get-up|Kettlebell Clean and Press|Kettlebell Snatch|Man Maker|Wall Ball|Box Jump|Sled Push Reps',
};

const PRESETS = Object.fromEntries(Object.entries(LIBRARY).map(([g, names]) => [g, names.split('|')]));

/* ---------- Popularity ---------- */
// The most common gym exercises, most popular first. This is a judgement call,
// not measured data: move names up or down to change the order.
const POPULAR = [
    'Bench Press', 'Squat', 'Deadlift', 'Lat Pulldown', 'Overhead Press', 'Dumbbell Curl', 'Leg Press', 'Lateral Raise',
    'Triceps Pushdown', 'Leg Extension', 'Incline Dumbbell Press', 'Seated Cable Row', 'Pull-up', 'Leg Curl', 'Barbell Row',
    'Romanian Deadlift', 'Dumbbell Bench Press', 'Dumbbell Shoulder Press', 'Barbell Curl', 'Hip Thrust', 'Pec Deck',
    'Chest Press Machine', 'Incline Bench Press', 'Cable Fly', 'Hammer Curl', 'Face Pull', 'Calf Raise', 'Shoulder Press Machine',
    'Dips', 'Rope Pushdown', 'Bulgarian Split Squat', 'Preacher Curl', 'Hack Squat', 'Single-Arm Dumbbell Row', 'Cable Crunch',
    'Push-up', 'Chin-up', 'Reverse Pec Deck', 'Skull Crusher', 'Overhead Cable Extension', 'Cable Curl', 'Seated Leg Curl',
    'Lying Leg Curl', 'Hanging Leg Raise', 'T-Bar Row', 'Cable Lateral Raise', 'EZ-Bar Curl', 'Close-Grip Lat Pulldown',
    'Seated Row Machine', 'Assisted Pull-up', 'Walking Lunge', 'Goblet Squat', 'Smith Machine Squat', 'Rear Delt Fly',
    'Barbell Shrug', 'Dumbbell Shrug', 'Back Extension', 'Hip Abduction Machine', 'Hip Adduction Machine', 'Standing Calf Raise',
    'Seated Calf Raise', 'Crunch', 'Ab Machine', 'Incline Dumbbell Curl', 'Overhead Triceps Extension', 'Cable Crossover',
    'Smith Machine Bench Press', 'Front Squat', 'Sumo Deadlift', 'Arnold Press', 'Machine Lateral Raise', 'Dumbbell Fly',
    'Close-Grip Bench Press', 'Chest-Supported Dumbbell Row', 'Straight-Arm Pulldown', 'Russian Twist', 'Decline Bench Press',
    'Wide-Grip Lat Pulldown', 'Incline Smith Machine Press', 'Machine Fly', 'Glute Kickback Machine', 'Preacher Curl Machine',
];

const POPULAR_RANK = new Map(POPULAR.map((n, i) => [n.toLowerCase(), i]));
// Everything else follows its place in the lists above, so each muscle's main lifts come first
const LIBRARY_RANK = new Map(Object.values(PRESETS).flatMap((names) => names.map((n, i) => [n.toLowerCase(), 1000 + i])));

/** Lower is more popular. Exercises you created yourself go first. */
function popularity(ex) {
    const name = ex.name.toLowerCase();
    if (POPULAR_RANK.has(name)) return POPULAR_RANK.get(name);
    return LIBRARY_RANK.has(name) ? LIBRARY_RANK.get(name) : -1;
}

/**
 * Bring a saved exercise list up to date: add new built-ins and move the old
 * ones to their specific muscle. Deleted (archived) and custom exercises stay.
 */
function mergeCatalog(exercises, newId) {
    const byName = new Map(exercises.map((e) => [e.name.toLowerCase(), e]));
    const broad = Object.keys(REGIONS);
    for (const [group, names] of Object.entries(PRESETS)) {
        for (const name of names) {
            const have = byName.get(name.toLowerCase());
            if (!have) exercises.push({ id: newId(), name, group });
            else if (broad.includes(have.group)) have.group = group;
        }
    }
}
