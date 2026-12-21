import assert from 'node:assert/strict';
import {analyze, adaptiveStyle, contrast, panelPalette, pillPalette, hsl, rgb} from '../color.js';
import {defaults} from '../model.js';
const flat = (r, g, b) => analyze(Uint8Array.from(Array.from({length: 64}, () => [r, g, b]).flat()), 8, 8, 3, 24);
const dark = flat(15, 30, 45), light = flat(235, 222, 205);
const noisePixels = Uint8Array.from(Array.from({length: 64}, (_, i) => i % 2 ? [240, 220, 210] : [10, 30, 60]).flat());
const noisy = analyze(noisePixels, 8, 8, 3, 24);
assert.ok(noisy.detail > dark.detail);
const flags = {colors: true, blur: true, opacity: true}, manual = defaults('clock');
const a = adaptiveStyle(manual, light, dark, flags);
const b = adaptiveStyle(manual, light, light, flags);
const c = adaptiveStyle(manual, light, noisy, flags);
assert.ok(a._adaptive.dark && !b._adaptive.dark);
assert.ok(contrast(a.foreground, a.background) > 7);
assert.ok(contrast(b.foreground, b.background) > 7);
assert.ok(c.blur > a.blur);
assert.ok(c.opacity >= b.opacity);
assert.ok(a.blurBrightness < b.blurBrightness);
assert.equal(manual.background, defaults('clock').background);
const restored = adaptiveStyle(manual, light, dark, {colors: false, blur: false, opacity: false});
for (const key of ['background','foreground','accent','opacity','blur']) assert.equal(restored[key], manual[key]);
const optedOut = adaptiveStyle({...manual, adaptive: false}, light, noisy, flags);
assert.equal(optedOut.blur, manual.blur);
assert.equal(optedOut.background, manual.background);
console.log('Wallpaper detail, light/dark tones, contrast, opt-out and manual restoration passed.');
for (const stats of [dark,light,noisy]) {
    const palette = panelPalette(adaptiveStyle(manual,stats,stats,{colors:true,blur:false,opacity:false}));
    assert.ok(contrast(palette.foreground,palette.panel)>7);
    assert.ok(contrast(palette.foreground,palette.background)>7);
    assert.ok(contrast(palette.accent,palette.background)>3);
    assert.notEqual(palette.panel,palette.background);
}
const blue = flat(40,80,180), rose = flat(210,130,140);
const palette = stats => panelPalette(adaptiveStyle(manual,stats,stats,{colors:true,blur:false,opacity:false}));
assert.notEqual(palette(blue).background,palette(rose).background);
assert.notEqual(palette(blue).accent,palette(rose).accent);
console.log('Wallpaper-derived panel/tile surfaces, palette changes and text contrast passed.');
const glass = stats => panelPalette(adaptiveStyle(manual,stats,stats,{colors:true,blur:true,opacity:true}));
assert.ok(glass(noisy).blur>glass(dark).blur);
for (const stats of [dark,light,noisy]) {
    assert.ok(glass(stats).blur>0);
    assert.ok(glass(stats).opacity>=48&&glass(stats).opacity<=68);
    assert.ok(glass(stats).tileOpacity>=62&&glass(stats).tileOpacity<=74);
}
console.log('Panel blur and glass opacity adapt automatically to background detail.');

for (const stats of [dark, light, blue, rose, flat(245, 245, 245)]) {
    const pill = pillPalette(glass(stats));
    assert.ok(hsl(rgb(pill.background))[1] <= 0.15);
    assert.ok(contrast(pill.foreground, pill.background) > 7);
    assert.ok(contrast(pill.accent, pill.panel) > 4.5);
}
assert.notEqual(pillPalette(glass(blue)).background, pillPalette(glass(rose)).background);
console.log('Pill retains a subtle wallpaper hue and readable dark surface on light and colorful backgrounds.');
