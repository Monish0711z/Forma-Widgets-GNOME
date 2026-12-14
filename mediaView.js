// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {recordArt, waveProgress} from './art.js';
import {roundGlass} from './glass.js';
import {formatTime} from './media.js';
import {rgba} from './model.js';

const text = (value, cls = '') => new St.Label({text: String(value), style_class: cls, y_align: Clutter.ActorAlign.CENTER});
const row = (spacing = 8) => new St.BoxLayout({x_expand: true, style: `spacing: ${spacing}px;`});
const spacer = () => new St.Widget({x_expand: true});

export function renderMedia(box, c, ctx) {
    const service = ctx.owner._media;
    service.setVisible(true);
    const state = service.state;
    ctx.actor._formaMediaState = state;
    const date = ctx.panelCompact ? null : text('', 'forma-kicker');
    const updateDate = () => {if (date) date.text = GLib.DateTime.new_now_local().format('%a · %e %b %Y');};
    updateDate();
    if (!ctx.panelCompact) {
        const header = row(); header.add_child(date); header.add_child(spacer());
        if (!ctx.panel) {
            const back = new St.Button({label: 'Calendar ↶', can_focus: true, style_class: 'forma-control',
                style: `color: ${c.accent}; background-color: ${rgba(c.accent, 10)};`});
            back.connect('clicked', () => ctx.owner._flipCalendar(ctx.actor)); header.add_child(back);
        }
        box.add_child(header);
    }
    if (!state) {
        const empty = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true,
            style: 'spacing: 12px; padding-top: 12px;'});
        const record = recordArt(c, 82); record.x_expand = false; record.y_expand = false;
        record.x_align = Clutter.ActorAlign.CENTER; empty.add_child(record);
        const title = text('Nothing playing yet', 'forma-media-title');
        if (ctx.panelCompact) {title.text = 'Nothing playing'; title.style = 'font-size: 18px;';}
        title.x_align = Clutter.ActorAlign.CENTER; empty.add_child(title);
        const hint = text('Start a song or video in a media app.', 'forma-small');
        if (ctx.panelCompact) {hint.width = c.width - c.padding * 2; hint.clutter_text.line_wrap = true;}
        hint.x_align = Clutter.ActorAlign.CENTER; empty.add_child(hint);
        box.add_child(empty); ctx.updates.push(updateDate); return;
    }
    const hero = ctx.panelCompact ? new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style: 'spacing: 14px;'}) : row(14);
    const artSize = ctx.panelCompact ? 140 : 84;
    const artwork = new St.Widget({width: artSize, height: artSize, x_align: Clutter.ActorAlign.CENTER,
        layout_manager: new Clutter.BinLayout(), clip_to_allocation: true});
    const cover = state.art
        ? new St.Icon({gicon: state.art, icon_size: artSize, width: artSize, height: artSize,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
            style: 'icon-shadow: none;'})
        : recordArt(c, artSize);
    artwork.add_child(cover);
    if (ctx.panelCompact) roundGlass(cover, artSize / 2, 'circle');
    else roundGlass(artwork, 22);
    hero.add_child(artwork);
    const infoWidth = Math.max(80, c.width - c.padding * 2 - (ctx.panelCompact ? 0 : 98));
    const info = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true, width: infoWidth,
        style: 'spacing: 4px;'});
    for (const [value, cls] of [[state.status === 'Playing' ? 'NOW PLAYING' : state.status === 'Paused' ? 'PAUSED' : 'STOPPED', 'forma-media-status'],
        [state.title, 'forma-media-title'], [state.artist || state.identity, 'forma-small'], [state.album, 'forma-media-album']]) {
        if (!value) continue;
        const label = text(value, cls); label.width = infoWidth; label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        if (ctx.panelCompact && cls === 'forma-media-title') label.style = 'font-size: 18px;';
        info.add_child(label);
    }
    hero.add_child(info); box.add_child(hero);
    const width = c.width - c.padding * 2;
    const animate = ctx.owner._wallpaper.interface.get_boolean('enable-animations');
    const wave = waveProgress(c, width, () => state.duration ? service.position() / state.duration : 0,
        () => service.active?.status === 'Playing', animate);
    const seek = new St.Button({child: wave, width, height: 26, can_focus: Boolean(state.canSeek),
        reactive: Boolean(state.canSeek), accessible_name: 'Playback position', style: 'padding: 0px;'});
    seek._formaRole = 'seek';
    seek.connect('captured-event', (_b, event) => {
        if (event.type() !== Clutter.EventType.BUTTON_RELEASE || event.get_button() !== 1 || !state.canSeek) return Clutter.EVENT_PROPAGATE;
        const [x] = event.get_coords(), [left] = seek.get_transformed_position(), [w] = seek.get_transformed_size();
        service.seek((x - left - 8 * ctx.actor._formaScale) / Math.max(1, w - 16 * ctx.actor._formaScale));
        return Clutter.EVENT_STOP;
    });
    seek.connect('key-press-event', (_b, event) => {
        const key = event.get_key_symbol();
        if (![Clutter.KEY_Left, Clutter.KEY_Right, Clutter.KEY_Home, Clutter.KEY_End].includes(key) || !state.canSeek)
            return Clutter.EVENT_PROPAGATE;
        service.seek(key === Clutter.KEY_Home ? 0 : key === Clutter.KEY_End ? 1 :
            (service.position() + (key === Clutter.KEY_Left ? -5 : 5)) / state.duration);
        return Clutter.EVENT_STOP;
    });
    box.add_child(seek);
    const times = row();
    const elapsed = text('', 'forma-small'); times.add_child(elapsed); times.add_child(spacer());
    times.add_child(text(state.duration ? formatTime(state.duration) : 'Duration unavailable', 'forma-small')); box.add_child(times);
    const controls = row(10);
    const player = new St.Button({label: state.count > 1 ? `${state.identity} ▾` : state.identity, can_focus: state.count > 1,
        reactive: state.count > 1, style: `font-size: 11px; color: ${c.accent};`});
    player.connect('clicked', () => service.cycle());
    if (ctx.panelCompact) {player.x_align = Clutter.ActorAlign.CENTER; box.add_child(player); controls.x_align = Clutter.ActorAlign.CENTER;}
    else {controls.add_child(player); controls.add_child(spacer());}
    for (const [icon, name, method, enabled, primary] of [
        ['media-skip-backward-symbolic', 'Previous track', 'Previous', state.canPrevious, false],
        [state.status === 'Playing' ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic', state.status === 'Playing' ? 'Pause' : 'Play', 'PlayPause', state.canToggle, true],
        ['media-skip-forward-symbolic', 'Next track', 'Next', state.canNext, false],
    ]) {
        const control = new St.Button({child: new St.Icon({icon_name: icon, icon_size: 17}), can_focus: Boolean(enabled),
            reactive: Boolean(enabled), accessible_name: name, width: primary ? 40 : 30, height: 36,
            style: `border-radius: 20px; background-color: ${primary ? c.accent : rgba(c.accent, 9)}; color: ${primary ? c.background : c.accent};`});
        control.opacity = enabled ? 255 : 80;
        control._formaCommand = method;
        control.connect('clicked', () => service.command(method)); controls.add_child(control);
    }
    box.add_child(controls);
    box.add_child(text(state.error || (ctx.panel ? 'Local media · MPRIS' : 'Double-click to return to your calendar'), 'forma-attribution'));
    const update = () => {updateDate(); elapsed.text = formatTime(service.position()); wave.queue_repaint();};
    update(); ctx.updates.push(update);
    if (animate && state.status === 'Playing') {
        const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 90, () => {
            if (wave.is_mapped()) wave.queue_repaint(); return GLib.SOURCE_CONTINUE;
        });
        wave.connect('destroy', () => GLib.source_remove(timer));
    }
}
