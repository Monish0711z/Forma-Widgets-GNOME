// SPDX-License-Identifier: GPL-3.0-or-later
export const IDS = ['analog', 'clock', 'weather', 'calendar', 'focus', 'note', 'system', 'avatar'];
export const NAMES = {analog: 'Petal clock', clock: 'Digital clock', weather: 'Weather', calendar: 'Calendar', focus: 'Focus', note: 'Note', system: 'System', avatar: 'Robot'};
export const SHAPES = ['rounded', 'pill', 'leaf', 'flower'];
export const PALETTES = {
    Lavender: {background: '#e8def8', foreground: '#241d32', accent: '#6750a4'},
    Sage: {background: '#dce8d5', foreground: '#1e291c', accent: '#48663d'},
    Peach: {background: '#ffdcc6', foreground: '#352015', accent: '#94502a'},
    Butter: {background: '#f3e8b8', foreground: '#302b14', accent: '#71621d'},
    Midnight: {background: '#252330', foreground: '#eee5ff', accent: '#d0bcff'},
    Chalk: {background: '#f4f1eb', foreground: '#292724', accent: '#6c6255'},
    Rose: {background: '#f7e6e5', foreground: '#563b40', accent: '#a45b64'},
    Sky: {background: '#deebef', foreground: '#29434b', accent: '#4c7482'},
};
export function defaults(id) {
    const index = IDS.indexOf(id);
    const positions = [[48, 74], [48, 314], [288, 74], [288, 334], [658, 74], [658, 314], [658, 534], [958, 74]];
    const palette = ['Rose', 'Rose', 'Butter', 'Rose', 'Sage', 'Rose', 'Sky', 'Lavender'][index];
    const widths = [220, 220, 350, 350, 280, 280, 280, 200];
    const heights = [220, 304, 240, 304, 220, 200, 132, 220];
    return {enabled: ['clock', 'weather', 'calendar'].includes(id), x: positions[index][0], y: positions[index][1],
        width: widths[index], height: heights[index], monitor: -1, radius: 36, padding: 24,
        shape: id === 'analog' ? 'flower' : id === 'clock' ? 'pill' : id === 'note' ? 'leaf' : 'rounded',
        opacity: 97, blur: 0, font: 'Outfit', fontSize: 14, scale: 100,
        border: false, shadow: false, expanded: false, flow: true, adaptive: true, playful: true,
        inPanel: true, panelOrder: index, ...PALETTES[palette]};
}
// Preserve the old implicit defaults for installations created before version 3.
export function preserveLegacyDefaults(settings) {
    if (settings.get_int('design-version') >= 3) return;
    for (const [key, oldDefault] of [
        ['panel-mode', false], ['use-24h', true], ['adaptive-colors', false],
        ['adaptive-blur', false], ['adaptive-opacity', false],
    ]) {
        if (settings.get_user_value(key) === null) settings.set_boolean(key, oldDefault);
    }
    let raw;
    try { raw = JSON.parse(settings.get_string('widgets')); } catch { raw = {}; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
    for (const id of IDS) {
        const value = raw[id];
        const widget = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
        if (typeof widget.enabled !== 'boolean') widget.enabled = true;
        raw[id] = widget;
    }
    settings.set_string('widgets', JSON.stringify(raw));
    settings.set_int('design-version', 3);
}

export function readConfig(settings) {
    let raw;
    try { raw = JSON.parse(settings.get_string('widgets')); } catch { raw = {}; }
    const result = {};
    for (const id of IDS) {
        const base = defaults(id);
        const incoming = raw?.[id];
        if (incoming && typeof incoming === 'object') {
            for (const key of Object.keys(base)) {
                if (typeof incoming[key] === typeof base[key]) base[key] = incoming[key];
            }
        }
        for (const key of ['background', 'foreground', 'accent']) {
            if (!/^#[0-9a-f]{6}$/i.test(base[key])) base[key] = defaults(id)[key];
        }
        for (const [key, min, max] of [['x', 0, 16000], ['y', 0, 16000], ['width', 180, 640], ['height', 120, 800], ['monitor', -1, 16],
            ['radius', 0, 150], ['padding', 12, 48], ['opacity', 0, 100], ['blur', 0, 80],
            ['fontSize', 10, 24], ['scale', 60, 160], ['panelOrder', 0, 100]]) {
            base[key] = Number.isFinite(base[key]) ? Math.min(max, Math.max(min, base[key])) : defaults(id)[key];
        }
        base.font = base.font.replace(/[^\p{L}\p{N} ,_-]/gu, '').slice(0, 100) || 'Sans';
        if (!SHAPES.includes(base.shape)) base.shape = defaults(id).shape;
        result[id] = base;
    }
    return result;
}

export function snapPosition(x, y, width, height, monitor, cards = [], snap = true) {
    const margin = 16;
    let px = Math.max(margin, Math.min(x, Math.max(margin, monitor.width - width - margin)));
    let py = Math.max(40, Math.min(y, Math.max(40, monitor.height - height - margin)));
    if (snap) {
        const xs = [margin, monitor.width - width - margin];
        const ys = [48, monitor.height - height - margin];
        for (const card of cards) {
            xs.push(card.x, card.x + card.width + 20, card.x - width - 20);
            ys.push(card.y, card.y + card.height + 20, card.y - height - 20);
        }
        const near = (value, points) => points.reduce((best, point) =>
            Math.abs(value - point) < Math.abs(value - best) ? point : best, value + 12);
        const sx = near(px, xs), sy = near(py, ys);
        if (Math.abs(sx - px) < 12) px = sx;
        if (Math.abs(sy - py) < 12) py = sy;
    }
    return {x: Math.round(Math.max(margin, Math.min(px, monitor.width - width - margin))),
        y: Math.round(Math.max(40, Math.min(py, monitor.height - height - margin)))};
}

// Stage pixels, independent of widget styling and the composition's scale.
export const GRID = {size: 24, x: 16, y: 48, margin: 16, gap: 12};

export function overlaps(a, b, gap = GRID.gap) {
    return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x &&
        a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

// Find the closest vacant cell using the complete, scaled widget bounds.
// A full display returns null so callers can keep the last saved placement.
export function arrangePosition(x, y, width, height, monitor, cards = [], snap = true) {
    const maxX = monitor.width - width - GRID.margin;
    const maxY = monitor.height - height - GRID.margin;
    if (maxX < GRID.x || maxY < GRID.y) return null;
    const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
    const target = {x: clamp(x, GRID.x, maxX), y: clamp(y, GRID.y, maxY)};
    const vacant = p => !cards.some(card => overlaps({...p, width, height}, card));
    if (!snap && vacant(target)) return target;
    let best = null, distance = Infinity;
    const consider = (px, py) => {
        const p = {x: px, y: py};
        const d = (px - target.x) ** 2 + (py - target.y) ** 2;
        if (d < distance && vacant(p)) {best = p; distance = d;}
    };
    if (snap) {
        for (let py = GRID.y; py <= maxY; py += GRID.size)
            for (let px = GRID.x; px <= maxX; px += GRID.size) consider(px, py);
    } else {
        // Without the grid, a nearest free rectangle touches a boundary or
        // another rectangle's clearance edge on each constrained axis.
        const xs = [target.x, GRID.x, maxX], ys = [target.y, GRID.y, maxY];
        for (const card of cards) {
            xs.push(clamp(card.x - width - GRID.gap, GRID.x, maxX), clamp(card.x + card.width + GRID.gap, GRID.x, maxX));
            ys.push(clamp(card.y - height - GRID.gap, GRID.y, maxY), clamp(card.y + card.height + GRID.gap, GRID.y, maxY));
        }
        for (const py of ys) for (const px of xs) consider(px, py);
    }
    return best;
}
export function updateConfig(settings, id, patch) {
    const config = readConfig(settings);
    Object.assign(config[id], patch);
    settings.set_string('widgets', JSON.stringify(config));
}

export function resetWidget(settings, id) {
    if (!IDS.includes(id)) return;
    const config = readConfig(settings);
    config[id] = defaults(id);
    settings.set_string('widgets', JSON.stringify(config));
}

export function panelWorkArea(work, monitor, nativePanelHeight = 0) {
    // Reclaim only the native bar's reservation. Keep dock reservations and
    // the work area's bottom edge, including on monitors with nonzero origins.
    const reserved = Math.max(0, work.y - monitor.y);
    // A larger top reservation can belong to a dock. Do not subtract from it.
    const inset = reserved <= Math.max(0, nativePanelHeight) ? reserved : 0;
    return {x: work.x, y: work.y - inset, width: work.width, height: work.height + inset};
}

export function panelGeometry(work) {
    const width = Math.min(904, work.width - 32);
    const contentWidth = width - 36;
    const height = Math.min(work.height - 32, 82 + Math.ceil(456 * contentWidth / 868));
    return {width, contentWidth, height, contentHeight: Math.max(120, height - 82),
        x: work.x + (work.width - width) / 2, y: work.y + 10};
}

export const DASHBOARD = {
    weather: {x: 0, y: 0, width: 280, height: 140},
    avatar: {x: 292, y: 0, width: 348, height: 140},
    clock: {x: 0, y: 152, width: 112, height: 304},
    calendar: {x: 124, y: 152, width: 392, height: 304},
    system: {x: 528, y: 152, width: 112, height: 304},
};

export function dashboardLayout(ids, width = 868, height = 456, gap = 12) {
    const slots = {};
    if (!ids.length) return slots;
    const media = ids.includes('calendar');
    const mediaWidth = media ? width * 216 / 868 : 0;
    const leftWidth = width - (media ? mediaWidth + gap : 0);
    let top = ids.filter(id => ['weather', 'avatar'].includes(id));
    let bottom = ids.filter(id => ['clock', 'calendar', 'system'].includes(id));
    if (!top.length && !bottom.length) bottom = ids;
    const topHeight = top.length && bottom.length ? height * 140 / 456 : top.length ? height : 0;
    const row = (items, y, h) => {
        const weights = items.map(id => DASHBOARD[id]?.width ?? 220);
        const total = weights.reduce((a, b) => a + b, 0);
        let x = 0;
        items.forEach((id, i) => {
            const w = i === items.length - 1 ? leftWidth - x : (leftWidth - gap * (items.length - 1)) * weights[i] / total;
            slots[id] = {x, y, width: w, height: h}; x += w + gap;
        });
    };
    if (top.length) row(top, 0, topHeight);
    if (bottom.length) row(bottom, top.length ? topHeight + gap : 0, height - (top.length ? topHeight + gap : 0));
    if (media) slots.media = {x: leftWidth + gap, y: 0, width: mediaWidth, height};
    return slots;
}

export function filledPanelRows(cards, width, minHeight = 0, gap = 12) {
    const rows = panelRows(cards, width, gap);
    const total = rows.reduce((sum, row) => sum + row.height, 0);
    const extra = Math.max(0, minHeight - Math.max(0, rows.length - 1) * gap - total);
    for (const row of rows) {
        const weights = row.items.map(item => item.width * item.scale);
        const weight = weights.reduce((a, b) => a + b, 0);
        row.height += total ? extra * row.height / total : 0;
        let x = 0;
        row.items = row.items.map((item, i) => {
            const w = i === row.items.length - 1 ? width - x : (width - gap * (row.items.length - 1)) * weights[i] / weight;
            const result = {...item, x, width: w / item.scale, height: row.height / item.scale};
            x += w + gap; return result;
        });
    }
    return rows;
}

export function panelPillVisible({visible, open, fullscreen = false}) {
    return visible && !open && !fullscreen;
}

export function pillGreeting(state, now, eligible) {
    const next = {...(state ?? {nextAt: now + 12000, until: 0, index: 0})};
    if (!eligible) {next.until = 0; next.nextAt = Math.max(next.nextAt, now + 12000); return {state: next, message: ''};}
    if (now >= next.nextAt && now >= next.until) {
        next.until = now + 3800; next.nextAt = now + 180000;
        next.message = ['You there? ✦', 'A little pause?', 'Your corner is ready.'][next.index++ % 3];
    }
    return {state: next, message: now < next.until ? next.message : ''};
}

export function panelRows(cards, width, gap = 12) {
    const rows = [];
    let row = {items: [], height: 0}, x = 0;
    for (const card of cards) {
        const scale = Math.min(card.scale, width / card.width);
        const w = card.width * scale, h = card.height * scale;
        if (x && x + w > width) {rows.push(row); row = {items: [], height: 0}; x = 0;}
        row.items.push({...card, x, scale});
        row.height = Math.max(row.height, h);
        x += w + gap;
    }
    if (row.items.length) rows.push(row);
    return rows;
}

// Keep the opposite edge anchored; limits use the same coordinate space as rect.
export function resizeBounds(rect, dx, dy, edges, limits) {
    const width = Math.max(limits.minWidth, Math.min(limits.maxWidth,
        rect.width + (edges.includes('w') ? -dx : edges.includes('e') ? dx : 0)));
    const height = Math.max(limits.minHeight, Math.min(limits.maxHeight,
        rect.height + (edges.includes('n') ? -dy : edges.includes('s') ? dy : 0)));
    return {x: rect.x + (edges.includes('w') ? rect.width - width : 0),
        y: rect.y + (edges.includes('n') ? rect.height - height : 0), width, height};
}
export function rgba(hex, opacity) {
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    return `rgba(${rgb.join(',')},${opacity / 100})`;
}
