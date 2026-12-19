// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

const PATH = '/org/mpris/MediaPlayer2';
const PLAYER = 'org.mpris.MediaPlayer2.Player';
const ROOT = 'org.mpris.MediaPlayer2';
const PROPS = 'org.freedesktop.DBus.Properties';
const PREFIX = 'org.mpris.MediaPlayer2.';
const seconds = () => GLib.get_monotonic_time() / 1e6;
const unpack = value => value instanceof GLib.Variant ? unpack(value.deep_unpack()) :
    Array.isArray(value) ? value.map(unpack) : value && typeof value === 'object' ?
        Object.fromEntries(Object.entries(value).map(([k, v]) => [k, unpack(v)])) : value;
const property = (proxy, key, fallback) => {
    try {return unpack(proxy.get_cached_property(key)) ?? fallback;} catch {return fallback;}
};

export function formatTime(value) {
    const s = Math.max(0, Math.floor(Number(value) || 0));
    return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` :
        `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class MediaService {
    constructor(changed) {
        this.changed = changed;
        this.players = new Map(); this.pending = new Map();
        this.bus = Gio.DBus.session;
        this.cancellable = new Gio.Cancellable();
        this.session = new Soup.Session({timeout: 8, user_agent: 'FormaWidgets/5.0'});
        this.visible = false;
        this.ownerSignal = this.bus.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus',
            'NameOwnerChanged', '/org/freedesktop/DBus', null, Gio.DBusSignalFlags.NONE,
            (_c, _sender, _path, _iface, _signal, params) => {
                const [name, oldOwner, newOwner] = params.deep_unpack();
                if (!name.startsWith(PREFIX)) return;
                if (oldOwner) this._remove(name);
                if (newOwner) this._add(name);
            });
        this._call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames', null)
            .then(value => {for (const name of value[0]) if (name.startsWith(PREFIX)) this._add(name);})
            .catch(() => {});
        this.poll = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 5, () => {
            const current = this.active;
            if (this.visible && current) this._position(current);
            return GLib.SOURCE_CONTINUE;
        });
    }

    _call(name, path, iface, method, args, cancellable = this.cancellable) {
        return new Promise((resolve, reject) => this.bus.call(name, path, iface, method, args, null,
            Gio.DBusCallFlags.NO_AUTO_START, 3000, cancellable, (connection, result) => {
                try {resolve(unpack(connection.call_finish(result)));} catch (error) {reject(error);}
            }));
    }

    async _add(name) {
        if (!this.changed || this.players.has(name) || this.pending.has(name)) return;
        const token = new Gio.Cancellable(); this.pending.set(name, token);
        try {
            const proxy = await new Promise((resolve, reject) => Gio.DBusProxy.new_for_bus(Gio.BusType.SESSION,
                Gio.DBusProxyFlags.DO_NOT_AUTO_START, null, name, PATH, PLAYER, token, (_s, result) => {
                    try {resolve(Gio.DBusProxy.new_for_bus_finish(result));} catch (error) {reject(error);}
                }));
            if (token.is_cancelled() || !this.changed || !proxy.get_name_owner()) return;
            const record = {name, proxy, identity: name.slice(PREFIX.length).split('.')[0],
                position: 0, positionAt: seconds(), stamp: 0, track: '', status: 'Stopped', signals: []};
            this.players.set(name, record);
            record.signals.push(proxy.connect('g-properties-changed', () => this._update(record)));
            record.signals.push(proxy.connect('g-signal', (_p, _sender, signal, params) => {
                if (signal === 'Seeked') {record.position = Number(params.deep_unpack()[0]) / 1e6; record.positionAt = seconds();}
            }));
            this._update(record);
            this._call(name, PATH, PROPS, 'GetAll', new GLib.Variant('(s)', [ROOT]), token)
                .then(([props]) => {
                    if (!this.changed || this.players.get(name) !== record) return;
                    if (typeof props.Identity === 'string') record.identity = props.Identity;
                    this._notify();
                }).catch(() => {});
        } catch { /* A player may close during discovery. */ }
        finally {if (this.pending.get(name) === token) this.pending.delete(name);}
    }

    _update(record) {
        this.error = null;
        const oldPosition = this.position(record);
        const metadata = property(record.proxy, 'Metadata', {});
        const track = typeof metadata['mpris:trackid'] === 'string' ? metadata['mpris:trackid'] : '';
        const status = property(record.proxy, 'PlaybackStatus', 'Stopped');
        if (track !== record.track || status !== record.status) record.stamp = seconds();
        record.position = track !== record.track ? 0 : oldPosition;
        record.positionAt = seconds(); record.track = track; record.status = status;
        record.metadata = metadata;
        record.duration = Math.max(0, Number(metadata['mpris:length']) / 1e6 || 0);
        record.rate = Number(property(record.proxy, 'Rate', 1)) || 1;
        this._position(record);
        this._notify();
    }

    _position(record) {
        if (record.reading || !this.changed) return;
        record.reading = true;
        const track = record.track;
        this._call(record.name, PATH, PROPS, 'Get', new GLib.Variant('(ss)', [PLAYER, 'Position']))
            .then(([position]) => {
                if (this.changed && this.players.get(record.name) === record && record.track === track) {
                    record.position = Math.max(0, Number(position) / 1e6 || 0); record.positionAt = seconds();
                }
            }).catch(() => {}).finally(() => {record.reading = false;});
    }

    position(record = this.active) {
        if (!record) return 0;
        const estimated = record.position + (record.status === 'Playing' ? Math.max(0, seconds() - record.positionAt) * (record.rate ?? 1) : 0);
        return Math.max(0, record.duration ? Math.min(record.duration, estimated) : estimated);
    }

    get active() {
        if (this.preferred && this.players.has(this.preferred)) return this.players.get(this.preferred);
        const rank = {Playing: 3, Paused: 2, Stopped: 1};
        return [...this.players.values()].sort((a, b) => (rank[b.status] ?? 0) - (rank[a.status] ?? 0) || b.stamp - a.stamp)[0] ?? null;
    }

    get state() {
        const r = this.active;
        if (!r) return null;
        const m = r.metadata ?? {}, capable = property(r.proxy, 'CanControl', false);
        const artists = m['xesam:artist'];
        return {name: r.name, identity: r.identity, status: r.status,
            title: typeof m['xesam:title'] === 'string' && m['xesam:title'] ? m['xesam:title'] : 'Untitled media',
            artist: Array.isArray(artists) ? artists.filter(a => typeof a === 'string').join(', ') : typeof artists === 'string' ? artists : '',
            album: typeof m['xesam:album'] === 'string' ? m['xesam:album'] : '', duration: r.duration,
            art: r.art ?? null, canNext: capable && property(r.proxy, 'CanGoNext', false),
            canPrevious: capable && property(r.proxy, 'CanGoPrevious', false),
            canToggle: capable && property(r.proxy, r.status === 'Playing' ? 'CanPause' : 'CanPlay', false),
            canSeek: capable && property(r.proxy, 'CanSeek', false) && r.duration > 0 &&
                /^\/(?:[A-Za-z0-9_]+\/?)+$/.test(r.track) && r.track !== '/org/mpris/MediaPlayer2/TrackList/NoTrack',
            count: this.players.size, error: this.error};
    }

    setVisible(visible) {
        // The pill refreshes on window events as well as on each clock tick.
        // Player changes and the existing position poll handle subsequent updates.
        if (visible === this.visible) return;
        this.visible = visible;
        if (visible) {const r = this.active; if (r) {this._position(r); this._art(r);}}
    }

    cycle() {
        const names = [...this.players.keys()];
        if (names.length < 2) return;
        this.preferred = names[(names.indexOf(this.active?.name) + 1) % names.length];
        this.error = null; this._notify();
    }

    command(method) {
        const r = this.active, state = this.state;
        if (!r || !state || !({PlayPause: state.canToggle, Next: state.canNext, Previous: state.canPrevious})[method]) return;
        this._call(r.name, PATH, PLAYER, method, null).catch(() => {
            if (this.changed) {this.error = 'Couldn’t reach the player. Try again.'; this._notify();}
        });
    }

    seek(fraction) {
        const r = this.active;
        if (!r || !this.state?.canSeek) return;
        const position = Math.round(Math.max(0, Math.min(1, fraction)) * r.duration * 1e6);
        const track = r.track;
        this._call(r.name, PATH, PLAYER, 'SetPosition', new GLib.Variant('(ox)', [track, position]))
            .then(() => {if (r.track === track) {r.position = position / 1e6; r.positionAt = seconds();}})
            .catch(() => {if (this.changed) {this.error = 'This player could not seek.'; this._notify();}});
    }

    _notify() {
        if (!this.changed) return;
        if (this.visible && this.active) this._art(this.active);
        this.changed();
    }

    async _art(record) {
        const uri = record.metadata?.['mpris:artUrl'];
        if (uri === record.artUri) return;
        record.artCancel?.cancel(); record.artCancel = new Gio.Cancellable();
        record.artUri = uri; record.art = null;
        if (typeof uri !== 'string') return;
        if (uri.startsWith('file://')) {
            record.art = new Gio.FileIcon({file: Gio.File.new_for_uri(uri)});
            this.changed?.(); return;
        }
        if (!uri.startsWith('https://')) return;
        const cancel = record.artCancel;
        try {
            const message = Soup.Message.new('GET', uri);
            const bytes = await new Promise((resolve, reject) => this.session.send_and_read_async(message,
                GLib.PRIORITY_DEFAULT, cancel, (_s, result) => {
                    try {resolve(this.session.send_and_read_finish(result));} catch (error) {reject(error);}
                }));
            if (cancel.is_cancelled() || !this.changed || message.status_code !== 200 || bytes.get_size() > 4 * 1024 * 1024) return;
            if (!/^image\/(jpeg|png|webp)/i.test(message.response_headers.get_content_type()[0] ?? '')) return;
            record.art = new Gio.BytesIcon({bytes}); this.changed();
        } catch { /* The record illustration remains when cover art is unavailable. */ }
    }

    _remove(name) {
        this.pending.get(name)?.cancel(); this.pending.delete(name);
        const record = this.players.get(name);
        if (record) {for (const id of record.signals) record.proxy.disconnect(id); record.artCancel?.cancel();}
        this.players.delete(name); this.error = null; this._notify();
    }

    destroy() {
        this.changed = null;
        this.cancellable.cancel(); this.session.abort();
        if (this.poll) GLib.source_remove(this.poll);
        this.bus.signal_unsubscribe(this.ownerSignal);
        for (const token of this.pending.values()) token.cancel();
        for (const name of [...this.players.keys()]) this._remove(name);
        this.pending.clear(); this.players.clear();
    }
}
