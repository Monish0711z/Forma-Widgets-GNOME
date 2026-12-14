import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
const project = GLib.path_get_dirname(GLib.path_get_dirname(import.meta.url.slice(7)));
const {CitySuggestions} = await import(`file://${project}/citySuggestions.js`);
const {WeatherService} = await import(`file://${project}/weather.js`);
const source = Gio.SettingsSchemaSource.new_from_directory(`${project}/schemas`, Gio.SettingsSchemaSource.get_default(), false);
const settings = new Gio.Settings({settings_schema: source.lookup('org.gnome.shell.extensions.material-widgets', true)});
const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {resolve(); return GLib.SOURCE_REMOVE;}));
const check = (value, message) => {if (!value) throw new Error(message);};
const app = new Adw.Application({application_id: 'dev.forma.CitySearchQA'});
let failure = false;
app.connect('activate', () => {
    const window = new Adw.PreferencesWindow({application: app, default_width: 700, default_height: 500});
    const page = new Adw.PreferencesPage(); const group = new Adw.PreferencesGroup({title: 'Choose your weather city'});
    page.add(group); window.add(page);
    const entry = new Adw.EntryRow({title: 'City', show_apply_button: true}); group.add(entry);
    let calls = 0;
    const candidates = [
        {name: 'London', admin1: 'England', country: 'United Kingdom', latitude: 51.5, longitude: -0.12},
        {name: 'London', admin1: 'Ontario', country: 'Canada', latitude: 42.98, longitude: -81.25},
    ];
    const search = new CitySuggestions(entry, settings, {lookup: async text => {
        calls++;
        if (text === 'Slow') {await wait(700); return [{...candidates[0], name: 'Stale result'}];}
        if (text === 'Empty') return [];
        if (text === 'Offline') throw new Error('Offline fixture');
        return candidates;
    }});
    group.add(search.widget); window.present();
    (async () => {
        entry.text = 'L'; await wait(450); check(calls === 0, 'Single characters must not trigger requests');
        entry.text = 'Lo'; await wait(80); entry.text = 'Lon'; await wait(450);
        check(calls === 1 && search.list.get_first_child().subtitle.includes('United Kingdom'), 'Debounce and region labels');
        search.list.get_first_child().get_next_sibling().emit('activated'); await wait(50);
        check(JSON.parse(settings.get_string('weather-location')).longitude === -81.25, 'Selecting the second London must save its coordinates');
        const urls = [];
        const service = Object.create(WeatherService.prototype);
        Object.assign(service, {settings, changed: () => {}, cancellable: new Gio.Cancellable(), _json: async url => {
            urls.push(url); return {current: {temperature_2m: 12}, daily: {time: ['2026-12-14']}};
        }});
        await service.refresh();
        check(urls.length === 1 && urls[0].includes('longitude=-81.25') && service.data.city === 'London', 'Forecast must use selected coordinates without a new city lookup');
        entry.text = 'Slow'; await wait(410); entry.text = 'Lon'; await wait(850);
        check(search.list.get_first_child().title === 'London', 'Late results must not overwrite the latest query');
        entry.text = 'Empty'; await wait(420); check(search.list.get_first_child().title.startsWith('No cities'), 'No matches state');
        entry.text = 'Offline'; await wait(420); check(search.list.get_first_child().title.includes('unavailable'), 'Offline state');
        entry.text = 'Berlin'; entry.emit('apply');
        check(settings.get_string('weather-city') === 'Berlin' && settings.get_string('weather-location') === '', 'Manual apply clears old coordinates');
        entry.text = 'Lon'; await wait(450);
        print('CITY_SUGGESTIONS_SELECTION_COORDINATES_DEBOUNCE_STALE_OFFLINE_OK');
        await wait(1500); search.destroy(); window.close(); app.quit();
    })().catch(error => {printerr(error.stack); failure = true; search.destroy(); app.quit();});
});
await app.runAsync([]);
if (failure) throw new Error('City search integration check failed');
