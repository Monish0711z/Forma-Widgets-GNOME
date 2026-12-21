// SPDX-License-Identifier: GPL-3.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';
import {CitySuggestions} from './citySuggestions.js';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {IDS, NAMES, SHAPES, PALETTES, readConfig, updateConfig, resetWidget} from './model.js';
import {readReminders,reminderTime} from './pillModel.js';

Gio._promisify(Gtk.FileDialog.prototype, 'open', 'open_finish');
Gio._promisify(Gtk.FileDialog.prototype, 'save', 'save_finish');

export default class FormaPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_default_size(760, 850);
        window.set_title('Forma');
        const home = new Adw.PreferencesPage({title: 'Studio', icon_name: 'applications-graphics-symbolic'});
        window.add(home);
        const intro = new Adw.PreferencesGroup({title: 'Small things. More personality.',
            description: 'Use Arrange widgets to move between grid cells. Resize widgets shows draggable borders. The merged panel opens at the top center and follows your wallpaper palette.'});
        home.add(intro);
        for (const [key, title, subtitle] of [
            ['visible', 'Show widgets', 'A quiet layer on your desktop'],
            ['locked', 'Lock positions', 'Turn off to drag widgets; the panel menu also has this control'],
            ['resize-mode', 'Resize widgets', 'Show borders with draggable sides and corners · Escape cancels a resize'],
            ['panel-mode', 'Merge widgets into panel', 'Pack selected widgets into one Material drawer · desktop positions are kept'],
            ['use-24h', '24-hour clock', 'Use your preferred way to read the time'],
            ['snap', 'Grid placement', 'Show a 24-pixel grid and move block by block; keep 12 pixels between widgets'],
        ]) {
            const control = new Adw.SwitchRow({title, subtitle});
            settings.bind(key, control, 'active', Gio.SettingsBindFlags.DEFAULT);
            intro.add(control);
        }
        const adaptive = new Adw.PreferencesGroup({title: 'In tune with your wallpaper',
            description: 'Optional desktop controls. The merged panel always adapts its colors, blur and glass opacity automatically. Wallpaper analysis stays local; saved manual styles are kept.'});
        home.add(adaptive);
        const pillDepth = new Adw.SpinRow({title: 'Pill transparency depth',
            subtitle: '0 keeps the automatic appearance · higher values make the pill more opaque',
            adjustment: new Gtk.Adjustment({lower: -20, upper: 40, step_increment: 5, page_increment: 10})});
        settings.bind('pill-depth', pillDepth, 'value', Gio.SettingsBindFlags.DEFAULT);
        adaptive.add(pillDepth);
        for (const [key, title, subtitle] of [
            ['adaptive-colors', 'Wallpaper colors', 'Create a coordinated palette from your wallpaper, with light or dark surfaces where each widget sits'],
            ['adaptive-blur', 'Adaptive glass', 'Use more blur over busy details and choose a readable light or dark glass tint'],
            ['adaptive-opacity', 'Adaptive transparency', 'Let calm areas show through; add surface opacity where text needs more contrast'],
            ['playful', 'Playful interactions', 'A small squash, tilt and spring on click · respects GNOME’s reduced-motion setting'],
        ]) {
            const control = new Adw.SwitchRow({title, subtitle});
            settings.bind(key, control, 'active', Gio.SettingsBindFlags.DEFAULT);
            adaptive.add(control);
        }
        const companion = new Adw.PreferencesGroup({title: 'A tiny friend', description: 'A round robot with a blinking visor, a little antenna and a happy click reaction. Drag it anywhere in Arrange mode.'});
        home.add(companion);
        const showRobot = new Adw.SwitchRow({title: 'Show round robot', active: readConfig(settings).avatar.enabled});
        showRobot.connect('notify::active', () => updateConfig(settings, 'avatar', {enabled: showRobot.active}));
        settings.connect('changed::widgets', () => {const enabled = readConfig(settings).avatar.enabled; if (showRobot.active !== enabled) showRobot.active = enabled;});
        companion.add(showRobot);
        const weather = new Adw.PreferencesGroup({title: 'Your corner of the sky', description: 'Live conditions and a three-day forecast from Open-Meteo. Updates every 15 minutes. Last successful weather stays available offline.'});
        home.add(weather);
        const city = new Adw.EntryRow({title: 'City (for example London, UK)', text: settings.get_string('weather-city'), show_apply_button: true});
        weather.add(city);
        const suggestions = new CitySuggestions(city, settings);
        weather.add(suggestions.widget);
        weather.add(new Adw.ActionRow({title: 'Choose your weather city',
            subtitle: 'Type at least two characters, then select a city and region. Search text is sent to Open-Meteo for suggestions. Your location is never detected automatically.'}));
        window.connect('close-request', () => { suggestions.destroy(); return false; });
        const units = new Adw.ComboRow({title: 'Temperature units', model: Gtk.StringList.new(['Celsius · °C', 'Fahrenheit · °F']), selected: settings.get_string('weather-units') === 'fahrenheit' ? 1 : 0});
        units.connect('notify::selected', () => settings.set_string('weather-units', units.selected ? 'fahrenheit' : 'celsius'));
        weather.add(units);
        const layout = new Adw.PreferencesGroup({title: 'A fresh composition', description: 'Reset widget styling and positions to the new Pixel layout. Your note and weather city are kept.'});
        home.add(layout);
        const reset = new Gtk.Button({label: 'Reset to Pixel layout', css_classes: ['pill']});
        reset.connect('clicked', () => settings.set_string('widgets', '{}'));
        layout.add(reset);
        const focus = new Adw.PreferencesGroup({title: 'A moment of focus'});
        home.add(focus);
        const duration = new Adw.SpinRow({title: 'Session length', subtitle: 'Minutes · applies to your next reset',
            adjustment: new Gtk.Adjustment({lower: 1, upper: 180, step_increment: 1})});
        settings.bind('focus-minutes', duration, 'value', Gio.SettingsBindFlags.DEFAULT);
        focus.add(duration);
        const reminders = new Adw.PreferencesGroup({title:'Next reminder',description:'Local reminders shown in the pill. Dates and times use your system timezone. Your note is kept separately.'});
        home.add(reminders);
        const upcoming=GLib.DateTime.new_now_local().add_minutes(30);
        const reminderTitle=new Adw.EntryRow({title:'Reminder'});
        const reminderDate=new Adw.EntryRow({title:'Date · YYYY-MM-DD',text:upcoming.format('%F')});
        const reminderClock=new Adw.EntryRow({title:'Time · HH:MM (24-hour)',text:upcoming.format('%H:%M')});
        for(const row of [reminderTitle,reminderDate,reminderClock])reminders.add(row);
        const addReminder=new Gtk.Button({label:'Add reminder',css_classes:['pill']});reminders.add(addReminder);
        const reminderStatus=new Adw.ActionRow({title:'Choose a title, date and time'});reminders.add(reminderStatus);
        let reminderRows=[];
        const refreshReminders=()=>{for(const row of reminderRows)reminders.remove(row);reminderRows=[];
            for(const item of readReminders(settings.get_string('reminders'))){
                const when=GLib.DateTime.new_from_unix_local(item.due);
                const row=new Adw.ActionRow({title:item.title,subtitle:when.format('%a, %e %b · %H:%M'),use_markup:false});
                const done=new Gtk.Button({label:'Done',valign:Gtk.Align.CENTER});
                done.connect('clicked',()=>settings.set_string('reminders',JSON.stringify(readReminders(settings.get_string('reminders')).filter(r=>r.id!==item.id))));
                row.add_suffix(done);reminders.add(row);reminderRows.push(row);
            }};
        addReminder.connect('clicked',()=>{const title=reminderTitle.text.trim(),due=reminderTime(reminderDate.text.trim(),reminderClock.text.trim());
            const entries=readReminders(settings.get_string('reminders'));
            if(!title||due===null||due<=Date.now()/1000){reminderStatus.title='Enter a title and a valid future date/time';return;}
            if(entries.length>=50){reminderStatus.title='Complete a reminder before adding another';return;}
            entries.push({id:GLib.uuid_string_random(),title:title.slice(0,120),due});settings.set_string('reminders',JSON.stringify(entries));
            reminderTitle.text='';reminderStatus.title='Reminder added';});
        settings.connect('changed::reminders',refreshReminders);refreshReminders();
        const notes = new Adw.PreferencesGroup({title: 'On your mind', description: 'A small place for the things you want to keep close.'});
        home.add(notes);
        const editor = new Gtk.TextView({wrap_mode: Gtk.WrapMode.WORD_CHAR,
            top_margin: 18, bottom_margin: 18, left_margin: 18, right_margin: 18,
            height_request: 150, hexpand: true});
        editor.buffer.set_text(settings.get_string('note'), -1);
        const frame = new Gtk.Frame({child: editor});
        notes.add(frame);
        editor.buffer.connect('changed', buffer => settings.set_string('note',
            buffer.get_text(buffer.get_start_iter(), buffer.get_end_iter(), false)));
        const themes = new Adw.PreferencesGroup({title: 'Keep your composition',
            description: 'Export your styling, layout and note as a JSON file. Import it whenever you want a familiar desktop.'});
        home.add(themes);
        const actions = new Gtk.Box({spacing: 12, homogeneous: true});
        for (const [title, save] of [['Import theme', false], ['Export theme', true]]) {
            const button = new Gtk.Button({label: title, css_classes: save ? ['suggested-action', 'pill'] : ['pill']});
            button.connect('clicked', () => this._file(window, settings, save));
            actions.append(button);
        }
        themes.add(actions);
        const icons = ['alarm-symbolic', 'preferences-system-time-symbolic', 'weather-clear-symbolic', 'x-office-calendar-symbolic', 'media-playback-start-symbolic',
            'document-edit-symbolic', 'speedometer-symbolic', 'face-smile-symbolic'];
        for (const [index, id] of IDS.entries()) {
            const page = new Adw.PreferencesPage({title: NAMES[id], icon_name: icons[index]});
            window.add(page);
            this._widgetPage(page, settings, id);
        }
    }

    _widgetPage(page, settings, id) {
        const config = () => readConfig(settings)[id];
        const set = patch => updateConfig(settings, id, patch);
        const group = (title, description = '') => {
            const g = new Adw.PreferencesGroup({title, description}); page.add(g); return g;
        };
        const switches = [];
        const numbers = [];
        const entries = [];
        const toggle = (g, key, title, subtitle = '') => {
            const row = new Adw.SwitchRow({title, subtitle, active: config()[key]});
            row.connect('notify::active', () => set({[key]: row.active}));
            g.add(row); switches.push([row, key]);
        };
        const spin = (g, key, title, min, max, step = 1, subtitle = '') => {
            const row = new Adw.SpinRow({title, subtitle,
                adjustment: new Gtk.Adjustment({lower: min, upper: max, step_increment: step, value: config()[key]})});
            row.connect('notify::value', () => set({[key]: row.value}));
            g.add(row); numbers.push([row, key]);
        };
        const entry = (g, key, title, color = false) => {
            const row = new Adw.EntryRow({title, text: config()[key], show_apply_button: true});
            row.connect('apply', () => {
                if (color && !/^#[0-9a-f]{6}$/i.test(row.text)) {
                    row.add_css_class('error'); return;
                }
                row.remove_css_class('error'); set({[key]: row.text});
            });
            g.add(row); entries.push([row, key]);
        };
        const identity = group(`${NAMES[id]}, your way.`, id === 'calendar' ?
            'Double-click to flip between the calendar and now playing. The media side keeps today’s date visible. You can also flip from its right-click menu.' : 'Changes appear immediately on your desktop.');
        toggle(identity, 'enabled', 'Show this widget');
        const reset = new Adw.ActionRow({title: 'Reset to defaults', subtitle: 'Restore this widget’s appearance, size, position and panel membership. Personal content is kept.'});
        const resetButton = new Gtk.Button({label: 'Reset', valign: Gtk.Align.CENTER});
        resetButton.connect('clicked', () => resetWidget(settings, id));
        reset.add_suffix(resetButton); identity.add(reset);
        toggle(identity, 'inPanel', 'Include in widget panel', 'When panel mode is on, merge this widget into the drawer; otherwise keep it on the desktop');
        toggle(identity, 'adaptive', 'Follow wallpaper settings on desktop', 'Desktop styling only. Merged panels always adapt their colors and blur automatically.');
        toggle(identity, 'playful', 'Playful click reaction', 'Also requires Playful interactions in Studio');
        if (['clock', 'weather', 'analog'].includes(id)) toggle(identity, 'expanded', id === 'weather' ? 'Show three-day forecast' : id === 'analog' ? 'Hide second hand' : 'Show seconds');
        const colors = group('Color story', 'Start with a palette, then make it your own. Custom colors use #RRGGBB.');
        const palette = new Adw.ComboRow({title: 'Palette',
            model: Gtk.StringList.new(['Choose a palette…', ...Object.keys(PALETTES)])});
        palette.connect('notify::selected', () => {
            const name = Object.keys(PALETTES)[palette.selected - 1];
            if (name) set(PALETTES[name]);
        });
        colors.add(palette);
        entry(colors, 'background', 'Surface color', true);
        entry(colors, 'foreground', 'Text color', true);
        entry(colors, 'accent', 'Accent color', true);
        const type = group('Typography', 'Use any font installed on your system. The display clock keeps its own large scale.');
        const fontRow = new Adw.ActionRow({title: 'Font family'});
        const font = new Gtk.FontDialogButton({dialog: new Gtk.FontDialog(), valign: Gtk.Align.CENTER,
            level: Gtk.FontLevel.FAMILY});
        // FontDialogButton works with a Pango.FontDescription.
        font.font_desc = Pango.FontDescription.from_string(config().font);
        font.connect('notify::font-desc', () => {
            if (font.font_desc) set({font: font.font_desc.get_family()});
        });
        fontRow.add_suffix(font); type.add(fontRow);
        spin(type, 'fontSize', 'Base text size', 10, 24, 1, 'Points');
        const shape = group('Shape and proportion');
        const silhouette = new Adw.ComboRow({title: 'Silhouette', subtitle: 'Flower works best on square clocks; Pill makes a capsule', model: Gtk.StringList.new(['Soft rectangle', 'Pill', 'Leaf', 'Petal / flower']), selected: SHAPES.indexOf(config().shape)});
        silhouette.connect('notify::selected', () => set({shape: SHAPES[silhouette.selected]}));
        shape.add(silhouette);
        spin(shape, 'width', 'Width', 180, 640, 10, 'Pixels');
        spin(shape, 'height', 'Height', 120, 800, 10, 'Pixels · increase this if you choose larger text');
        spin(shape, 'radius', 'Corner radius', 0, 150, 2, '0 for crisp corners · 32 for soft · 100+ for sculptural');
        spin(shape, 'padding', 'Inner spacing', 12, 48, 2);
        spin(shape, 'scale', 'Widget scale', 60, 160, 5, 'Percent · scales type and layout together');
        const glass = group('Surface and light', 'For glass, lower surface opacity and increase background blur. At 0% the surface is fully transparent; text stays readable.');
        spin(glass, 'opacity', 'Surface opacity', 0, 100, 5, 'Percent');
        spin(glass, 'blur', 'Background blur', 0, 80, 2, '0 turns blur off');
        toggle(glass, 'border', 'Fine outline');
        toggle(glass, 'shadow', 'Soft shadow');
        const position = group('Placement', 'Positions are relative to your primary monitor. You can also unlock and drag from the panel menu.');
        toggle(position, 'flow', 'Make room for forecasts', 'Move down when weather above this widget expands. Dragging or nudging pins your chosen position.');
        spin(position, 'x', 'Horizontal position', 0, 16000, 10);
        spin(position, 'y', 'Vertical position', 0, 16000, 10);
        spin(position, 'monitor', 'Monitor', -1, 16, 1, '−1 follows primary · 0 is first monitor · 1 is second');
        settings.connect('changed::widgets', () => {
            const c = config();
            for (const [row, key] of switches) if (row.active !== c[key]) row.active = c[key];
            for (const [row, key] of numbers) if (row.value !== c[key]) row.value = c[key];
            for (const [row, key] of entries) if (row.text !== c[key]) row.text = c[key];
            if (silhouette.selected !== SHAPES.indexOf(c.shape)) silhouette.selected = SHAPES.indexOf(c.shape);
            if (font.font_desc?.get_family() !== c.font) font.font_desc = Pango.FontDescription.from_string(c.font);
        });
    }

    async _file(window, settings, save) {
        try {
            const dialog = new Gtk.FileDialog({title: save ? 'Export Forma theme' : 'Import Forma theme',
                initial_name: save ? 'my-forma-theme.json' : null});
            const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
            const filter = new Gtk.FileFilter({name: 'Forma themes (.json)'});
            filter.add_pattern('*.json'); filters.append(filter); dialog.filters = filters;
            if (save) {
                const file = await dialog.save(window, null);
                const theme = {format: 'forma', version: 4, widgets: readConfig(settings), note: settings.get_string('note'),
                    panel: {enabled: settings.get_boolean('panel-mode'), pillDepth: settings.get_int('pill-depth')},
                    weatherCity: settings.get_string('weather-city'), weatherUnits: settings.get_string('weather-units'),
                    adaptive: Object.fromEntries(['adaptive-colors', 'adaptive-blur', 'adaptive-opacity', 'playful'].map(key => [key, settings.get_boolean(key)]))};
                file.replace_contents(JSON.stringify(theme, null, 2), null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
            } else {
                const file = await dialog.open(window, null);
                const [, bytes] = file.load_contents(null);
                if (bytes.length > 1024 * 1024) throw new Error('Theme file is too large.');
                const theme = JSON.parse(new TextDecoder().decode(bytes));
                if (theme.format !== 'forma' || ![1, 2, 3, 4].includes(theme.version) || !theme.widgets || typeof theme.widgets !== 'object')
                    throw new Error('Choose a Forma theme exported by this extension.');
                settings.set_string('widgets', JSON.stringify(theme.widgets));
                settings.set_string('widgets', JSON.stringify(readConfig(settings)));
                if (typeof theme.note === 'string') settings.set_string('note', theme.note.slice(0, 10000));
                if (typeof theme.weatherCity === 'string') settings.set_string('weather-city', theme.weatherCity.slice(0, 120));
                if (['celsius', 'fahrenheit'].includes(theme.weatherUnits)) settings.set_string('weather-units', theme.weatherUnits);
                for (const key of ['adaptive-colors', 'adaptive-blur', 'adaptive-opacity', 'playful'])
                    if (typeof theme.adaptive?.[key] === 'boolean') settings.set_boolean(key, theme.adaptive[key]);
                if (typeof theme.panel?.enabled === 'boolean') settings.set_boolean('panel-mode', theme.panel.enabled);
                if (Number.isInteger(theme.panel?.pillDepth) && theme.panel.pillDepth >= -20 && theme.panel.pillDepth <= 40)
                    settings.set_int('pill-depth', theme.panel.pillDepth);
            }
        } catch (error) {
            if (error.matches?.(Gtk.DialogError, Gtk.DialogError.DISMISSED)) return;
            const alert = new Adw.AlertDialog({heading: 'Could not load or save the theme', body: error.message});
            alert.add_response('ok', 'OK'); alert.present(window);
        }
    }
}
