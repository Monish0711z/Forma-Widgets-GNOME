// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';

// Mask the compositor's background blur independently from the card shadow.
const RoundedGlass = GObject.registerClass(class RoundedGlass extends Clutter.ShaderEffect {
    vfunc_get_static_snippet() {
        return Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT,
            'uniform float cardWidth; uniform float cardHeight; uniform float corner; uniform float silhouette;', `
            vec2 size = vec2(cardWidth, cardHeight);
            float r = min(corner, min(cardWidth, cardHeight) * 0.5);
            // Clutter adds a two-pixel paint margin to the blurred surface.
            vec2 textureExtent = size + (silhouette < -0.5 ? vec2(4.0) : vec2(0.0));
            vec2 point = (cogl_tex_coord_in[0].st - vec2(0.5)) * textureExtent;
            if (silhouette > 1.5 && silhouette < 2.5) r = point.x * point.y > 0.0 ? min(cardWidth, cardHeight) * 0.34 : 18.0;
            vec2 p = abs(point) - size * 0.5 + r;
            float distance = length(max(p, vec2(0.0))) + min(max(p.x, p.y), 0.0) - r;
            if (silhouette > 2.5)
                distance = length(point) - min(cardWidth, cardHeight) * 0.5 + 1.0;
            if (silhouette > 0.5 && silhouette < 1.5) {
                float angle = atan(point.y, point.x);
                float boundary = min(cardWidth, cardHeight) * 0.465 * (1.0 + 0.055 * cos(12.0 * angle));
                distance = length(point) - boundary;
            }
            cogl_color_out *= 1.0 - smoothstep(-1.0, 0.0, distance);
        `);
    }
});

export function roundGlass(actor, radius, shape = 'rounded') {
    const mask = new RoundedGlass();
    const update = () => {
        if (!actor.get_stage()) return;
        mask.set_uniform_float('cardWidth', 1, [Math.max(1, actor.width)]);
        mask.set_uniform_float('cardHeight', 1, [Math.max(1, actor.height)]);
        mask.set_uniform_float('corner', 1, [radius]);
        mask.set_uniform_float('silhouette', 1, [shape === 'backdrop' ? -1 : shape === 'circle' ? 3 : shape === 'flower' ? 1 : shape === 'leaf' ? 2 : 0]);
    };
    let attached = false;
    const attach = () => {
        if (!attached && actor.get_stage()) {
            update();
            actor.add_effect(mask);
            attached = true;
        }
    };
    actor.connect('notify::mapped', attach);
    actor.connect('notify::width', update);
    actor.connect('notify::height', update);
    attach();
}
