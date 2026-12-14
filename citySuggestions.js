// SPDX-License-Identifier: GPL-3.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Soup from 'gi://Soup?version=3.0';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');

export class CitySuggestions {
    constructor(entry, settings, {lookup = null} = {}) {
        this.entry = entry;
        this.settings = settings;
        this.session = new Soup.Session({timeout: 8, user_agent: 'FormaWidgets/26.0'});
        this.lookup = lookup ?? (async (text, cancel) => {
            const message = Soup.Message.new('GET', `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=6&language=en&format=json`);
            const bytes = await this.session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancel);
            if (message.status_code !== 200) throw new Error('City search unavailable');
            return JSON.parse(new TextDecoder().decode(bytes.get_data())).results ?? [];
        });
        this.list = new Gtk.ListBox({selection_mode: Gtk.SelectionMode.NONE});
        this.list.add_css_class('boxed-list');
        this.widget = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, visible: false,
            margin_top: 6, margin_bottom: 6});
        this.widget.append(this.list);
        this.changed = entry.connect('changed', () => this._queue());
        this.apply = entry.connect('apply', () => this._save(null));
    }

    _clear() {
        while (this.list.get_first_child()) this.list.remove(this.list.get_first_child());
    }

    _status(text) {
        this._clear();
        this.list.append(new Adw.ActionRow({title: text}));
        this.widget.visible = true;
    }

    _cancel() {
        if (this.timer) GLib.source_remove(this.timer);
        this.timer = null;
        this.cancel?.cancel();
    }

    _queue() {
        if (this.saving || this.destroyed) return;
        this._cancel();
        const text = this.entry.text.trim().slice(0, 120);
        this.widget.visible = false;
        if (text.length < 2) return;
        this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 350, () => {
            this.timer = null;
            this._search(text);
            return GLib.SOURCE_REMOVE;
        });
    }

    async _search(text) {
        const cancel = new Gio.Cancellable();
        this.cancel = cancel;
        this._status('Searching cities…');
        try {
            const results = await this.lookup(text, cancel);
            if (cancel.is_cancelled() || this.destroyed || this.entry.text.trim() !== text) return;
            const places = results.filter(place => place.name && Number.isFinite(place.latitude) &&
                Math.abs(place.latitude) <= 90 && Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180).slice(0, 6);
            if (!places.length) { this._status('No cities found. Try a nearby city or add a country.'); return; }
            this._clear();
            for (const place of places) {
                const row = new Adw.ActionRow({title: place.name,
                    subtitle: [...new Set([place.admin1, place.country].filter(Boolean))].join(' · '),
                    activatable: true, use_markup: false});
                row.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
                row.connect('activated', () => this._save(place));
                this.list.append(row);
            }
        } catch (error) {
            if (!cancel.is_cancelled() && !this.destroyed)
                this._status('Suggestions unavailable. You can still type a city and apply it.');
        }
    }

    _save(place) {
        this._cancel();
        const text = place?.name ?? this.entry.text.trim().slice(0, 120);
        if (text.length < 2) { this._status('Enter at least two characters.'); return; }
        this.saving = true;
        this.entry.text = text;
        // A separate settings object batches both values, so weather sees the
        // chosen city and its exact coordinates together.
        const saved = new Gio.Settings({settings_schema: this.settings.settings_schema});
        saved.delay();
        saved.set_string('weather-location', place ? JSON.stringify({name: text,
            admin1: place.admin1 ?? '', country: place.country ?? '',
            latitude: place.latitude, longitude: place.longitude}) : '');
        saved.set_string('weather-city', text);
        saved.apply();
        this.widget.visible = false;
        this.saving = false;
    }

    destroy() {
        this.destroyed = true;
        this._cancel();
        this.session.abort();
        this.entry.disconnect(this.changed);
        this.entry.disconnect(this.apply);
    }
}
