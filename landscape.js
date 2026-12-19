// SPDX-License-Identifier: GPL-3.0-or-later
import Cairo from 'cairo';
import {drawing, disc, ink} from './art.js';
import {rgb, luminance} from './color.js';

// Keep both edges quiet for the forecast and temperature. The center is drawn
// at the card's actual resolution and only repaints when its data changes.
export function landscape(c, current, kind) {
    const hour = Number(current?.time?.slice(11, 13));
    const night = current?.is_day === 0;
    const dusk = !night && (hour < 8 || hour >= 17);
    const wet = ['rain', 'storm', 'snow'].includes(kind);
    const dark = luminance(rgb(c.background)) < 0.4;
    const sky = night ? '#5561ac' : dusk ? '#ee9177' : wet ? '#6992ac' : '#56b5e1';
    const glow = night ? '#d0dfff' : dusk ? '#ffaa68' : '#ffdc89';
    return drawing(c.width, c.height, (cr, w, h) => {
        const center = w * (w >= 540 ? 0.444 : 0.79);
        const span = Math.min(186, w * 0.35);
        const gradient = new Cairo.LinearGradient(0, 0, 0, h);
        gradient.addColorStopRGBA(0, ...rgb(sky), dark ? 0.66 : 0.43);
        gradient.addColorStopRGBA(0.75, ...rgb(glow), wet ? 0.18 : 0.58);
        gradient.addColorStopRGBA(1, ...rgb(c.accent), 0.52);
        cr.setSource(gradient);
        cr.paint();
        cr.save();
        cr.translate(center, 0);
        const y = h * (dusk ? 0.49 : 0.36);
        for (const [radius, alpha] of [[55, 0.09], [40, 0.15], [29, 0.17], [21, 1]])
            disc(cr, 0, y, radius, radius === 21 ? '#fff5d9' : glow, alpha);
        if (night) {
            for (let i = 0; i < 24; i++)
                disc(cr, (i * 71 % 293) - 146, 6 + i * 29 % 52, i % 3 ? 0.8 : 1.3, '#ffffff', 0.78);
        }
        if (wet || ['cloud', 'partly'].includes(kind)) {
            for (const [x, top, size] of [[-47, 0.46, 19], [47, 0.28, 13], [15, 0.51, 11]]) {
                cr.save();
                cr.translate(x, top * h);
                cr.scale(size, size);
                cr.moveTo(-2, 0);
                cr.curveTo(-1.9,-0.4,-1.2,-0.5,-1,-0.4);
                cr.curveTo(-0.75,-1.35,0.4,-1.26,0.6,-0.55);
                cr.curveTo(1.5,-0.6,1.8,-0.22,2,0);
                ink(cr, wet ? '#bed2ea' : '#fff8e8', 0.78);
                cr.fill();
                cr.restore();
            }
        }
        for (let layer = 0; layer < 3; layer++) {
            const ridge = x => h * (0.61 + layer * 0.14 +
                0.08 * Math.cos(x / 32 + layer * 2) + 0.03 * Math.sin(x / 12 + layer));
            cr.moveTo(-w, h);
            for (let x = -w; x <= w; x += 2) cr.lineTo(x, ridge(x));
            cr.lineTo(w, h);
            ink(cr, [sky, '#425d85', '#182c49'][layer], 0.82);
            cr.fill();
            if (layer === 0) continue;
            for (let i = 0; i < 76; i++) {
                const x = i * 4 - 152, base = ridge(x) + 2;
                const height = 4 + (i * 37 % 17) * (layer === 1 ? 0.45 : 1.3);
                cr.moveTo(x - height * 0.24, base);
                cr.lineTo(x, base - height);
                cr.lineTo(x + height * 0.24, base);
                cr.fill();
            }
        }
        if (wet) {
            for (let i = 0; i < 60; i++) {
                const x = i * 103 % 271 - 135, top = i * 41 % h;
                if (kind === 'snow') disc(cr, x, top, 1.2, '#ffffff', 0.8);
                else {
                    ink(cr, '#d7f1ff', 0.45);
                    cr.setLineWidth(1);
                    cr.moveTo(x, top); cr.lineTo(x - 2, top + 6); cr.stroke();
                }
            }
        }
        cr.restore();
        const veil = new Cairo.LinearGradient(center - span, 0, center + span, 0);
        for (const [stop, alpha] of [[0, 1], [0.18, 0.83], [0.4, 0], [0.6, 0], [0.82, 0.87], [1, 1]])
            veil.addColorStopRGBA(stop, ...rgb(c.background), alpha);
        cr.setSource(veil);
        cr.paint();
    });
}
