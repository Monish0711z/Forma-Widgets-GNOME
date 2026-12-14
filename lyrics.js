// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {spotifyTrack, parseLrc, lyricAt} from './lyricsModel.js';

export class LyricsService {
    constructor(changed, endpoint = 'https://lrclib.net/api/get') {
        this.changed = changed; this.endpoint = endpoint; this.cache = new Map(); this.key = '';
        this.state = {status: 'idle', lines: []};
        this.session = new Soup.Session({timeout: 12, user_agent: 'FormaWidgets/10.0 (GNOME desktop lyrics)'});
    }

    update(media) {
        if (!spotifyTrack(media) || media.status !== 'Playing') {this.cancel(); this.key = ''; return;}
        const key = JSON.stringify([media.title, media.artist, media.album, Math.round(media.duration)]);
        if (key === this.key && !(this.state.status === 'offline' && this.cache.get(key)?.until <= Date.now() && Date.now() >= (this.retryAt ?? 0))) return;
        this.cancel(); this.key = key;
        const cached = this.cache.get(key);
        if (cached && cached.until > Date.now()) {this.state = cached.state; return;}
        if (!media.artist || !media.title) {this.state = {status: 'missing', lines: []}; return;}
        this.state = {status: 'loading', lines: []};
        this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
            this.timer = null; this.fetch(media, key); return GLib.SOURCE_REMOVE;
        });
    }

    async fetch(media, key) {
        if (!this.changed || key !== this.key) return;
        if (Date.now() < (this.retryAt ?? 0)) {this.state = {status: 'offline', lines: []}; this.changed(); return;}
        const cancel = new Gio.Cancellable(); this.cancelToken = cancel;
        const query = [['track_name', media.title], ['artist_name', media.artist], ['album_name', media.album]];
        if (media.duration > 0) query.push(['duration', Math.round(media.duration)]);
        const url = this.endpoint + '?' + query.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&');
        let state;
        try {
            const message = Soup.Message.new('GET', url);
            const bytes = await new Promise((resolve, reject) => this.session.send_and_read_async(message,
                GLib.PRIORITY_DEFAULT, cancel, (_s, result) => {
                    try {resolve(this.session.send_and_read_finish(result));} catch (error) {reject(error);}
                }));
            if (cancel.is_cancelled() || !this.changed || key !== this.key) return;
            if (message.status_code === 429) {
                const retry = message.response_headers.get_one('Retry-After');
                this.retryAt = Math.max(Date.now() + 60000, /^\d+$/.test(retry ?? '') ? Date.now() + Number(retry) * 1000 : Date.parse(retry) || 0);
                throw new Error('Rate limited');
            }
            if (message.status_code === 404) state = {status: 'missing', lines: []};
            else {
                if (message.status_code !== 200 || bytes.get_size() > 1024 * 1024) throw new Error('Lyrics unavailable');
                const data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                const lines = parseLrc(data.syncedLyrics);
                state = {status: data.instrumental ? 'instrumental' : lines.length ? 'synced' : data.plainLyrics ? 'unsynced' : 'missing',
                    lines, plain: typeof data.plainLyrics === 'string' ? data.plainLyrics.split('\n').filter(Boolean) : []};
            }
        } catch {
            if (cancel.is_cancelled() || !this.changed || key !== this.key) return;
            state = {status: 'offline', lines: []};
        }
        this.state = state; this.cache.set(key, {state, until: Date.now() + (state.status === 'offline' ? 60000 : 3600000)});
        if (this.cache.size > 50) this.cache.delete(this.cache.keys().next().value);
        this.changed?.();
    }

    display(position) {
        const state = this.state;
        if (state.status === 'synced') {const line = lyricAt(state.lines, position);
            return {current: line.current || '♪', next: line.next || 'Synced lyrics · LRCLIB'};}
        if (state.status === 'unsynced') return {current: state.plain[0] ?? 'Lyrics available', next: 'Unsynced lyrics · LRCLIB'};
        return {current: {loading: 'Finding lyrics…', missing: 'Lyrics unavailable for this track', offline: 'Lyrics unavailable offline',
            instrumental: 'Instrumental · enjoy the music'}[state.status] ?? '♪', next: 'Spotify · LRCLIB'};
    }

    cancel() {this.cancelToken?.cancel(); this.cancelToken = null; if (this.timer) GLib.source_remove(this.timer); this.timer = null;}
    destroy() {this.changed = null; this.cancel(); this.session.abort(); this.cache.clear();}
}
