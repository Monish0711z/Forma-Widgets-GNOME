// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {analogFace, focusRing, weatherArt, robotArt} from './art.js';
import {condition} from './weather.js';
import {rgba, updateConfig} from './model.js';
import {renderMedia} from './mediaView.js';

export const text = (value, cls = '') => new St.Label({text: String(value), style_class: cls,
    y_align: Clutter.ActorAlign.CENTER});
export const column = (spacing = 8) => new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL,
    style: `spacing: ${spacing}px;`, x_expand: true});
export const row = (spacing = 8) => new St.BoxLayout({style: `spacing: ${spacing}px;`, x_expand: true});
const spacer = () => new St.Widget({x_expand: true});
export function button(value, c, callback, filled = false) {
    const b = new St.Button({label: value, can_focus: true, style_class: 'forma-control',
        style: filled ? `background-color: ${c.accent}; color: ${c.background};` :
            `background-color: ${rgba(c.accent, 10)}; color: ${c.accent};`});
    b.connect('clicked', callback); return b;
}
function heading(box, title, c, right = null) {
    const line = row();
    line.add_child(text(title, 'forma-kicker')); line.add_child(spacer());
    if (right) line.add_child(right);
    box.add_child(line);
}

export function render(id, box, c, ctx) {
    if (id === 'avatar') {
        const state = {happyUntil: 0, lookX: 0, animate: ctx.settings.get_boolean('playful') && c.playful &&
            ctx.owner._wallpaper.interface.get_boolean('enable-animations')};
        const robot = robotArt(c, state);
        box.add_child(robot);
        ctx.actor._formaRobot = state;
        ctx.actor._formaReact = () => {state.happyUntil = Date.now() + 1800; robot.queue_repaint();};
        ctx.actor.connect('motion-event', (_a, event) => {
            const [x] = event.get_coords();
            state.lookX = (x - ctx.actor.x) / (c.width * ctx.actor._formaScale) * 6 - 3;
            robot.queue_repaint(); return Clutter.EVENT_PROPAGATE;
        });
        const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
            if (robot.is_mapped() && (state.animate || state.happyUntil > Date.now() - 200)) robot.queue_repaint();
            return GLib.SOURCE_CONTINUE;
        });
        robot.connect('destroy', () => GLib.source_remove(timer));
        return;
    }
    if (id === 'analog') {
        const face = analogFace(c, !c.expanded);
        box.add_child(face);
        ctx.updates.push(() => face.queue_repaint());
        return;
    }
    if (id === 'clock') {
        const day = text('', 'forma-clock-date');
        const hours = text('', 'forma-stacked'); const minutes = text('', 'forma-stacked');
        const bottom = text('', 'forma-clock-date');
        for (const item of [day, hours, minutes, bottom]) { item.x_align = Clutter.ActorAlign.CENTER; box.add_child(item); }
        for (const item of [day, hours, bottom]) item.style = `color: ${c.foreground};`;
        minutes.style = `color: ${c.accent};`;
        const update = () => {
            const now = GLib.DateTime.new_now_local();
            day.text = now.format('%a, %e %b');
            hours.text = now.format(ctx.settings.get_boolean('use-24h') ? '%H' : '%I');
            minutes.text = now.format('%M');
            bottom.text = c.expanded ? now.format('%S seconds') : now.format(ctx.settings.get_boolean('use-24h') ? '%Y' : '%p');
        };
        update(); ctx.updates.push(update); return;
    }
    if (id === 'weather') {
        const cache = ctx.weather.data;
        const current = cache?.data.current;
        const daily = cache?.data.daily;
        const title = cache?.city ?? ctx.settings.get_string('weather-city');
        heading(box, `⌖  ${title}`, c, button('↻', c, () => ctx.weather.refresh()));
        const main = row(14);
        const desc = current ? condition(current.weather_code, Boolean(current.is_day)) : {kind: 'sun', text: 'Connecting…'};
        const art = weatherArt(desc.kind, c.accent, 72);
        art.x_expand = false; art.y_expand = false;
        main.add_child(art);
        const temperature = text(current ? `${Math.round(current.temperature_2m)}°` : '—°', 'forma-temperature');
        main.add_child(temperature); main.add_child(spacer());
        box.add_child(main);
        const details = row();
        details.add_child(text(current ? desc.text : ctx.weather.status === 'offline' ? 'Weather unavailable' : 'Getting the weather', 'forma-body'));
        details.add_child(spacer());
        if (daily) details.add_child(text(`↑${Math.round(daily.temperature_2m_max[0])}°  ↓${Math.round(daily.temperature_2m_min[0])}°`, 'forma-small'));
        box.add_child(details);
        const meta = row();
        meta.add_child(text(current ? `Feels ${Math.round(current.apparent_temperature)}° · ${current.relative_humidity_2m}% humidity` : 'Check your connection, then tap refresh', 'forma-small'));
        meta.add_child(spacer());
        meta.add_child(button(c.expanded ? 'Less −' : 'More +', c, () => updateConfig(ctx.settings, id, {expanded: !c.expanded})));
        box.add_child(meta);
        if (c.expanded && daily) {
            const forecast = row(8);
            for (let i = 0; i < daily.time.length; i++) {
                const tile = column(4);
                tile.style = `spacing: 4px; background-color: ${rgba(c.accent, 8)}; padding: 12px 8px; border-radius: 22px;`;
                const date = new Date(`${daily.time[i]}T12:00:00`);
                tile.add_child(text(i === 0 ? 'Today' : date.toLocaleDateString(undefined, {weekday: 'short'}), 'forma-small'));
                const icon = weatherArt(condition(daily.weather_code[i]).kind, c.accent, 30);
                icon.x_expand = false; icon.y_expand = false;
                tile.add_child(icon);
                tile.add_child(text(`${Math.round(daily.temperature_2m_max[i])}° / ${Math.round(daily.temperature_2m_min[i])}°`, 'forma-small'));
                tile.add_child(text(`${daily.precipitation_probability_max[i] ?? 0}% rain`, 'forma-small'));
                forecast.add_child(tile);
            }
            box.add_child(forecast);
        }
        const status = cache ? `${ctx.weather.status === 'stale' ? 'Offline · saved ' : 'Updated '}${new Date(cache.fetched).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}` : 'Open-Meteo';
        const attribution = text(`${status} · Open-Meteo`, 'forma-attribution');
        box.add_child(attribution);
        return;
    }
    if (id === 'calendar') {
        if (ctx.owner._calendarBack) {renderMedia(box, c, ctx); return;}
        const now = new Date();
        const date = new Date(now.getFullYear(), now.getMonth() + ctx.month, 1);
        const header = row();
        header.add_child(text(date.toLocaleDateString(undefined, {month: 'long'}), 'forma-title'));
        header.add_child(spacer());
        header.add_child(button('‹', c, () => {ctx.owner._month--; ctx.rebuild();}));
        header.add_child(button('›', c, () => {ctx.owner._month++; ctx.rebuild();}));
        box.add_child(header);
        const sub = row();
        sub.add_child(text(`${date.getFullYear()}`, 'forma-small')); sub.add_child(spacer());
        const today = button('Today', c, () => {ctx.owner._month = 0; ctx.rebuild();});
        sub.add_child(today); box.add_child(sub);
        const grid = new St.Widget({layout_manager: new Clutter.GridLayout(), x_expand: true});
        const cw = (c.width - c.padding * 2) / 7;
        const cell = (value, x, y, today = false, dim = false) => {
            const l = text(value, 'forma-day');
            const bin = new St.Bin({width: cw, height: 27, child: l,
                x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
            l.x_align = l.y_align = Clutter.ActorAlign.CENTER;
            if (today) bin.style = `border-radius: 14px; color: ${c.background}; background-color: ${c.accent};`;
            if (dim) l.opacity = 95;
            grid.layout_manager.attach(bin, x, y, 1, 1);
        };
        ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach((d, i) => cell(d, i, 0, false, true));
        const offset = (date.getDay() + 6) % 7;
        for (let i = 0; i < 42; i++) {
            const d = new Date(date.getFullYear(), date.getMonth(), i - offset + 1);
            cell(d.getDate(), i % 7, 1 + Math.floor(i / 7), d.toDateString() === now.toDateString(), d.getMonth() !== date.getMonth());
        }
        box.add_child(grid);
        const stamp = now.toDateString();
        ctx.updates.push(() => {if (new Date().toDateString() !== stamp) ctx.rebuild();});
        return;
    }
    if (id === 'focus') {
        heading(box, 'A moment of focus', c);
        const line = row(10);
        const time = text('', 'forma-countdown');
        line.add_child(time); line.add_child(spacer());
        const left = () => {
            const end = Number(ctx.settings.get_int64('focus-end'));
            return end ? Math.max(0, end - Math.floor(Date.now() / 1000)) : ctx.settings.get_int('focus-left');
        };
        const ring = focusRing(c, () => Math.min(1, left() / (ctx.settings.get_int('focus-minutes') * 60)));
        ring.x_expand = false; ring.y_expand = false;
        line.add_child(ring); box.add_child(line);
        const caption = text('One thing at a time.', 'forma-small'); box.add_child(caption);
        const controls = row();
        const toggle = button('Start', c, () => {
            const end = Number(ctx.settings.get_int64('focus-end'));
            if (end > Date.now() / 1000) {
                ctx.settings.set_int('focus-left', left()); ctx.settings.set_int64('focus-end', 0);
            } else ctx.settings.set_int64('focus-end', Math.floor(Date.now() / 1000) + (left() || ctx.settings.get_int('focus-minutes') * 60));
            update();
        }, true);
        controls.add_child(toggle);
        controls.add_child(button('Reset', c, () => {
            ctx.settings.set_int64('focus-end', 0);
            ctx.settings.set_int('focus-left', ctx.settings.get_int('focus-minutes') * 60); update();
        }));
        box.add_child(controls);
        const update = () => {
            const seconds = left();
            const end = Number(ctx.settings.get_int64('focus-end'));
            if (end && !seconds) {
                ctx.settings.set_int('focus-left', 0); ctx.settings.set_int64('focus-end', 0);
                Main.notify('Focus complete', 'A little progress. Time for a little rest.');
            }
            time.text = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
            toggle.label = end && seconds ? 'Pause' : seconds ? 'Start' : 'Again';
            caption.text = end && seconds ? 'You’re doing something good.' : 'One thing at a time.';
            ring.queue_repaint();
        };
        update(); ctx.updates.push(update); return;
    }
    if (id === 'note') {
        heading(box, 'A little reminder', c, button('↗', c, () => ctx.owner.openPreferences()));
        const note = text(ctx.settings.get_string('note'), 'forma-note');
        note.clutter_text.line_wrap = true;
        note.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        note.height = c.height - c.padding * 2 - 42;
        note.y_align = Clutter.ActorAlign.START;
        box.add_child(note);
        ctx.updates.push(() => {note.text = ctx.settings.get_string('note');}); return;
    }
    if (id === 'system') {
        const header = row();
        header.add_child(text('System', 'forma-kicker')); header.add_child(spacer());
        const uptime = text('', 'forma-small'); header.add_child(uptime); box.add_child(header);
        const metrics = row(20); box.add_child(metrics);
        const tracks = [];
        for (const name of ['CPU', 'RAM']) {
            const item = column(7); metrics.add_child(item);
            const top = row(); top.add_child(text(name, 'forma-small')); top.add_child(spacer());
            const value = text('—', 'forma-small'); top.add_child(value); item.add_child(top);
            const track = new St.Widget({height: 7, style: `border-radius: 4px; background-color: ${rgba(c.accent, 13)};`});
            const fill = new St.Widget({height: 7, style: `border-radius: 4px; background-color: ${c.accent};`});
            track.add_child(fill); item.add_child(track); tracks.push({value, fill});
        }
        let previous = null, tick = 0;
        const read = file => {const [, bytes] = GLib.file_get_contents(file); return new TextDecoder().decode(bytes);};
        const update = () => {
            if (tick++ % 3) return;
            try {
                const cpu = read('/proc/stat').split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number);
                const total = cpu.reduce((a, b) => a + b, 0), idle = cpu[3] + cpu[4];
                const mem = read('/proc/meminfo');
                const all = Number(mem.match(/MemTotal:\s+(\d+)/)[1]), available = Number(mem.match(/MemAvailable:\s+(\d+)/)[1]);
                const usage = previous && total > previous.total ? Math.round(100 * (1 - (idle - previous.idle) / (total - previous.total))) : 0;
                previous = {total, idle};
                [usage, Math.round((all - available) / all * 100)].forEach((n, i) => {
                    const value = Math.max(0, Math.min(100, n)); tracks[i].value.text = `${value}%`;
                    tracks[i].fill.width = Math.max(1, (c.width - c.padding * 2 - 20) / 2 * value / 100);
                });
                const hours = Math.floor(Number(read('/proc/uptime').split(' ')[0]) / 3600);
                uptime.text = `↑ ${hours}h uptime`;
            } catch {uptime.text = 'Unavailable';}
        };
        update(); ctx.updates.push(update);
    }
}
