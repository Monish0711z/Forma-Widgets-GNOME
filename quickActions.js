// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {parseQuickReminder, readReminders, toggleFocus} from './pillModel.js';

function action(name, icon, detail, run) {
    return {name, icon: Gio.ThemedIcon.new(icon + '-symbolic'), detail, run};
}

export function addReminder(settings, reminder) {
    const entries = readReminders(settings.get_string('reminders'));
    if (entries.length >= 50) {
        Main.notify('Reminder list full', 'Complete a reminder in Forma Studio first.');
        return;
    }
    const due = Math.floor(Date.now() / 1000) + reminder.minutes * 60;
    entries.push({id: GLib.uuid_string_random(), title: reminder.title, due});
    if (settings.set_string('reminders', JSON.stringify(entries)))
        Main.notify('Reminder saved', 'In ' + reminder.minutes + ' min');
    else
        Main.notifyError('Could not save reminder', 'Check your GNOME settings.');
}

export function quickActions(owner, input, compact) {
    const settings = owner._settings;
    const query = input.toLowerCase();
    const items = [];
    if (/^remind(?:\s|$)/i.test(input)) {
        const reminder = parseQuickReminder(input);
        if (reminder)
            return [action(reminder.title, 'alarm', 'In ' + reminder.minutes + ' min',
                () => addReminder(settings, reminder))];
        return [action('remind 20m Stretch', 'alarm', 'Example', null)];
    }
    if (!query || 'focus'.startsWith(query)) {
        const end = Number(settings.get_int64('focus-end'));
        const running = end > Date.now() / 1000;
        const total = settings.get_int('focus-minutes') * 60;
        const left = running ? end - Date.now() / 1000 : settings.get_int('focus-left') || total;
        const name = running ? 'Pause focus' : left < total ? 'Resume focus' : 'Start focus';
        items.push(action(name, 'preferences-system-time', Math.ceil(left / 60) + ' min',
            () => toggleFocus(settings)));
    }
    if (!query || 'remind'.startsWith(query))
        items.push({...action('Set a reminder', 'alarm', 'remind 20m …', null), template: 'remind 20m '});
    const media = owner._media.state;
    if (media?.canToggle && (!query || 'music'.startsWith(query))) {
        const playing = media.status === 'Playing';
        items.push(action(media.title, playing ? 'media-playback-pause' : 'media-playback-start',
            playing ? 'Pause' : 'Play', () => owner._media.command('PlayPause')));
    }
    if (compact) {
        for (const [id, label, icon] of [['plan', 'Plan', 'x-office-calendar'],
            ['spaces', 'Spaces', 'view-dual'], ['performance', 'Performance', 'computer']]) {
            if (query && !id.startsWith(query)) continue;
            items.push(action(label, icon, 'Panel', () => {
                if (owner._panel.viewTab === id) owner._panel.setOpen(true);
                else owner._panel.selectTab(id);
            }));
        }
    }
    if (!query || 'forma'.startsWith(query))
        items.push(action('Forma Studio', 'preferences-system', 'Settings', () => owner.openPreferences()));
    return items;
}
