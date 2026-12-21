// SPDX-License-Identifier: GPL-3.0-or-later
// Pure color and image analysis; used by the shell and the regression checks.
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
export const hex = values => '#' + values.map(v => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('');
export function luminance(values) {
    return values.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}
export function contrast(a, b) {
    const x = luminance(rgb(a)), y = luminance(rgb(b));
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function hsl(values) {
    const [r, g, b] = values, max = Math.max(...values), min = Math.min(...values);
    const l = (max + min) / 2, d = max - min;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
}
export function fromHsl(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    const channel = n => {
        const k = (n + h * 12) % 12;
        return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return hex([channel(0), channel(8), channel(4)]);
}

export function analyze(pixels, width, height, channels, stride, rect = null) {
    const bounds = rect ?? {x: 0, y: 0, width, height};
    const x0 = Math.floor(clamp(bounds.x, 0, width - 1)), y0 = Math.floor(clamp(bounds.y, 0, height - 1));
    const x1 = Math.max(x0 + 1, Math.ceil(clamp(bounds.x + bounds.width, 1, width)));
    const y1 = Math.max(y0 + 1, Math.ceil(clamp(bounds.y + bounds.height, 1, height)));
    const bins = new Map();
    let count = 0, total = 0, square = 0, edges = 0, edgeCount = 0;
    const mean = [0, 0, 0];
    const step = Math.max(1, Math.floor(Math.sqrt((x1 - x0) * (y1 - y0) / 2500)));
    for (let y = y0; y < y1; y += step) {
        let previous = null;
        for (let x = x0; x < x1; x += step) {
            const offset = y * stride + x * channels;
            if (channels === 4 && pixels[offset + 3] < 128) continue;
            const value = [pixels[offset], pixels[offset + 1], pixels[offset + 2]].map(v => v / 255);
            const lum = luminance(value), [, saturation, lightness] = hsl(value);
            count++; total += lum; square += lum * lum;
            value.forEach((v, i) => {mean[i] += v;});
            if (previous !== null) {edges += Math.abs(lum - previous); edgeCount++;}
            previous = lum;
            const key = value.map(v => Math.floor(v * 7)).join(',');
            const bin = bins.get(key) ?? {weight: 0, sum: [0, 0, 0], count: 0};
            bin.weight += (0.15 + saturation * 2) * (lightness > 0.08 && lightness < 0.92 ? 1 : 0.15);
            value.forEach((v, i) => {bin.sum[i] += v;}); bin.count++; bins.set(key, bin);
        }
    }
    if (!count) return {mean: '#808080', dominant: '#808080', luminance: 0.22, variation: 0, detail: 0};
    const dominant = [...bins.values()].sort((a, b) => b.weight - a.weight)[0];
    return {mean: hex(mean.map(v => v / count)), dominant: hex(dominant.sum.map(v => v / dominant.count)),
        luminance: total / count, variation: Math.sqrt(Math.max(0, square / count - (total / count) ** 2)),
        detail: edgeCount ? edges / edgeCount : 0};
}

export function adaptiveStyle(manual, globalStats, localStats, flags, index = 0) {
    const c = {...manual, blurBrightness: 1};
    if (!manual.adaptive) return c;
    const dark = localStats.luminance < 0.32;
    const [baseHue, saturation] = hsl(rgb(globalStats.dominant));
    const hue = baseHue + [0, -6, 9, -3, 15, 3, -12, 6][index % 8];
    const busy = clamp(localStats.detail * 3 + localStats.variation * 1.5);
    if (flags.colors) {
        c.background = fromHsl(hue, clamp(saturation * 0.35, 0.09, 0.25), dark ? 0.14 : 0.92);
        c.foreground = fromHsl(hue, 0.15, dark ? 0.95 : 0.12);
        c.accent = fromHsl(hue, clamp(saturation, 0.28, 0.65), dark ? 0.78 : 0.34);
    }
    if (flags.blur) {
        c.blur = Math.round(6 + busy * 62);
        c.blurBrightness = dark ? 0.68 : 1;
        // The glass tint needs a matching foreground even when palette extraction is off.
        if (!flags.colors) {
            c.background = fromHsl(baseHue, 0.08, dark ? 0.12 : 0.94);
            c.foreground = dark ? '#f6f3fa' : '#24212a';
            if (contrast(c.accent, c.background) < 4.5) c.accent = fromHsl(baseHue, 0.4, dark ? 0.78 : 0.32);
        }
    }
    if (flags.opacity) {
        c.opacity = Math.round(48 + busy * 40);
        // Increase opacity until text has contrast against both light and dark texture.
        const bg = rgb(c.background), under = rgb(localStats.mean);
        const spread = Math.min(0.45, localStats.variation * 1.4);
        const readable = opacity => [-spread, spread].every(delta => {
            const blended = hex(bg.map((v, i) => v * opacity + clamp(under[i] + delta) * (1 - opacity)));
            return contrast(c.foreground, blended) >= 4.5 && contrast(c.accent, blended) >= 3;
        });
        while (c.opacity < 97 && !readable(c.opacity / 100)) c.opacity += 1;
    }
    c._adaptive = {dark, busy: Math.round(busy * 100), sampled: localStats.mean};
    return c;
}

export function panelPalette(style) {
    const [hue, saturation] = hsl(rgb(style.background));
    const dark = style._adaptive.dark;
    return {...style, opacity: Math.max(48, Math.min(68, style.opacity - 24)),
        tileOpacity: Math.round(62 + style._adaptive.busy * 0.12), blur: Math.max(18, style.blur),
        panel: fromHsl(hue, saturation * 0.6, dark ? 0.09 : 0.975),
        background: fromHsl(hue, saturation, dark ? 0.18 : 0.89),
        selected: fromHsl(hue, saturation, dark ? 0.23 : 0.87)};
}

// Keep the pill distinct from the wallpaper while borrowing a restrained hue.
export function pillPalette(style) {
    const [hue, saturation] = hsl(rgb(style.accent));
    const tint = clamp(saturation * 0.25, 0.04, 0.14);
    return {...style,
        panel: fromHsl(hue, tint, 0.10),
        background: fromHsl(hue, tint, 0.18),
        foreground: fromHsl(hue, 0.08, 0.96),
        accent: fromHsl(hue, clamp(saturation * 0.45, 0.12, 0.30), 0.78)};
}
