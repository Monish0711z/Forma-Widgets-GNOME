// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf?version=2.0';
import GnomeBG from 'gi://GnomeBG?version=4.0';
import {analyze, rgb, hex, luminance, adaptiveStyle, panelPalette} from './color.js';

Gio._promisify(Gio.File.prototype, 'read_async', 'read_finish');
Gio._promisify(Gio.File.prototype, 'load_contents_async', 'load_contents_finish');

export class WallpaperTheme {
    constructor(changed, size = {width: 1920, height: 1080}) {
        this.changed = changed;
        this.size = size;
        this.background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this.interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this.ids = [this.background.connect('changed', () => this.refresh()),
            this.interface.connect('changed::color-scheme', () => this.refresh()),
            this.interface.connect('changed::enable-animations', () => this.changed?.())];
        this.samples = null;
        this.status = 'loading';
        this.refresh();
    }

    async refresh() {
        if (!this.changed) return;
        this.cancellable?.cancel();
        this.monitor?.cancel(); this.monitor = null;
        if (this.slideshowTimer) GLib.source_remove(this.slideshowTimer);
        this.slideshowTimer = null;
        const cancellable = new Gio.Cancellable(); this.cancellable = cancellable;
        this.samples = null;
        const primary = this.background.get_string('primary-color');
        const fallback = /^#[0-9a-f]{6}$/i.test(primary) ? primary : '#808080';
        const secondary = this.background.get_string('secondary-color');
        this.solid = {primary: fallback, secondary: /^#[0-9a-f]{6}$/i.test(secondary) ? secondary : fallback,
            shading: this.background.get_string('color-shading-type')};
        this.global = {mean: fallback, dominant: fallback, luminance: luminance(rgb(fallback)), variation: 0, detail: 0};
        let stream;
        try {
            const dark = this.interface.get_string('color-scheme') === 'prefer-dark';
            const uri = this.background.get_string(dark ? 'picture-uri-dark' : 'picture-uri');
            const options = this.background.get_string('picture-options');
            this.options = options;
            if (!uri || options === 'none') {this.status = 'solid'; this.changed(); return;}
            let file = Gio.File.new_for_uri(uri);
            // Use the same slideshow parser as GNOME Shell and choose the dominant current frame.
            if (file.get_basename()?.endsWith('.xml')) {
                const show = new GnomeBG.BGSlideShow({file});
                await new Promise((resolve, reject) => show.load_async(cancellable, (_s, result) => {
                    try {show.load_finish(result); resolve();} catch (error) {reject(error);}
                }));
                const [progress, duration, fixed, first, second] = show.get_current_slide(this.size.width, this.size.height);
                const image = !fixed && second && progress > 0.5 ? second : first;
                if (!image) throw new Error('Wallpaper slideshow has no readable image');
                file = Gio.File.new_for_path(image);
                this.status = 'slideshow-current-frame';
                if (cancellable.is_cancelled()) return;
                this.slideshowTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, Math.max(1, Math.min(30, Math.ceil(duration * (1 - progress)))), () => {
                    this.slideshowTimer = null; this.refresh(); return GLib.SOURCE_REMOVE;
                });
            } else this.status = 'image';
            // Restrict this feature to local wallpaper files; no image leaves the machine.
            if (!file.is_native()) throw new Error('Wallpaper is not a local image');
            this.monitor = file.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this.monitor.connect('changed', () => this.schedule());
            stream = await file.read_async(GLib.PRIORITY_DEFAULT, cancellable);
            const pixbuf = await new Promise((resolve, reject) => {
                GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, 320, 200, true, cancellable,
                    (_source, result) => {
                        try {resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(result));} catch (error) {reject(error);}
                    });
            });
            if (cancellable.is_cancelled()) return;
            const oriented = pixbuf.apply_embedded_orientation();
            this.samples = {pixbuf: oriented, pixels: oriented.get_pixels(), width: oriented.width, height: oriented.height,
                channels: oriented.n_channels, stride: oriented.rowstride};
            const p = this.samples;
            this.global = analyze(p.pixels, p.width, p.height, p.channels, p.stride);
        } catch (error) {
            if (cancellable.is_cancelled()) return;
            this.status = 'fallback'; this.error = error.message;
        } finally {
            try {stream?.close(null);} catch { /* Already cancelled or closed. */ }
        }
        if (!cancellable.is_cancelled()) this.changed();
    }

    schedule() {
        if (!this.changed) return;
        if (this.debounce) GLib.source_remove(this.debounce);
        this.debounce = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
            this.debounce = null; this.refresh(); return GLib.SOURCE_REMOVE;
        });
    }

    style(manual, rect, monitor, flags, index) {
        let local = this.global;
        const p = this.samples;
        if (!p && this.solid.shading !== 'solid') {
            const horizontal = this.solid.shading === 'horizontal';
            const fraction = Math.max(0, Math.min(1, horizontal ? (rect.x + rect.width / 2) / monitor.width : (rect.y + rect.height / 2) / monitor.height));
            const a = rgb(this.solid.primary), b = rgb(this.solid.secondary);
            const mean = hex(a.map((v, i) => v * (1 - fraction) + b[i] * fraction));
            local = {mean, dominant: mean, luminance: luminance(rgb(mean)), detail: 0,
                variation: Math.abs(luminance(a) - luminance(b)) * (horizontal ? rect.width / monitor.width : rect.height / monitor.height) / 3.46};
        }
        if (p && ['zoom', 'scaled', 'stretched'].includes(this.options)) {
            const scale = this.options === 'scaled' ? Math.min(monitor.width / p.width, monitor.height / p.height) :
                Math.max(monitor.width / p.width, monitor.height / p.height);
            const drawW = p.width * scale, drawH = p.height * scale;
            const region = this.options === 'stretched' ? {
                x: rect.x / monitor.width * p.width, y: rect.y / monitor.height * p.height,
                width: rect.width / monitor.width * p.width, height: rect.height / monitor.height * p.height,
            } : {x: (rect.x + (drawW - monitor.width) / 2) / scale,
                y: (rect.y + (drawH - monitor.height) / 2) / scale,
                width: rect.width / scale, height: rect.height / scale};
            local = analyze(p.pixels, p.width, p.height, p.channels, p.stride, region);
        }
        return adaptiveStyle(manual, this.global, local, flags, index);
    }

    panelStyle(rect, monitor) {
        return panelPalette(this.style({adaptive: true, background: '#f7e6e5', foreground: '#563b40',
            accent: '#a45b64', opacity: 100, blur: 0}, rect, monitor,
        {colors: true, opacity: true, blur: true}, 0));
    }

    destroy() {
        this.cancellable?.cancel(); this.monitor?.cancel();
        if (this.debounce) GLib.source_remove(this.debounce);
        if (this.slideshowTimer) GLib.source_remove(this.slideshowTimer);
        this.background.disconnect(this.ids[0]); this.interface.disconnect(this.ids[1]);
        this.interface.disconnect(this.ids[2]);
        this.samples = this.changed = null;
    }
}
