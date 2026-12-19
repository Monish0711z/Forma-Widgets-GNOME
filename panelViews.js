// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {weatherArt, robotArt, drawing, ink} from './art.js';
import {landscape} from './landscape.js';
import {condition} from './weather.js';
import {readReminders} from './pillModel.js';
import {column, row, text, button, renderFocus} from './views.js';
import {rgba} from './model.js';

// Compact dashboard faces are presentation-only; saved desktop sizes are kept.
export function renderDashboard(id, box, c, ctx) {
    if (id === 'weather') {
        const cache = ctx.weather.data, current = cache?.data.current;
        const desc = current ? condition(current.weather_code, Boolean(current.is_day)) : {kind: 'cloud', text: 'Connecting…'};
        const wide = c.width >= 540;
        if (current) {
            const scene = landscape(c, current, desc.kind);
            box.get_parent().insert_child_below(scene, box);
        }
        const line = row(4);
        line.y_expand = true;
        line.y_align = Clutter.ActorAlign.CENTER;
        const values = column(3);
        values.x_expand = false;
        const city = text(cache?.city ?? ctx.settings.get_string('weather-city'), 'forma-kicker');
        city.width = wide ? 150 : 128;
        values.add_child(city);
        const reading = row(6);
        const art = weatherArt(desc.kind, c.accent, 39);
        art.x_expand = art.y_expand = false;
        art.y_align = Clutter.ActorAlign.CENTER;
        reading.add_child(art);
        reading.add_child(text(current ? `${Math.round(current.temperature_2m)}°` : '—°', 'forma-dashboard-temperature'));
        values.add_child(reading);
        const status = ctx.weather.status;
        values.add_child(text(status === 'stale' ? 'Saved weather' : status === 'offline' ? 'Retry weather' : desc.text, 'forma-small'));
        const refresh = new St.Button({child: values, can_focus: true, accessible_name: 'Refresh weather',
            style_class: 'forma-weather-refresh'});
        refresh.connect('clicked', () => ctx.weather.refresh());
        line.add_child(refresh);
        line.add_child(new St.Widget({x_expand: true}));
        if (wide && cache?.data.daily)
            addForecast(line, cache.data.daily, c, false);
        box.add_child(line);
        return true;
    }
    if (id === 'clock') {
        // Keep the large time legible even with the narrow four-tile arrangement.
        const size = Math.min(68, Math.floor((c.width - 32) * 0.68), Math.floor(c.height * 0.22));
        const hour = text(''), minute = text(''), day = text('', 'forma-kicker');
        hour.style = minute.style = `font-size: ${size}px; font-weight: 600; letter-spacing: -2px;`;
        box.style += ` background-color: ${c.accent}; color: ${c.background}; border-radius: 20px;`;
        let elapsed = -1;
        const ticks = drawing(Math.min(c.width - 40, 94), 18, (cr, w, h) => {
            const gap = w / 15;
            for (let i = 0; i < 15; i++) {
                const height = i % 5 ? 6 : 14;
                ink(cr, c.background, i * 4 <= elapsed ? 1 : 0.28);
                cr.rectangle((i + 0.5) * gap - 1, (h - height) / 2, 2, height);
                cr.fill();
            }
        });
        ticks.accessible_name = 'Minutes past the hour';
        box.add_child(new St.Widget({y_expand: true}));
        for (const child of [hour, ticks, minute, day]) {
            child.x_expand = child.y_expand = false;
            child.x_align = Clutter.ActorAlign.CENTER;
            box.add_child(child);
        }
        box.add_child(new St.Widget({y_expand: true}));
        const update = () => {
            const now = GLib.DateTime.new_now_local();
            hour.text = now.format(ctx.settings.get_boolean('use-24h') ? '%H' : '%I');
            minute.text = now.format('%M');
            day.text = now.format('%a, %e');
            if (elapsed !== now.get_minute()) {
                elapsed = now.get_minute();
                ticks.queue_repaint();
            }
        };
        update();
        ctx.updates.push(update);
        return true;
    }
    if (id === 'avatar') {
        const line = row(12);
        const robot = robotArt({...c, width: 112, height: 120}, {animate: false, happyUntil: 0});
        robot.width = 112; robot.height = 120; robot.x_expand = false; robot.y_expand = false;
        line.add_child(robot);
        const info = column(8); info.y_align = Clutter.ActorAlign.CENTER;
        info.add_child(text(GLib.get_os_info('NAME') ?? 'Linux', 'forma-body'));
        info.add_child(text('GNOME · Forma', 'forma-small'));
        const uptime = text('', 'forma-small'); info.add_child(uptime); line.add_child(info); box.add_child(line);
        const update = () => {
            const seconds = ctx.owner._performance.state.uptime;
            const minutes = Number.isFinite(seconds) ? Math.floor(seconds / 60) : null;
            uptime.text = minutes === null ? 'Your desktop companion' : `Up ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
        };
        update(); ctx.updates.push(update); return true;
    }
    if (id === 'system') {
        box.add_child(text('System', 'forma-kicker'));
        const tracks=[];
        for(const name of ['CPU','RAM']) {
            const title=text(name,'forma-small');title.x_align=Clutter.ActorAlign.CENTER;box.add_child(title);
            const host=new St.Widget({width:68,height:68,x_align:Clutter.ActorAlign.CENTER,layout_manager:new Clutter.BinLayout()});
            const state={value:null};
            const ring=drawing(68,68,(cr,w,h)=>{const r=Math.min(w,h)*0.4;cr.setLineWidth(5);ink(cr,c.accent,0.13);cr.arc(w/2,h/2,r,0,Math.PI*2);cr.stroke();
                if(state.value!==null){ink(cr,c.accent);cr.arc(w/2,h/2,r,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.max(0.001,state.value)/100);cr.stroke();}});
            host.add_child(ring);const value=text('—','forma-small');value.x_align=value.y_align=Clutter.ActorAlign.CENTER;host.add_child(value);box.add_child(host);tracks.push({state,value,ring});
        }
        const update = () => {
            const metrics = ctx.owner._performance.state;
            [metrics.cpu?.usage ?? null, metrics.memory?.percent ?? null].forEach((value, i) => {
                tracks[i].state.value = value;
                tracks[i].value.text = value === null ? '—' : `${Math.round(value)}%`;
                tracks[i].ring.queue_repaint();
            });
        };
        update();ctx.updates.push(update);return true;
    }
    return false;
}

function addForecast(parent, daily, c, vertical) {
    for (const [i, day] of (daily.time ?? []).slice(0, 3).entries()) {
        const high = daily.temperature_2m_max?.[i], low = daily.temperature_2m_min?.[i];
        const code = daily.weather_code?.[i];
        const date = GLib.DateTime.new_from_iso8601(day + 'T12:00:00Z', null);
        if (!date || ![high, low, code].every(Number.isFinite)) continue;
        const forecast = vertical ? row() : column(2);
        forecast.x_expand = vertical;
        forecast.style = `spacing: ${vertical ? 8 : 5}px; padding: ${vertical ? 7 : 9}px 10px;
            border-radius: 15px; background-color: ${rgba(c.accent, 9)};`;
        const icon = weatherArt(condition(code).kind, c.accent, 24);
        icon.x_expand = icon.y_expand = false;
        icon.accessible_name = condition(code).text;
        const label = text(i ? date.format('%a') : 'Today', 'forma-small');
        label.x_expand = vertical;
        const range = text(Math.round(high) + '°  ' + Math.round(low) + '°', 'forma-small');
        for (const child of vertical ? [icon, label, range] : [label, icon, range]) {
            if (!vertical) child.x_align = Clutter.ActorAlign.CENTER;
            forecast.add_child(child);
        }
        parent.add_child(forecast);
    }
}

// The same slot becomes a player as soon as MPRIS has a track.
export function renderAgenda(box, c, owner, updates) {
    const settings = owner._settings;
    const hasFocus = owner._cards.some(card => card._formaId === 'focus' && card._formaContext.inPanel);
    const daily = owner._weather.data?.data.daily;
    const narrowWeather = owner._panelLayout.dashboard.weather?.width < 540;
    const forecast = hasFocus && narrowWeather && daily?.time?.length;
    if (!hasFocus) {
        renderFocus(box, c, {settings, updates}, true);
    } else if (forecast) {
        box.add_child(text('Forecast', 'forma-kicker'));
        addForecast(box, daily, c, true);
    }

    const header = row();
    header.add_child(text('Reminders', 'forma-kicker'));
    header.add_child(new St.Widget({x_expand: true}));
    const edit = button('+', c, () => owner.openPreferences());
    edit.accessible_name = 'Manage reminders in Forma Studio';
    header.add_child(edit);
    box.add_child(header);
    const list = column(8);
    box.add_child(list);
    let previous;
    const update = () => {
        const now = Date.now() / 1000;
        const reminders = readReminders(settings.get_string('reminders'))
            .filter(item => item.due >= now - 900).slice(0, hasFocus && !forecast ? 5 : 2);
        const use24h = settings.get_boolean('use-24h');
        const key = JSON.stringify([reminders, use24h]);
        if (key === previous) return;
        previous = key;
        list.destroy_all_children();
        if (!reminders.length)
            list.add_child(text('No upcoming reminders', 'forma-small'));
        for (const item of reminders) {
            const date = GLib.DateTime.new_from_unix_local(item.due);
            const when = text(date.format(use24h ? '%e %b  ·  %H:%M' : '%e %b  ·  %I:%M %p'), 'forma-small');
            when.style = 'color: ' + c.accent + ';';
            const entry = column(2);
            entry.add_child(when);
            const title = text(item.title, 'forma-kicker');
            title.width = c.width - 2 * c.padding - 4;
            entry.add_child(title);
            list.add_child(entry);
        }
    };
    update();
    updates.push(update);
}
