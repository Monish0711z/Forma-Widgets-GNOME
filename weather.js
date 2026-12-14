// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');

export function condition(code, day = true) {
    if (code === 0) return {text: day ? 'Clear skies' : 'Clear night', kind: day ? 'sun' : 'moon'};
    if (code <= 2) return {text: 'Partly cloudy', kind: day ? 'partly' : 'moon'};
    if (code === 3) return {text: 'Cloudy', kind: 'cloud'};
    if (code <= 48) return {text: 'Misty', kind: 'cloud'};
    if (code >= 95) return {text: 'Thunderstorms', kind: 'storm'};
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return {text: 'Snow', kind: 'snow'};
    return {text: 'Rain', kind: 'rain'};
}

export class WeatherService {
    constructor(settings, changed) {
        this.settings = settings;
        this.changed = changed;
        this.session = new Soup.Session({timeout: 20, user_agent: 'FormaWidgets/2.0'});
        this.cancellable = new Gio.Cancellable();
        this.status = 'loading';
        this.data = null;
        try {
            const cache = JSON.parse(settings.get_string('weather-cache'));
            if (cache.query === this.query && cache.data?.current && cache.data?.daily) this.data = cache;
        } catch { /* A new install has no weather yet. */ }
        this.refresh();
        this.timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 900, () => {
            this.refresh(); return GLib.SOURCE_CONTINUE;
        });
    }

    get query() { return `${this.settings.get_string('weather-city').trim()}|${this.settings.get_string('weather-units')}|${this.settings.get_string('weather-location')}`; }

    async _json(url, cancellable) {
        const message = Soup.Message.new('GET', url);
        const bytes = await this.session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancellable);
        if (message.status_code !== 200) throw new Error(`Weather service returned ${message.status_code}`);
        return JSON.parse(new TextDecoder().decode(bytes.get_data()));
    }

    async refresh() {
        if (!this.settings) return;
        this.cancellable.cancel();
        const cancellable = new Gio.Cancellable();
        this.cancellable = cancellable;
        const query = this.query;
        if (this.data?.query !== query) this.data = null;
        this.status = 'loading';
        this.changed();
        try {
            const city = this.settings.get_string('weather-city').trim();
            if (city.length < 2) throw new Error('Enter a city in Forma Studio');
            let place;
            try {
                const chosen = JSON.parse(this.settings.get_string('weather-location'));
                if (chosen.name === city && Number.isFinite(chosen.latitude) && Math.abs(chosen.latitude) <= 90 &&
                    Number.isFinite(chosen.longitude) && Math.abs(chosen.longitude) <= 180) place = chosen;
            } catch { /* Manually typed cities still use geocoding. */ }
            if (!place) {
                const places = await this._json(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`, cancellable);
                place = places.results?.[0];
            }
            if (!place) throw new Error('City not found. Try city, country.');
            const units = this.settings.get_string('weather-units');
            const data = await this._json(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=${units}&timezone=auto&forecast_days=3`, cancellable);
            if (!Number.isFinite(data.current?.temperature_2m) || !data.daily?.time?.length)
                throw new Error('Weather response was incomplete');
            if (cancellable.is_cancelled() || !this.settings || query !== this.query) return;
            this.data = {query, city: place.name, region: place.admin1 ?? place.country, fetched: Date.now(), data};
            this.settings.set_string('weather-cache', JSON.stringify(this.data));
            this.status = 'ready';
        } catch (error) {
            if (cancellable.is_cancelled() || !this.settings) return;
            this.status = this.data ? 'stale' : 'offline';
            this.error = error.message;
        }
        if (!cancellable.is_cancelled() && this.settings) this.changed();
    }

    destroy() {
        this.cancellable.cancel();
        if (this.timer) GLib.source_remove(this.timer);
        this.session.abort();
        this.settings = this.changed = this.data = null;
    }
}
