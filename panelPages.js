// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {rgba} from './model.js';
import {addReminder} from './quickActions.js';
import {readReminders} from './pillModel.js';
import {column, row, text, button, renderFocus} from './views.js';
import {landscape} from './landscape.js';
import {condition} from './weather.js';
import {roundGlass} from './glass.js';

const spacer = () => new St.Widget({x_expand: true});
const center = Clutter.ActorAlign.CENTER;

function tile(c, width, height = -1) {
    const box = column();
    box.x_expand = false;
    box.set_size(width, height);
    box.style = `spacing: 12px; padding: 18px; border-radius: 20px;
        background-color: ${rgba(c.background, c.tileOpacity)};
        border: 1px solid ${rgba(c.foreground, 7)};`;
    return box;
}

function title(label) {
    const actor = text(label);
    actor.style = 'font-size: 20px; font-weight: 600;';
    return actor;
}

function header(name, right) {
    const line = row();
    line.add_child(title(name));
    line.add_child(spacer());
    line.add_child(right);
    return line;
}

export function renderPlan(panel) {
    const {owner, palette: c, contentWidth: width} = panel;
    const settings = owner._settings;
    const narrow = width < 610;
    const layout = narrow ? column(12) : row(12);
    panel.box.add_child(layout);
    const side = narrow ? width : Math.round(width * 0.34);
    const left = column(12);
    left.x_expand = false;
    left.width = side;
    layout.add_child(left);
    const current = owner._weather.data?.data.current;
    const scene = landscape({...c, width: side, height: 146}, current,
        current ? condition(current.weather_code, current.is_day).kind : 'sun');
    scene.y_expand = false;
    roundGlass(scene, 20);
    const hero = new St.Widget({height: 146, clip_to_allocation: true, layout_manager: new Clutter.BinLayout()});
    hero.add_child(scene);
    const date = column(0);
    date.style = 'padding: 18px;';
    date.y_align = center;
    const weekday = text('', 'forma-kicker');
    const day = text('');
    day.style = 'font-weight: 600; font-size: 48px;';
    const month = text('', 'forma-body');
    for (const part of [weekday, day, month]) date.add_child(part);
    hero.add_child(date);
    left.add_child(hero);
    const focus = tile(c, side, 298);
    renderFocus(focus, c, {settings, updates: owner._updates}, true);
    left.add_child(focus);

    const list = tile(c, narrow ? width : width - side - 12);
    list.style += ' min-height: 418px;';
    layout.add_child(list);
    const today = text('', 'forma-kicker');
    today.style = 'color: ' + c.accent + ';';
    list.add_child(header('Reminders', today));
    const actions = row();
    for (const [label, minutes] of [['Stretch', 20], ['Drink water', 60]]) {
        const add = button('+ ' + label + ' · ' + minutes + 'm', c, () =>
            addReminder(settings, {title: label, minutes}));
        actions.add_child(add);
    }
    actions.add_child(spacer());
    actions.add_child(button('Studio', c, () => owner.openPreferences()));
    list.add_child(actions);
    const rows = column(6);
    list.add_child(rows);
    let previous;
    function change(id, snooze) {
        const entries = readReminders(settings.get_string('reminders'));
        const item = entries.find(entry => entry.id === id);
        if (!item) return;
        if (snooze) item.due = Math.max(item.due, Math.floor(Date.now() / 1000)) + 600;
        settings.set_string('reminders', JSON.stringify(snooze ? entries : entries.filter(entry => entry.id !== id)));
    }
    function refresh() {
        const now = GLib.DateTime.new_now_local();
        weekday.text = now.format('%A');
        day.text = now.format('%d');
        month.text = now.format('%B');
        today.text = now.format(settings.get_boolean('use-24h') ? '%H:%M' : '%I:%M %p');
        const raw = settings.get_string('reminders');
        const use24 = settings.get_boolean('use-24h');
        const key = raw + use24 + now.format('%F %H:%M');
        if (previous === key) return;
        previous = key;
        rows.destroy_all_children();
        const entries = readReminders(raw);
        if (!entries.length) {
            const empty = column(10);
            empty.style = 'spacing: 10px; padding-top: 76px;';
            empty.add_child(new St.Icon({icon_name: 'alarm-symbolic', icon_size: 36, style: 'color: ' + c.accent + ';'}));
            for (const label of [title('All caught up'), text('Try “remind 15m Call home” in the pill.', 'forma-small')]) {
                label.x_align = center;
                empty.add_child(label);
            }
            rows.add_child(empty);
        }
        for (const entry of entries) {
            const due = GLib.DateTime.new_from_unix_local(entry.due);
            const line = row();
            line.style = `padding: 10px 12px; spacing: 8px; border-radius: 16px; background-color: ${rgba(c.accent, 9)};`;
            const info = column(3);
            const name = text(entry.title, 'forma-body');
            name.width = Math.max(80, list.width - 212);
            info.add_child(name);
            const date = due.format(use24 ? '%e %b · %H:%M' : '%e %b · %I:%M %p');
            const when = text((entry.due <= now.to_unix() ? 'Due · ' : '') + date, 'forma-small');
            when.style = 'color: ' + c.accent + ';';
            info.add_child(when);
            line.add_child(info);
            for (const [label, snooze] of [['+10m', true], ['Done', false]]) {
                const control = button(label, c, () => change(entry.id, snooze), !snooze);
                control.accessible_name = (snooze ? 'Postpone 10 minutes: ' : 'Complete: ') + entry.title;
                control.y_align = center;
                line.add_child(control);
            }
            rows.add_child(line);
        }
    }
    refresh();
    settings.connectObject('changed::reminders', refresh, rows);
    owner._updates.push(refresh);
}

// Represent windows by app icon and geometry only. Never copy window contents.
export function renderSpaces(panel) {
    const {owner, palette: c, contentWidth: width} = panel;
    const manager = global.workspace_manager;
    const tracker = Shell.WindowTracker.get_default();
    const shortcuts = row();
    shortcuts.x_expand = false;
    for (const [name, apps] of [['Overview', false], ['Apps', true]]) {
        shortcuts.add_child(button(name, c, () => {
            panel.setOpen(false, false);
            if (apps) Main.overview.showApps();
            else Main.overview.show();
        }, apps));
    }
    panel.box.add_child(header('Workspaces', shortcuts));
    const grid = column(12);
    panel.box.add_child(grid);
    const columns = width >= 620 ? 2 : 1;
    const size = Math.floor((width - 12 * (columns - 1)) / columns);
    let previous;
    function refresh() {
        if (!owner._panelOpen || !panel.actor.mapped) return;
        const active = manager.get_active_workspace_index();
        const spaces = Array.from({length: manager.n_workspaces}, (_, i) => {
            const workspace = manager.get_workspace_by_index(i);
            const windows = workspace.list_windows().filter(win => !win.skip_taskbar);
            return {workspace, windows};
        });
        const key = JSON.stringify([active, spaces.map(({windows}) => windows.map(win => {
            const rect = win.get_frame_rect();
            return [win.get_stable_sequence(), win.minimized, rect.x, rect.y, rect.width, rect.height];
        }))]);
        if (key === previous) return;
        previous = key;
        grid.destroy_all_children();
        let line;
        spaces.forEach(({workspace, windows}, i) => {
            if (i % columns === 0) {
                line = row(12);
                grid.add_child(line);
            }
            const card = tile(c, size);
            line.add_child(card);
            const name = 'Workspace ' + (i + 1);
            const activate = button(i === active ? 'Current' : 'Switch', c, () => {
                panel.setOpen(false, false);
                workspace.activate(global.get_current_time());
            }, i === active);
            activate.accessible_name = name;
            card.add_child(header(name, activate));
            const preview = new St.Widget({width: size - 38, height: 105, clip_to_allocation: true,
                layout_manager: new Clutter.FixedLayout(),
                style: `border-radius: 14px; background-color: ${rgba(c.accent, i === active ? 19 : 8)};`});
            roundGlass(preview, 14);
            const open = new St.Button({child: preview, can_focus: true, accessible_name: 'Open ' + name});
            open.connect('clicked', () => activate.emit('clicked', 1));
            card.add_child(open);
            const monitor = Main.layoutManager.primaryMonitor;
            for (const win of windows) {
                if (win.minimized || win.get_monitor() !== Main.layoutManager.primaryIndex) continue;
                const rect = win.get_frame_rect();
                const sx = (size - 58) / monitor.width, sy = 85 / monitor.height;
                const mini = new St.Bin({x: 10 + (rect.x - monitor.x) * sx, y: 10 + (rect.y - monitor.y) * sy,
                    width: Math.max(28, rect.width * sx), height: Math.max(28, rect.height * sy),
                    style: `border: 1px solid ${rgba(c.accent, 66)}; background-color: ${rgba(c.panel, 86)}; border-radius: 8px;`});
                const app = tracker.get_window_app(win);
                if (app) mini.set_child(app.create_icon_texture(20));
                preview.add_child(mini);
            }
            if (!preview.get_n_children()) {
                const label = text(windows.length ? 'No visible windows here' : 'Empty workspace', 'forma-small');
                preview.add_child(new St.Bin({width: size - 38, height: 105, child: label}));
                label.x_align = center;
            }
            for (const win of windows) {
                const app = tracker.get_window_app(win);
                const item = row(10);
                if (app) item.add_child(app.create_icon_texture(22));
                item.add_child(text(app?.get_name() ?? 'Window', 'forma-kicker'));
                item.add_child(spacer());
                item.add_child(text(win.minimized ? 'Minimized' : 'Open', 'forma-small'));
                const launch = new St.Button({child: item, can_focus: true, style_class: 'forma-result',
                    x_align: Clutter.ActorAlign.FILL});
                launch._formaWindow = win;
                launch.connect('clicked', () => {
                    if (!win.get_compositor_private()) return;
                    panel.setOpen(false, false);
                    Main.activateWindow(win);
                });
                card.add_child(launch);
            }
        });
    }
    owner._updates.push(refresh);
    panel.actor.connect('notify::mapped', refresh);
    refresh();
}


export function renderNotifications(panel) {
    const {owner, palette, contentWidth} = panel;
    const area = tile(palette, contentWidth);
    panel.box.add_child(area);
    const clear = button('Clear all', palette, () => {
        for (const source of Main.messageTray.getSources()) {
            for (const notification of [...source.notifications]) {
                if (!notification.resident) notification.destroy();
            }
        }
        refresh();
    });
    area.add_child(header('Notifications', clear));
    const list = column(8);
    area.add_child(list);
    let signature = '';
    const refresh = () => {
        if (!panel.actor.mapped || !owner._panelOpen) return;
        const entries = Main.messageTray.getSources().flatMap(source =>
            source.notifications.map(notification => ({source, notification})));
        entries.sort((a, b) => b.notification.datetime.compare(a.notification.datetime));
        const next = JSON.stringify(entries.map(({source, notification}) =>
            [source.title, notification.title, notification.body, notification.datetime.to_unix(), notification.resident]));
        if (signature === next) return;
        signature = next;
        list.destroy_all_children();
        clear.reactive = clear.can_focus = entries.some(({notification}) => !notification.resident);
        clear.opacity = clear.reactive ? 255 : 100;
        if (!entries.length) list.add_child(text('No notifications', 'forma-small'));
        for (const {source, notification} of entries) {
            const details = column(3);
            details.add_child(text(source.title, 'forma-kicker'));
            details.add_child(text(notification.title, 'forma-body'));
            if (notification.body) {
                const body = text(notification.body, 'forma-small');
                body.clutter_text.line_wrap = true;
                details.add_child(body);
            }
            const open = new St.Button({child: details, x_expand: true, can_focus: true,
                style_class: 'forma-status-notification',
                style: `background-color: ${rgba(palette.accent, 9)};`});
            open.connect('clicked', () => {
                if (source.notifications.includes(notification)) notification.activate();
                panel.setOpen(false);
            });
            const line = row(8);
            line.add_child(open);
            if (!notification.resident) {
                const dismiss = button('×', palette, () => {
                    if (source.notifications.includes(notification)) notification.destroy();
                    signature = '';
                    refresh();
                });
                dismiss.accessible_name = `Dismiss ${notification.title}`;
                line.add_child(dismiss);
            }
            list.add_child(line);
        }
    };
    owner._updates.push(refresh);
    panel.actor.connect('notify::mapped', refresh);
    refresh();
}
