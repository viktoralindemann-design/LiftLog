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

/* Falling snow (hidden by CSS if the phone asks for reduced motion) */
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

/* The theme buttons that sit with the colour swatches in Settings */
function themeSwatches() {
    return Object.entries(THEMES).map(([key, t]) => {
        const on = key === state.settings.accent;
        return `<button class="swatch theme ${on ? 'on' : ''}" style="background:${t.colors[1]};border-color:${t.accent[0]}" data-action="set-accent" data-value="${key}" aria-label="${t.name} theme" title="${t.name}" aria-pressed="${on}">${t.icon}</button>`;
    }).join('');
}
