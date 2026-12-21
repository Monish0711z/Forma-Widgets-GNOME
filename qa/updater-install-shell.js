import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
const resource = Gio.Resource.load('/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource');
resource._register();
const {FormaUpdater} = await import('../updater.js');
const {RELEASE_API, RELEASE_PAGE, UPDATE_ASSET} = await import('../updateModel.js');
const [, archive] = GLib.file_get_contents(ARGV[0]);
const current = Number(ARGV[1]), next = current + 1;
const digest = GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, archive);
const release = {tag_name: `v${next}`, assets: [{name: UPDATE_ASSET, state: 'uploaded', size: archive.length,
    digest: `sha256:${digest}`, browser_download_url: `${RELEASE_PAGE}/download/v${next}/${UPDATE_ASSET}`}]};
const fetch = async (_session, url) => url === RELEASE_API ? new TextEncoder().encode(JSON.stringify(release)) : archive;
const path = GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell/extensions/forma-widgets@forma.desktop/metadata.json']);
const failing = new FormaUpdater(current, {fetch, run: async (args, cancel) => {
    if (args[0] === 'gnome-extensions') {
        Gio.File.new_for_path(path).delete(null);
        throw new Error('Simulated install failure');
    }
    const process = Gio.Subprocess.new(args, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    const [out, err] = await process.communicate_utf8_async(null, cancel);
    if (!process.get_successful()) throw new Error(err);
    return out;
}});
const candidate = await failing.check();
try {await failing.install(candidate); throw new Error('Failure was ignored');} catch (error) {
    if (!error.message.includes('previous installation was restored')) throw error;
}
const [, before] = GLib.file_get_contents(path);
if (JSON.parse(new TextDecoder().decode(before)).version !== current) throw new Error('Previous installation was not restored');
failing.destroy();
print('UPDATER_RESTORE_ON_FAILURE_OK');
const updater = new FormaUpdater(current, {fetch});
await updater.install(candidate);
const [, bytes] = GLib.file_get_contents(path);
if (JSON.parse(new TextDecoder().decode(bytes)).version !== next) throw new Error('Installed version did not change');
updater.destroy();
print('UPDATER_REAL_INSTALL_OK');
