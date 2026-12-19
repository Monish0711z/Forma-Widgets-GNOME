// SPDX-License-Identifier: GPL-3.0-or-later
import St from 'gi://St';
import Cairo from 'cairo';

const TAU = Math.PI * 2;
export function ink(cr, hex, alpha = 1) {
    cr.setSourceRGBA(...[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), alpha);
}
export function disc(cr, x, y, r, color, alpha = 1) {
    ink(cr, color, alpha); cr.arc(x, y, r, 0, TAU); cr.fill();
}
export function flower(cr, x, y, radius, lobes = 12, depth = 0.055) {
    for (let i = 0; i <= 360; i++) {
        const a = i / 360 * TAU;
        const r = radius * (1 + depth * Math.cos(lobes * a));
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (!i) cr.moveTo(px, py); else cr.lineTo(px, py);
    }
    cr.closePath();
}
export function drawing(width, height, paint) {
    const area = new St.DrawingArea({width, height, x_expand: true, y_expand: true});
    area.connect('repaint', () => {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        try { paint(cr, w, h); } finally { cr.$dispose(); }
    });
    return area;
}
export function flowerSurface(c) {
    return drawing(c.width, c.height, (cr, w, h) => {
        flower(cr, w / 2, h / 2, Math.min(w, h) * 0.465);
        ink(cr, c.background, c.opacity / 100);
        cr.fillPreserve();
        if (c.border) { ink(cr, c.foreground, 0.2); cr.setLineWidth(1); cr.stroke(); }
    });
}
export function analogFace(c, seconds = true) {
    return drawing(c.width, c.height, (cr, w, h) => {
        const x = w / 2, y = h / 2, r = Math.min(w, h) * 0.34;
        for (let i = 0; i < 12; i++) {
            const a = i / 12 * TAU - Math.PI / 2;
            disc(cr, x + Math.cos(a) * r, y + Math.sin(a) * r, i % 3 ? 1.8 : 3.2, c.accent, i % 3 ? 0.4 : 0.9);
        }
        const now = new Date();
        const hand = (angle, length, width, color) => {
            cr.setLineCap(Cairo.LineCap.ROUND); cr.setLineWidth(width); ink(cr, color);
            cr.moveTo(x - Math.cos(angle) * 8, y - Math.sin(angle) * 8);
            cr.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length); cr.stroke();
        };
        hand(((now.getHours() % 12 + now.getMinutes() / 60) / 12) * TAU - Math.PI / 2, r * 0.55, 11, c.foreground);
        hand((now.getMinutes() + now.getSeconds() / 60) / 60 * TAU - Math.PI / 2, r * 0.86, 7, c.accent);
        if (seconds) hand(now.getSeconds() / 60 * TAU - Math.PI / 2, r * 0.9, 1.5, c.accent);
        disc(cr, x, y, 6, c.background); disc(cr, x, y, 3, c.accent);
    });
}
export function weatherArt(kind, color, size = 86) {
    return drawing(size, size, (cr, w, h) => {
        const s = Math.min(w, h); cr.translate(w / 2, h / 2); cr.scale(s / 100, s / 100);
        if (['sun', 'partly'].includes(kind)) {
            const offset = kind === 'partly' ? -16 : 0;
            flower(cr, offset, offset, kind === 'partly' ? 26 : 33, 10, 0.13);
            ink(cr, color); cr.fill();
            disc(cr, offset, offset, kind === 'partly' ? 13 : 15, '#fff7dc');
        }
        if (kind === 'moon') {
            disc(cr, -3, 0, 30, color);
            cr.setOperator(Cairo.Operator.CLEAR); cr.arc(13, -12, 26, 0, TAU); cr.fill();
            cr.setOperator(Cairo.Operator.OVER);
            disc(cr, 30, -25, 3, color); disc(cr, 34, 11, 2, color);
        }
        if (['cloud', 'partly', 'rain', 'snow', 'storm'].includes(kind)) {
            const cy = ['rain', 'snow', 'storm'].includes(kind) ? -3 : 12;
            // One silhouette keeps the underside flat instead of exposing the
            // bottoms of overlapping circles. A transparent seam separates the
            // cloud from the sun on every wallpaper and surface color.
            cr.moveTo(-29, cy + 18);
            cr.curveTo(-46, cy + 18, -46, cy - 6, -29, cy - 7);
            cr.curveTo(-29, cy - 30, 0, cy - 33, 8, cy - 13);
            cr.curveTo(23, cy - 22, 40, cy - 12, 37, cy + 1);
            cr.curveTo(49, cy + 2, 48, cy + 18, 33, cy + 18);
            cr.closePath();
            if (kind === 'partly') {
                cr.setOperator(Cairo.Operator.CLEAR);
                cr.setLineWidth(5); cr.setLineJoin(Cairo.LineJoin.ROUND); cr.strokePreserve();
                cr.setOperator(Cairo.Operator.OVER);
            }
            ink(cr, color); cr.fill();
            if (kind === 'rain' || kind === 'snow') {
                cr.setLineWidth(4); cr.setLineCap(Cairo.LineCap.ROUND);
                for (let i = -1; i <= 1; i++) {cr.moveTo(i * 18 + 2, 29); cr.lineTo(i * 18 - 2, 38); cr.stroke();}
            }
            if (kind === 'storm') {
                cr.moveTo(1, 14); cr.lineTo(-12, 33); cr.lineTo(0, 31); cr.lineTo(-5, 47);
                cr.lineTo(16, 24); cr.lineTo(5, 25); cr.closePath(); cr.fill();
            }
        }
    });
}
export function focusRing(c, fraction, compact = false) {
    return drawing(68, 68, (cr, w, h) => {
        const r = Math.min(w, h) * 0.4;
        if (compact) {
            const remaining = fraction();
            flower(cr, w / 2, h / 2, r * 1.13, 12, 0.054);
            ink(cr, c.accent, 0.15);
            cr.fill();
            cr.setLineCap(Cairo.LineCap.ROUND);
            cr.setLineWidth(3);
            for (let i = 0; i < 60; i++) {
                const angle = i * TAU / 60 - Math.PI / 2;
                const end = i % 5 ? r : r + 5;
                ink(cr, c.accent, i < remaining * 60 ? 1 : 0.21);
                cr.moveTo(w / 2 + (r - 4) * Math.cos(angle), h / 2 + (r - 4) * Math.sin(angle));
                cr.lineTo(w / 2 + end * Math.cos(angle), h / 2 + end * Math.sin(angle));
                cr.stroke();
            }
            return;
        }
        cr.setLineWidth(5); ink(cr, c.accent, 0.16); cr.arc(w / 2, h / 2, r, 0, TAU); cr.stroke();
        cr.setLineCap(Cairo.LineCap.ROUND); ink(cr, c.accent);
        cr.arc(w / 2, h / 2, r, -Math.PI / 2, -Math.PI / 2 + Math.max(0.001, fraction()) * TAU); cr.stroke();
        disc(cr, w / 2, h / 2, 6, c.accent);
    });
}

export function recordArt(c, size = 84) {
    return drawing(size, size, (cr, w, h) => {
        const x = w / 2, y = h / 2, r = Math.min(w, h) * 0.47;
        disc(cr, x, y, r, c.foreground, 0.09);
        cr.setLineWidth(1);
        for (let i = 0; i < 5; i++) {ink(cr, c.accent, 0.18); cr.arc(x, y, r * (0.55 + i * 0.09), 0, TAU); cr.stroke();}
        flower(cr, x, y, r * 0.39, 8, 0.1); ink(cr, c.accent); cr.fill();
        disc(cr, x, y, 4, c.background);
    });
}

export function waveProgress(c, width, fraction, playing, animate) {
    return drawing(width, 26, (cr, w, h) => {
        const start = 8, end = w - 8, y = h / 2;
        const thumb = start + Math.max(0, Math.min(1, fraction())) * (end - start);
        cr.setLineCap(Cairo.LineCap.ROUND); cr.setLineWidth(4);
        ink(cr, c.accent, 0.16); cr.moveTo(start, y); cr.lineTo(end, y); cr.stroke();
        const phase = animate && playing() ? Date.now() / 450 : 0;
        if (thumb > start) {
            ink(cr, c.accent); cr.moveTo(start, y);
            for (let x = start; x <= thumb; x += 1) {
                const taper = Math.min(1, (x - start) / 8, (thumb - x) / 8);
                cr.lineTo(x, y + Math.sin((x - start) / 22 * TAU - phase) * 3 * Math.max(0, taper));
            }
            cr.stroke();
        }
        disc(cr, thumb, y, 7, c.background);
        flower(cr, thumb, y, 5.2, 8, 0.09); ink(cr, c.accent); cr.fill();
        disc(cr, end, y, 2, c.accent, 0.4);
    });
}

export function robotArt(c, state) {
    return drawing(c.width, c.height, (cr, w, h) => {
        const happy = Date.now() < state.happyUntil;
        const t = Date.now() / 1000;
        const motion = state.animate;
        const bob = motion ? Math.sin(t * 2.1) * 2 : 0;
        const blink = motion && t % 5.7 < 0.17;
        const s = Math.min(w / 200, h / 220);
        cr.translate(w / 2, h / 2 - 4); cr.scale(s, s);
        cr.save(); cr.translate(0, 69); cr.scale(1, 0.2); disc(cr, 0, 0, 48, c.foreground, 0.09); cr.restore();
        cr.translate(0, bob);
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.setLineWidth(5); ink(cr, c.accent);
        cr.moveTo(0, -48); cr.lineTo(0, -70); cr.stroke();
        disc(cr, 0, -76, 8, c.accent);
        disc(cr, -2, -78, 2, c.background, 0.8);
        // Little magnetic feet and a round, toy-like body.
        cr.setLineWidth(13); cr.moveTo(-25, 53); cr.lineTo(-28, 64); cr.stroke();
        cr.moveTo(25, 53); cr.lineTo(28, 64); cr.stroke();
        disc(cr, -60, 5, 11, c.accent, 0.65); disc(cr, 60, 5, 11, c.accent, 0.65);
        disc(cr, 0, 0, 60, c.accent);
        cr.save(); cr.translate(-18, -31); cr.rotate(-0.5); cr.scale(1, 0.3);
        disc(cr, 0, 0, 19, c.background, 0.25); cr.restore();
        // The visor is a capsule, constructed from circles and a bridge.
        ink(cr, c.foreground); cr.rectangle(-26, -20, 52, 42); cr.fill();
        disc(cr, -26, 1, 21, c.foreground); disc(cr, 26, 1, 21, c.foreground);
        const gaze = Math.max(-3, Math.min(3, state.lookX ?? 0));
        ink(cr, c.background); cr.setLineWidth(4);
        for (const x of [-19, 19]) {
            if (happy) {cr.arc(x, 5, 7, Math.PI * 1.1, Math.PI * 1.9); cr.stroke();}
            else if (blink) {cr.moveTo(x - 5, 1); cr.lineTo(x + 5, 1); cr.stroke();}
            else {cr.save(); cr.translate(x + gaze, 1); cr.scale(0.7, 1); disc(cr, 0, 0, 6, c.background); cr.restore();}
        }
        disc(cr, -34, 14, 4, '#f6a7b9', 0.8); disc(cr, 34, 14, 4, '#f6a7b9', 0.8);
        cr.setLineWidth(2); ink(cr, c.background, 0.8);
        cr.arc(0, 8, 4, 0.2, Math.PI - 0.2); cr.stroke();
        disc(cr, 0, 37, 5, c.background, 0.65);
        if (happy) {
            for (const [x, y] of [[-67, -49], [67, -58]]) {
                cr.save(); cr.translate(x, y - (motion ? Math.sin(t * 4) * 4 : 0));
                ink(cr, c.accent, 0.85);
                cr.moveTo(0, 7); cr.curveTo(-18, -3, -8, -15, 0, -6);
                cr.curveTo(8, -15, 18, -3, 0, 7); cr.fill(); cr.restore();
            }
        }
    });
}
