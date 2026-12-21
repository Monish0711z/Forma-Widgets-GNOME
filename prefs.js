// SPDX-License-Identifier: GPL-3.0-or-later
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';
import {CitySuggestions} from './citySuggestions.js';
import {FormaUpdater} from './updater.js';
import {RELEASE_PAGE} from './updateModel.js';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {IDS, NAMES, SHAPES, PALETTES, readConfig, updateConfig, resetWidget} from './model.js';
import {readReminders,reminderTime} from './pillModel.js';

Gio._promisify(Gtk.FileDialog.prototype, 'open', 'open_finish');
Gio._promisify(Gtk.FileDialog.prototype, 'save', 'save_finish');

export default class FormaPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_default_size(760, 850);
        window.set_title('Forma Studio');
        window.search_enabled = true;
        const desktop = new Adw.PreferencesPage({title: 'Desktop', icon_name: 'user-desktop-symbolic'});
        const appearance = new Adw.PreferencesPage({title: 'Appearance', icon_name: 'applications-graphics-symbolic'});
        const everyday = new Adw.PreferencesPage({title: 'Everyday', icon_name: 'starred-symbolic'});
        const widgets = new Adw.PreferencesPage({title: 'Widgets', icon_name: 'view-grid-symbolic'});
        const about = new Adw.PreferencesPage({title: 'About', icon_name: 'help-about-symbolic'});
        for (const page of [desktop, appearance, everyday, widgets, about]) window.add(page);
        this._updatesPage(window, about, settings);
        const layout = new Adw.PreferencesGroup({title: 'Desktop widgets',
            description: 'Arrange and resize widgets directly on your desktop.'});
        const panel = new Adw.PreferencesGroup({title: 'Panel &amp; pill',
            description: 'Bring selected widgets together in the panel at the top of your screen.'});
        desktop.add(layout);
        desktop.add(panel);
        for (const [group, key, title, subtitle] of [
            [layout, 'visible', 'Show widgets', 'Display your desktop widgets'],
            [layout, 'locked', 'Lock positions', 'Turn off to move widgets'],
            [layout, 'resize-mode', 'Resize widgets', 'Drag widget edges and corners · Escape cancels'],
            [layout, 'snap', 'Grid placement', 'Move widgets in even steps'],
            [panel, 'panel-mode', 'Merge widgets into panel', 'Keep your desktop positions for later'],
            [panel, 'use-24h', '24-hour clock', 'Use 24-hour time in Forma'],
        ]) {
            const control = new Adw.SwitchRow({title, subtitle});
            settings.bind(key, control, 'active', Gio.SettingsBindFlags.DEFAULT);
            group.add(control);
        }
        const adaptive = new Adw.PreferencesGroup({title: 'Wallpaper &amp; glass',
            description: 'Desktop widget styling follows these settings. The panel adapts automatically.'});
        appearance.add(adaptive);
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
        const widgetList = new Adw.PreferencesGroup({title: 'Customize widgets',
            description: 'Choose a widget to adjust its appearance, size and placement.'});
        widgets.add(widgetList);
        const companion = new Adw.PreferencesGroup({title: 'Companion'});
        widgets.add(companion);
        const showRobot = new Adw.SwitchRow({title: 'Show round robot', active: readConfig(settings).avatar.enabled});
        showRobot.connect('notify::active', () => updateConfig(settings, 'avatar', {enabled: showRobot.active}));
        settings.connect('changed::widgets', () => {const enabled = readConfig(settings).avatar.enabled; if (showRobot.active !== enabled) showRobot.active = enabled;});
        companion.add(showRobot);
        const weather = new Adw.PreferencesGroup({title: 'Weather', description: 'Forecasts are provided by Open-Meteo and refreshed every 15 minutes.'});
        everyday.add(weather);
        const city = new Adw.EntryRow({title: 'City (for example London, UK)', text: settings.get_string('weather-city'), show_apply_button: true});
        weather.add(city);
        const suggestions = new CitySuggestions(city, settings);
        weather.add(suggestions.widget);
        weather.add(new Adw.ActionRow({title: 'City suggestions',
            subtitle: 'Enter at least two characters. Search text is sent to Open-Meteo; location is not detected automatically.'}));
        window.connect('close-request', () => { suggestions.destroy(); return false; });
        const units = new Adw.ComboRow({title: 'Temperature units', model: Gtk.StringList.new(['Celsius · °C', 'Fahrenheit · °F']), selected: settings.get_string('weather-units') === 'fahrenheit' ? 1 : 0});
        units.connect('notify::selected', () => settings.set_string('weather-units', units.selected ? 'fahrenheit' : 'celsius'));
        weather.add(units);
        const resetLayout = new Adw.PreferencesGroup({title: 'Layout', description: 'Reset widget styling and positions. Your note and weather city are kept.'});
        desktop.add(resetLayout);
        const reset = new Gtk.Button({label: 'Reset to Pixel layout', css_classes: ['pill']});
        reset.connect('clicked', () => settings.set_string('widgets', '{}'));
        resetLayout.add(reset);
        const focus = new Adw.PreferencesGroup({title: 'Focus'});
        everyday.add(focus);
        const duration = new Adw.SpinRow({title: 'Session length', subtitle: 'Minutes · applies to your next reset',
            adjustment: new Gtk.Adjustment({lower: 1, upper: 180, step_increment: 1})});
        settings.bind('focus-minutes', duration, 'value', Gio.SettingsBindFlags.DEFAULT);
        focus.add(duration);
        const reminders = new Adw.PreferencesGroup({title:'Reminders',description:'Local reminders shown in the pill. Dates and times use your system timezone. Your note is kept separately.'});
        everyday.add(reminders);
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
        const notes = new Adw.PreferencesGroup({title: 'Note'});
        everyday.add(notes);
        const editor = new Gtk.TextView({wrap_mode: Gtk.WrapMode.WORD_CHAR,
            top_margin: 18, bottom_margin: 18, left_margin: 18, right_margin: 18,
            height_request: 150, hexpand: true});
        editor.buffer.set_text(settings.get_string('note'), -1);
        const frame = new Gtk.Frame({child: editor});
        notes.add(frame);
        editor.buffer.connect('changed', buffer => settings.set_string('note',
            buffer.get_text(buffer.get_start_iter(), buffer.get_end_iter(), false)));
        const themes = new Adw.PreferencesGroup({title: 'Themes',
            description: 'Export your styling, layout and note as a JSON file. Import it whenever you want a familiar desktop.'});
        appearance.add(themes);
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
            const page = new Adw.PreferencesPage({title: NAMES[id], vexpand: true});
            this._widgetPage(page, settings, id);
            const header = new Adw.HeaderBar({title_widget: new Gtk.Label({label: NAMES[id], css_classes: ['title']})});
            const back = new Gtk.Button({icon_name: 'go-previous-symbolic', tooltip_text: 'Back to widgets'});
            back.connect('clicked', () => window.close_subpage());
            header.pack_start(back);
            const subpage = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
            subpage.append(header);
            subpage.append(page);
            const row = new Adw.ActionRow({title: NAMES[id], activatable: true});
            row.add_prefix(new Gtk.Image({icon_name: icons[index], pixel_size: 20}));
            row.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
            row.connect('activated', () => window.present_subpage(subpage));
            widgetList.add(row);
        }
    }

    _updatesPage(window, page, settings) {
        const group = new Adw.PreferencesGroup({title: 'Forma updates',
            description: 'Studio checks GitHub on opening. Updates are installed only when you choose.'});
        page.add(group);
        const row = new Adw.ActionRow({title: `Forma · version ${this.metadata.version}`,
            subtitle: 'Check for updates', subtitle_lines: 0, use_markup: false});
        const check = new Gtk.Button({label: 'Check', valign: Gtk.Align.CENTER});
        const install = new Gtk.Button({label: 'Update', valign: Gtk.Align.CENTER, visible: false,
            css_classes: ['suggested-action']});
        row.add_suffix(check); row.add_suffix(install); group.add(row);
        const notifications = new Adw.SwitchRow({title: 'Update notifications',
            subtitle: 'Check GitHub periodically and notify about new releases'});
        settings.bind('update-notifications', notifications, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(notifications);
        const link = new Gtk.LinkButton({label: 'View releases', uri: RELEASE_PAGE, halign: Gtk.Align.START});
        group.add(link);
        const updater = new FormaUpdater(this.metadata.version);
        let closed = false, working = false, installing = false, candidate = null;
        const lookup = async () => {
            if (working) return;
            working = true; check.sensitive = false; install.visible = false;
            row.subtitle = 'Checking GitHub…';
            try {
                candidate = await updater.check();
                if (closed) return;
                if (candidate.newer) {
                    row.subtitle = `Version ${candidate.version} is available · installed ${this.metadata.version}`;
                    install.visible = true;
                } else row.subtitle = `Version ${this.metadata.version} is up to date`;
            } catch (error) {
                if (!closed) row.subtitle = `Could not check for updates: ${error.message}`;
            } finally {working = false; if (!closed) check.sensitive = true;}
        };
        check.connect('clicked', lookup);
        install.connect('clicked', async () => {
            if (working || !candidate?.newer) return;
            working = true; installing = true; check.sensitive = false; install.sensitive = false;
            row.subtitle = 'Downloading and checking the update…';
            try {
                await updater.install(candidate);
                if (!closed) {row.subtitle = 'Update installed. Log out and back in to use it.'; install.visible = false;}
            } catch (error) {
                if (!closed) row.subtitle = `Update failed: ${error.message}`;
            } finally {working = false; installing = false; if (!closed) {check.sensitive = true; install.sensitive = true;}}
        });
        window.connect('close-request', () => {
            if (installing) return true;
            closed = true; updater.destroy(); return false;
        });
        lookup();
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
            'On the desktop, double-click to flip between the calendar and media. In the panel, media has its own space.' : 'Changes appear immediately on your desktop.');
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
