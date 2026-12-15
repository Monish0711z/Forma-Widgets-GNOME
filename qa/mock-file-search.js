import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const providerInfo = `<node><interface name="org.gnome.Shell.SearchProvider2">
  <method name="GetInitialResultSet"><arg type="as" direction="in"/><arg type="as" direction="out"/></method>
  <method name="GetResultMetas"><arg type="as" direction="in"/><arg type="aa{sv}" direction="out"/></method>
  <method name="ActivateResult"><arg type="s" direction="in"/><arg type="as" direction="in"/><arg type="u" direction="in"/></method>
  <method name="GetOpenedFile"><arg type="s" direction="out"/></method>
</interface></node>`;

const fileId = 'file:///tmp/forma-qa-report.txt';
let openedFile = '';
const provider = Gio.DBusExportedObject.wrapJSObject(providerInfo, {
    GetInitialResultSet(terms) {
        return terms.join(' ') === 'forma qa report' ? [fileId] : [];
    },
    GetResultMetas(ids) {
        return ids.map(id => ({
            id: new GLib.Variant('s', id),
            name: new GLib.Variant('s', 'Forma QA report.txt'),
        }));
    },
    ActivateResult(id) {
        openedFile = id;
    },
    GetOpenedFile() {
        return openedFile;
    },
});
provider.export(Gio.DBus.session, '/org/gnome/Nautilus/SearchProvider');
Gio.bus_own_name_on_connection(Gio.DBus.session, 'org.gnome.Nautilus', Gio.BusNameOwnerFlags.NONE, null, null);
new GLib.MainLoop(null, false).run();
