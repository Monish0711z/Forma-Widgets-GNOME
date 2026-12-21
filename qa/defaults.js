import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {preserveLegacyDefaults, readConfig} from '../model.js';

const root = GLib.path_get_dirname(GLib.path_get_dirname(import.meta.url.slice(7)));
const source = Gio.SettingsSchemaSource.new_from_directory(`${root}/schemas`, Gio.SettingsSchemaSource.get_default(), false);
const schema = source.lookup('org.gnome.shell.extensions.material-widgets', false);
const settings = new Gio.Settings({settings_schema: schema});
const check = (condition, message) => { if (!condition) throw new Error(message); };
check(settings.get_int('design-version') === 3, 'Fresh install version is wrong');
for (const key of ['visible', 'locked', 'snap', 'panel-mode', 'adaptive-colors', 'adaptive-blur', 'adaptive-opacity', 'playful'])
    check(settings.get_boolean(key), `Expected ${key} enabled`);
for (const key of ['resize-mode', 'use-24h']) check(!settings.get_boolean(key), `Expected ${key} disabled`);
check(settings.get_int('pill-depth') === 0, 'Pill depth must default to zero');
check(Object.entries(readConfig(settings)).filter(([, value]) => value.enabled).map(([id]) => id).sort().join(',') === 'calendar,clock,weather', 'Unexpected fresh widget selection');
settings.set_int('design-version', 2);
settings.set_string('widgets', JSON.stringify({clock: {enabled: false, x: 100}}));
settings.set_boolean('panel-mode', true);
preserveLegacyDefaults(settings);
const widgets = readConfig(settings);
check(!widgets.clock.enabled && widgets.clock.x === 100 && widgets.analog.enabled, 'Legacy widget selection changed');
check(settings.get_boolean('panel-mode') && settings.get_boolean('use-24h'), 'Legacy panel or clock preference changed');
check(!settings.get_boolean('adaptive-colors') && !settings.get_boolean('adaptive-blur') && !settings.get_boolean('adaptive-opacity'), 'Legacy wallpaper preferences changed');
check(settings.get_int('design-version') === 3, 'Migration was not recorded');
print('FRESH_DEFAULTS_AND_LEGACY_MIGRATION_OK');
