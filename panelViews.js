// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {weatherArt, robotArt, drawing, ink} from './art.js';
import {condition} from './weather.js';
import {column, row, text, button} from './views.js';
import {rgba} from './model.js';

// Compact dashboard faces are presentation-only; saved desktop sizes are kept.
export function renderDashboard(id, box, c, ctx) {
    if (id === 'weather') {
        const cache = ctx.weather.data, current = cache?.data.current;
        const desc = current ? condition(current.weather_code, Boolean(current.is_day)) : {kind: 'cloud', text: 'Connecting…'};
        const header = row();
        header.add_child(text(cache?.city ?? ctx.settings.get_string('weather-city'), 'forma-kicker'));
        header.add_child(new St.Widget({x_expand: true}));
        header.add_child(button('↻', c, () => ctx.weather.refresh())); box.add_child(header);
        const line = row(14);
        const art = weatherArt(desc.kind, c.accent, 62); art.x_expand = false; art.y_expand = false;
        line.add_child(art);
        const values = column(2);
        values.add_child(text(current ? `${Math.round(current.temperature_2m)}°` : '—°', 'forma-dashboard-temperature'));
        values.add_child(text(ctx.weather.status === 'stale' ? 'Offline · saved weather' : desc.text, 'forma-small'));
        line.add_child(values); box.add_child(line); return true;
    }
    if (id === 'clock') {
        const hour = text('', 'forma-dashboard-hour'), dots = drawing(28, 6, (cr, width, height) => {
            ink(cr, c.accent);
            for (const offset of [-8, 0, 8]) {
                cr.arc(width / 2 + offset, height / 2, 2, 0, Math.PI * 2);
                cr.fill();
            }
        });
        const minute = text('', 'forma-dashboard-hour'), day = text('', 'forma-small');
        const spacer = () => new St.Widget({y_expand: true});
        dots.x_expand = false;
        dots.y_expand = false;
        box.add_child(spacer());
        for (const label of [hour, dots, minute, day]) {label.x_align = Clutter.ActorAlign.CENTER; box.add_child(label);}
        box.add_child(spacer());

        const update = () => {const now = GLib.DateTime.new_now_local(); hour.text = now.format(ctx.settings.get_boolean('use-24h') ? '%H' : '%I');
            minute.text = now.format('%M'); day.text = now.format('%a, %e');};
        update(); ctx.updates.push(update); return true;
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
        const update = () => {try {const [, bytes] = GLib.file_get_contents('/proc/uptime');
            const minutes = Math.floor(Number(new TextDecoder().decode(bytes).split(' ')[0]) / 60);
            uptime.text = `Up ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
        } catch {uptime.text = 'Your desktop companion';}};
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
        let previous=null;
        const update=()=>{try {const read=path=>{const [,bytes]=GLib.file_get_contents(path);return new TextDecoder().decode(bytes);};
            const cpu=read('/proc/stat').split('\n')[0].trim().split(/\s+/).slice(1,9).map(Number),total=cpu.reduce((a,b)=>a+b,0),idle=cpu[3]+cpu[4];
            const memory=read('/proc/meminfo'),all=Number(memory.match(/MemTotal:\s+(\d+)/)[1]),available=Number(memory.match(/MemAvailable:\s+(\d+)/)[1]);
            const usage=previous&&total>previous.total?Math.max(0,Math.min(100,100*(1-(idle-previous.idle)/(total-previous.total)))):null;previous={total,idle};
            [usage,100*(all-available)/all].forEach((n,i)=>{tracks[i].state.value=n;tracks[i].value.text=n===null?'—':`${Math.round(n)}%`;tracks[i].ring.queue_repaint();});
        }catch{}}
        update();ctx.updates.push(update);return true;
    }
    return false;
}
