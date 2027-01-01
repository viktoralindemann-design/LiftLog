'use strict';
/* =====================================================================
   Themes: a plain accent colour (ACCENTS in features.js) or a full theme
   from the list below. Both are stored in settings.accent.
   A theme changes the look (and can add a timer sound and a pop-up when
   you finish a set), never the labels. Fonts and shapes are in themes.css.
   ===================================================================== */

// colors: page, card, control, border, secondary text, text (optional)
const THEMES = {
    christmas: {
        name: 'Christmas', icon: '🎄', accent: ['#ff5a5f', '#240406'],
        colors: ['#0a1710', '#11241a', '#183023', '#2a4a39', '#93aa9d'],
        particles: 36, confetti: ['#ff5a5f', '#2fb563', '#ffd23d', '#fff'],
    },
    quest: {
        name: 'Quest', icon: '⚔️', accent: ['#e9b949', '#241804'],
        colors: ['#15100b', '#261d13', '#36291a', '#80642f', '#bda882', '#f6e9c8'],
        confetti: ['#e9b949', '#fff1c4', '#b03a2e', '#7fae5b'],
        pop: '+5 XP',
        sound: { wave: 'triangle', notes: [[0, 392], [0.14, 392], [0.28, 587], [0.46, 784]] },
    },
    forge: {
        name: 'Forge', icon: '⚒️', accent: ['#ff7a1a', '#1c0a00'],
        colors: ['#100d0c', '#242120', '#312d2a', '#58514c', '#ada49c', '#f3ede6'],
        particles: 22, confetti: ['#ff7a1a', '#ffc14d', '#ff3b1f', '#fff3d6'],
        effect: 'sparks', // a shower of sparks instead of a text pop-up
        sound: { wave: 'triangle', notes: [[0, 1047], [0, 1568], [0.22, 1047], [0.22, 1568]] }, // two hammer strikes
    },
    deepsea: {
        name: 'Deep Sea', icon: '🐙', accent: ['#3ee6d0', '#022420'],
        colors: ['#02111c', '#0a2334', '#10324b', '#23597a', '#93b7c8', '#e6f8fd'],
        particles: 20, confetti: ['#3ee6d0', '#8fd8ff', '#c7a8ff', '#e6f8fd'],
        effect: 'bubbles',
        sound: { wave: 'sine', notes: [[0, 784], [0.3, 1175]] }, // sonar ping
    },
    dojo: {
        name: 'Dojo', icon: '⛩️', accent: ['#e8503a', '#fff7ea'],
        colors: ['#0e0a0b', '#1b1314', '#281c1d', '#5c3d37', '#b9a89d', '#f6eddc'],
        particles: 18, confetti: ['#e8503a', '#f6eddc', '#d9a441', '#f4a3b4'],
        effect: 'slash',
        sound: { wave: 'triangle', notes: [[0, 196], [0.17, 196], [0.36, 294]] }, // drum beats
    },
    jungle: {
        name: 'Jungle', icon: '🗿', accent: ['#ffb93b', '#251600'],
        colors: ['#08130b', '#27322a', '#344036', '#5a6d55', '#b0bfa4', '#f0f4dc'],
        particles: 24, confetti: ['#ffb93b', '#7ac74f', '#3f8f3a', '#f0f4dc'],
        effect: 'leaves',
        sound: { wave: 'sine', notes: [[0, 523], [0.11, 659], [0.22, 784]] }, // wooden chimes
    },
    arctic: {
        name: 'Arctic', icon: '🏔️', accent: ['#cdeeff', '#07294a'],
        colors: ['#061228', '#132b47', '#1d3c5e', '#47719a', '#b4cde4', '#f2f9ff'],
        particles: 30, confetti: ['#ffffff', '#9fe0ff', '#6dffb0', '#b79cff'],
        effect: 'shards',
        sound: { wave: 'sine', notes: [[0, 1319], [0.18, 1760], [0.36, 2093]] }, // crystal chime
    },
};

const currentTheme = () => (Object.hasOwn(THEMES, state.settings.accent) ? THEMES[state.settings.accent] : null);

const THEME_VARS = ['--bg', '--surface', '--surface2', '--line', '--muted', '--text'];
const PLAIN_BG = '#0e1013';

function applyTheme() {
    const theme = currentTheme();
    const [main, ink] = theme ? theme.accent : ACCENTS[state.settings.accent] || ACCENTS.lime;
    const root = document.documentElement;
    const set = (name, value) => (value ? root.style.setProperty(name, value) : root.style.removeProperty(name));
    set('--accent', main);
    set('--accent-ink', ink);
    set('--accent-soft', main + '22');
    set('--accent-line', main + '55');
    THEME_VARS.forEach((name, i) => set(name, theme && theme.colors[i]));
    if (theme) root.dataset.theme = state.settings.accent;
    else delete root.dataset.theme;
    document.querySelector('meta[name="theme-color"]').content = theme ? theme.colors[0] : PLAIN_BG;
    syncEffects(theme && theme.particles ? state.settings.accent : null);
}

/* Falling snow or rising embers (hidden by CSS if the phone asks for reduced motion) */
function syncEffects(key) {
    const old = document.getElementById('fx');
    if (old && old.dataset.for === key) return;
    if (old) old.remove();
    if (!key) return;
    const box = document.createElement('div');
    box.id = 'fx';
    box.dataset.for = key;
    box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < THEMES[key].particles; i++) {
        const bit = document.createElement('i');
        const time = 8 + Math.random() * 10;
        // --x position, --s size factor, --o opacity, --t duration, --d sideways drift
        bit.style.cssText = `--x:${Math.random() * 100}%;--s:${Math.random().toFixed(2)};--o:${(0.3 + Math.random() * 0.45).toFixed(2)};--t:${time.toFixed(1)}s;--d:${Math.round(Math.random() * 90 - 45)}px;animation-delay:-${(Math.random() * time * 2).toFixed(1)}s`;
        box.appendChild(bit);
    }
    document.body.appendChild(box);
}

/** The little celebration that jumps off the button when a set is finished. */
function themePop(rect) {
    const theme = currentTheme();
    if (theme && theme.effect) themeBurst(rect, theme.effect);
    if (!theme || !theme.pop) return;
    const el = document.createElement('div');
    el.className = 'pop';
    el.setAttribute('aria-hidden', 'true');
    el.textContent = theme.pop;
    el.style.left = Math.max(80, Math.min(window.innerWidth - 80, rect.left + rect.width / 2)) + 'px';
    el.style.top = rect.top + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1100);
}

/* What flies off a finished set: sparks, bubbles, a slash, leaves or ice shards */
function themeBurst(rect, kind) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div');
    box.className = 'burst ' + kind;
    box.setAttribute('aria-hidden', 'true');
    box.style.left = (kind === 'slash' ? 0 : rect.left + rect.width / 2) + 'px';
    box.style.top = rect.top + rect.height / 2 + 'px';
    const count = { sparks: 26, bubbles: 16, slash: 1, leaves: 18, shards: 18 }[kind];
    for (let i = 0; i < count; i++) {
        const bit = document.createElement('i');
        const time = `animation-duration:${(0.45 + Math.random() * 0.4).toFixed(2)}s`;
        if (kind === 'sparks') {
            const angle = Math.random() * Math.PI * 2;
            const reach = 35 + Math.random() * 85;
            // --dx/--dy where it lands (gravity pulls down), --a the direction of its tail
            const dx = Math.cos(angle) * reach;
            const dy = Math.sin(angle) * reach + 30;
            bit.style.cssText = `--dx:${dx.toFixed(0)}px;--dy:${dy.toFixed(0)}px;--a:${(Math.atan2(dy, dx) * 180 / Math.PI).toFixed(0)}deg;${time}`;
        } else if (kind === 'bubbles') {
            bit.style.cssText = `--dx:${Math.round(Math.random() * 120 - 75)}px;--dy:${Math.round(-40 - Math.random() * 130)}px;--s:${Math.random().toFixed(2)};${time}`;
        } else if (kind === 'leaves') {
            bit.style.cssText = `--dx:${Math.round(Math.random() * 190 - 130)}px;--up:${Math.round(20 + Math.random() * 80)}px;--r:${Math.round(Math.random() * 720 - 360)}deg;animation-duration:${(0.7 + Math.random() * 0.35).toFixed(2)}s`;
        } else if (kind === 'shards') {
            bit.style.cssText = `--dx:${Math.round(Math.random() * 190 - 130)}px;--dy:${Math.round(Math.random() * 180 - 110)}px;--r:${Math.round(Math.random() * 600 - 300)}deg;--s:${Math.random().toFixed(2)};${time}`;
        }
        box.appendChild(bit);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 1000);
}

/* The theme buttons that sit with the colour swatches in Settings */
function themeSwatches() {
    return Object.entries(THEMES).map(([key, t]) => {
        const on = key === state.settings.accent;
        return `<button class="swatch theme ${on ? 'on' : ''}" style="background:${t.colors[1]};border-color:${t.accent[0]}" data-action="set-accent" data-value="${key}" aria-label="${t.name} theme" title="${t.name}" aria-pressed="${on}">${t.icon}</button>`;
    }).join('');
}
