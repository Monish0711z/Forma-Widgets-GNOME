import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
const resource = Gio.Resource.load('/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource');
resource._register();
const project = GLib.path_get_dirname(GLib.path_get_dirname(import.meta.url.slice(7)));
const {default: Prefs} = await import(`file://${project}/prefs.js`);
const [, bytes] = GLib.file_get_contents(`${project}/metadata.json`);
const metadata = JSON.parse(new TextDecoder().decode(bytes));
metadata.path = project;
metadata.dir = Gio.File.new_for_path(project);
const app = new Adw.Application({application_id: 'dev.forma.SmokeTest'});
app.connect('activate', () => {
    const win = new Adw.PreferencesWindow({application: app});
    const prefs = new Prefs(metadata);
    prefs.fillPreferencesWindow(win);
    win.present();
    print('FORMA_PREFERENCES_OK');
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
        const walk = (widget, visit) => {
            visit(widget);
            for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) walk(child, visit);
        };
        let updateRow = null, checkButton = null, notifySwitch = null;
        walk(win, widget => {
            if (widget instanceof Adw.ActionRow && widget.title.startsWith('Forma · version ')) updateRow = widget;
            if (widget instanceof Gtk.Button && widget.get_label() === 'Check') checkButton = widget;
            if (widget instanceof Adw.SwitchRow && widget.title === 'Update notifications') notifySwitch = widget;
        });
        if (!updateRow || !checkButton || !notifySwitch) throw new Error('Updater controls missing');
        const rows = [];
        walk(win, widget => { if (widget instanceof Adw.ActionRow && widget.activatable) rows.push(widget); });
        const names = ['Petal clock', 'Digital clock', 'Weather', 'Calendar', 'Focus', 'Note', 'System', 'Robot'];
        const widgetRows = names.map(name => rows.find(row => row.title === name));
        if (widgetRows.some(row => !row)) throw new Error('Widget navigation rows missing');
        const settings = prefs.getSettings(), original = settings.get_string('widgets'), note = settings.get_string('note');
        const config = JSON.parse(original); config.analog = {...config.analog, width: 400}; config.clock = {...config.clock, width: 400};
        settings.set_string('widgets', JSON.stringify(config));
        for (const [index, row] of widgetRows.entries()) {
            row.emit('activated');
            const buttons = [];
            walk(win, widget => { if (widget instanceof Gtk.Button && widget.get_label() === 'Reset') buttons.push(widget); });
            if (buttons.length !== 1) throw new Error(`Widget ${names[index]} has ${buttons.length} reset buttons`);
            if (index === 0) buttons[0].emit('clicked');
            win.close_subpage();
        }
        widgetRows[0].emit('activated');
        const reopened = [];
        walk(win, widget => { if (widget instanceof Gtk.Button && widget.get_label() === 'Reset') reopened.push(widget); });
        if (reopened.length !== 1) throw new Error('Widget page could not reopen');
        win.close_subpage();
        const after = JSON.parse(settings.get_string('widgets'));
        if (after.analog.width !== 220 || after.clock.width !== 400 || settings.get_string('note') !== note)
            throw new Error('Per-widget reset changed the wrong settings');
        settings.set_string('widgets', original);
        print('FORMA_PREFERENCES_RESET_BUTTONS_OK');
        const entries=[],allButtons=[];
        const collect=widget=>{if(widget instanceof Adw.EntryRow)entries.push(widget);if(widget instanceof Gtk.Button)allButtons.push(widget);
            for(let child=widget.get_first_child();child;child=child.get_next_sibling())collect(child);};
        collect(win);
        const title=entries.find(e=>e.title==='Reminder'),date=entries.find(e=>e.title.startsWith('Date ·')),
            time=entries.find(e=>e.title.startsWith('Time ·')),add=allButtons.find(b=>b.get_label()==='Add reminder');
        if(!title||!date||!time||!add)throw new Error('Reminder controls missing');
        const remindersOriginal=settings.get_string('reminders');settings.set_string('reminders','[]');
        const due=GLib.DateTime.new_now_local().add_minutes(10);title.text='QA reminder';date.text=due.format('%F');time.text=due.format('%H:%M');add.emit('clicked');
        if(JSON.parse(settings.get_string('reminders'))[0]?.title!=='QA reminder')throw new Error('Reminder was not saved');
        title.text='Invalid date';date.text='2026-02-30';add.emit('clicked');
        if(JSON.parse(settings.get_string('reminders')).length!==1)throw new Error('Invalid reminder date accepted');
        allButtons.length=0;collect(win);const done=allButtons.find(b=>b.get_label()==='Done');
        if(!done)throw new Error('Reminder completion control missing');done.emit('clicked');
        if(JSON.parse(settings.get_string('reminders')).length!==0||settings.get_string('note')!==note)throw new Error('Reminder completion changed personal content');
        settings.set_string('reminders',remindersOriginal);print('FORMA_REMINDER_EDITOR_OK');
        let about = null; walk(win, widget => { if (widget instanceof Adw.PreferencesPage && widget.title === 'About') about = widget; });
        if (!about) throw new Error('About page missing');
        win.set_visible_page(about);
        return GLib.SOURCE_REMOVE;
    });
});
app.run([]);
