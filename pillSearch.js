// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {rgba} from './model.js';
import {quickActions} from './quickActions.js';
import {readText} from './fileIO.js';

const FILES_APP = 'org.gnome.Nautilus';

function callFiles(method, parameters, cancellable = null) {
    return new Promise((resolve, reject) => {
        Gio.DBus.session.call(FILES_APP, '/org/gnome/Nautilus/SearchProvider',
            'org.gnome.Shell.SearchProvider2', method, parameters, null,
            Gio.DBusCallFlags.NONE, 5000, cancellable, (connection, result) => {
                try {
                    resolve(connection.call_finish(result).deepUnpack());
                } catch (error) {
                    reject(error);
                }
            });
    });
}

async function places(cancellable) {
    const items = new Map();
    function add(file, name, icon) {
        const uri = file.get_uri();
        if (!items.has(uri))
            items.set(uri, {name: name || file.get_basename(), icon, uri, detail: file.get_parse_name()});
    }
    const folder = Gio.ThemedIcon.new('folder-symbolic');
    add(Gio.File.new_for_path(GLib.get_home_dir()), 'Home', Gio.ThemedIcon.new('user-home-symbolic'));
    for (let i = 0; i < GLib.UserDirectory.N_DIRECTORIES; i++) {
        const path = GLib.get_user_special_dir(i);
        if (path) add(Gio.File.new_for_path(path), null, folder);
    }
    for (const mount of Gio.VolumeMonitor.get().get_mounts())
        add(mount.get_root(), mount.get_name(), mount.get_symbolic_icon());
    for (const version of ['gtk-3.0', 'gtk-4.0']) {
        const path = GLib.build_filenamev([GLib.get_user_config_dir(), version, 'bookmarks']);
        try {
            const contents = await readText(path, cancellable);
            if (contents === null) continue;
            for (const line of contents.split('\n')) {
                const [uri, ...name] = line.trim().split(' ');
                if (GLib.uri_parse_scheme(uri)) add(Gio.File.new_for_uri(uri), name.join(' '), folder);
            }
        } catch { /* Bookmarks may be replaced while the file is being read. */ }
    }
    return [...items.values()];
}

export class PillSearch {
    constructor(entry, layer, palette, canOpen, owner, compact) {
        this.owner = owner;
        this.compact = compact;
        this.entry = entry;
        this.palette = palette;
        this.canOpen = canOpen;
        this.popup = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, visible: false,
            reactive: true, style_class: 'forma-results'});
        if (palette) this.setPalette(palette);
        this.fileSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.search-providers'});
        this.files = [];
        layer.add_child(this.popup);
        const input = entry.clutter_text;
        this.apps = [];
        this.places = [];
        this.inputSignals = [];
        const connect = (signal, callback) => this.inputSignals.push(input.connect(signal, callback));
        connect('key-focus-in', () => {
            this.apps = Shell.AppSystem.get_default().get_installed().filter(info => info.should_show())
                .map(info => ({name: info.get_display_name(), detail: 'Application', icon: info.get_icon(),
                    app: info, keywords: (info.get_keywords() ?? []).join(' ')}));
            this.placesCancel?.cancel();
            const cancel = new Gio.Cancellable();
            this.placesCancel = cancel;
            places(cancel).then(items => {
                if (this.destroyed || cancel.is_cancelled()) return;
                this.places = items;
                if (input.has_key_focus()) this.update();
            });
            this.update();
        });
        connect('text-changed', () => {
            if (input.has_key_focus()) this.update();
        });
        connect('activate', () => this.activate(this.index));
        connect('key-press-event', (_actor, event) => {
            const key = event.get_key_symbol();
            if (key === Clutter.KEY_Escape) {
                this.dismiss();
                global.stage.set_key_focus(null);
            } else if (this.popup.visible && (key === Clutter.KEY_Up || key === Clutter.KEY_Down)) {
                this.select((this.index + (key === Clutter.KEY_Up ? -1 : 1) + this.rows.length) % this.rows.length);
            } else return Clutter.EVENT_PROPAGATE;
            return Clutter.EVENT_STOP;
        });
        this.focusId = global.stage.connect('notify::key-focus', () => {
            const focus = global.stage.key_focus;
            if (this.popup.visible && (!focus || (!entry.contains(focus) && !this.popup.contains(focus))))
                this.dismiss();
        });
    }

    setPalette(palette) {
        if (this.palette === palette && this.popup.style) return;
        this.palette = palette;
        this.popup.style = 'background-color: ' + rgba(palette.panel, 97) + '; color: ' + palette.foreground +
            '; border: 1px solid ' + rgba(palette.foreground, 15) + ';';
    }

    _cancelFiles() {
        if (this.fileDelay) {
            GLib.source_remove(this.fileDelay);
            this.fileDelay = null;
        }
        this.fileCancel?.cancel();
        this.fileCancel = null;
        this.fileQuery = null;
        this.files = [];
    }

    _searchFiles(query) {
        if (this.fileQuery === query) return;
        this._cancelFiles();
        if (!this.fileSettings || this.fileSettings.get_boolean('disable-external') ||
            this.fileSettings.get_strv('disabled').includes(`${FILES_APP}.desktop`)) return;
        this.fileQuery = query;
        this.fileDelay = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 180, () => {
            this.fileDelay = null;
            const cancel = new Gio.Cancellable();
            this.fileCancel = cancel;
            this._loadFiles(query.split(/\s+/), cancel);
            return GLib.SOURCE_REMOVE;
        });
    }

    async _loadFiles(terms, cancel) {
        try {
            const [ids] = await callFiles('GetInitialResultSet', new GLib.Variant('(as)', [terms]), cancel);
            if (!ids.length || cancel.is_cancelled()) return;
            const [results] = await callFiles('GetResultMetas', new GLib.Variant('(as)', [ids.slice(0, 4)]), cancel);
            if (cancel.is_cancelled()) return;
            this.files = results.map(result => ({
                name: result.name.deepUnpack(), file: result.id.deepUnpack(),
                icon: Gio.ThemedIcon.new('text-x-generic-symbolic'), detail: 'File',
            }));
            if (this.entry.clutter_text.has_key_focus()) this.update();
        } catch {
            // File results can be unavailable while the Files provider is starting.
        }
    }

    update() {
        const input = this.entry.get_text().trim();
        const query = input.toLocaleLowerCase();
        this.popup.destroy_all_children();
        this.popup.hide();
        if (this.dismissing || !this.canOpen()) {
            this._cancelFiles();
            return;
        }
        const commands = quickActions(this.owner, input, this.compact);
        if (!query || /^remind(?:\s|$)/i.test(input)) {
            this._cancelFiles();
            this._render(commands);
            return;
        }
        this._searchFiles(query);
        const matches = [...this.places, ...this.apps].map(item => {
            const name = item.name.toLocaleLowerCase();
            const extra = (item.keywords ?? item.detail).toLocaleLowerCase();
            const rank = name === query ? 0 : name.startsWith(query) ? 1 :
                name.includes(query) ? 2 : extra.includes(query) ? 3 : 4;
            return {item, rank};
        }).filter(hit => hit.rank < 4).sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name));
        const exact = ['focus', 'music', 'performance', 'plan', 'spaces', 'forma'].includes(query);
        const results = matches.slice(0, 5).map(hit => hit.item);
        this.items = exact ? [...commands, ...results] : [...results, ...commands];
        this.items.push(...this.files);
        this.items.push({name: 'Search in GNOME', icon: Gio.ThemedIcon.new('system-search-symbolic')});
        this._render(this.items);
    }

    _render(items) {
        this.items = items;
        this.rows = this.items.map((item, index) => {
            const row = new St.BoxLayout({style: 'spacing: 10px;', width: Math.max(1, this.popup.width - 44)});
            row.add_child(new St.Icon({gicon: item.icon ?? Gio.ThemedIcon.new('application-x-executable-symbolic'), icon_size: 20}));
            const label = new St.Label({text: item.name, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
            label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            row.add_child(label);
            if (item.detail)
                row.add_child(new St.Label({text: 'run' in item ? item.detail : item.app ? 'App' : item.file ? 'File' : 'Place',
                    opacity: 165, y_align: Clutter.ActorAlign.CENTER}));
            const button = new St.Button({child: row, style_class: 'forma-result', x_expand: true, track_hover: true,
                x_align: Clutter.ActorAlign.FILL});
            button.connect('clicked', () => this.activate(index));
            button.connect('notify::hover', () => { if (button.hover) this.select(index); });
            this.popup.add_child(button);
            return button;
        });
        this.select(0);
        this.popup.show();
    }

    select(index) {
        this.index = index;
        this.rows.forEach((button, i) => {
            button.style = i === index ? 'background-color: ' + rgba(this.palette.accent, 20) + ';' : '';
        });
    }

    activate(index) {
        if (!this.popup.visible || !this.canOpen()) return;
        const item = this.items[index];
        const query = this.entry.get_text().trim();
        if (item.template) {
            this.entry.grab_key_focus();
            this.entry.set_text(item.template);
            this.entry.clutter_text.set_cursor_position(-1);
            return;
        }
        if ('run' in item && !item.run) return;
        this.dismiss();
        global.stage.set_key_focus(null);
        try {
            if (item.run) {
                item.run();
            } else if (item.app) {
                item.app.launch([], global.create_app_launch_context(0, -1));
            } else if (item.file) {
                callFiles('ActivateResult', new GLib.Variant('(sasu)',
                    [item.file, query.split(/\s+/), global.get_current_time()]))
                    .catch(error => Main.notifyError('Could not open file', error.message));
            } else if (item.uri) {
                Gio.AppInfo.launch_default_for_uri_async(item.uri, global.create_app_launch_context(0, -1), null,
                    (_source, result) => {
                        try { Gio.AppInfo.launch_default_for_uri_finish(result); }
                        catch (error) { Main.notifyError('Could not open location', error.message); }
                    });
            } else {
                Main.overview.show();
                Main.overview.searchEntry.set_text(query);
                Main.overview.searchEntry.grab_key_focus();
                Main.overview.searchEntry.clutter_text.set_cursor_position(-1);
            }
        } catch (error) { Main.notifyError('Could not open result', error.message); }
    }

    dismiss() {
        this._cancelFiles();
        this.popup.hide();
        this.placesCancel?.cancel();
        this.dismissing = true;
        if (this.entry.get_text()) this.entry.set_text('');
        this.dismissing = false;
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this._cancelFiles();
        this.placesCancel?.cancel();
        this.placesCancel = null;
        for (const signal of this.inputSignals) this.entry.clutter_text.disconnect(signal);
        this.inputSignals = [];
        global.stage.disconnect(this.focusId);
        this.focusId = null;
        this.popup.destroy();
        this.popup = null;
        this.owner = null;
        this.entry = null;
        this.apps = [];
        this.places = [];
        this.items = [];
        this.rows = [];
    }
}
