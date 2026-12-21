import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
const resource = Gio.Resource.load('/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource');
resource._register();
const {FormaUpdater} = await import('../updater.js');
const {RELEASE_API, RELEASE_PAGE, UPDATE_ASSET} = await import('../updateModel.js');
const dir = GLib.dir_make_tmp('forma-updater-qa-XXXXXX');
const marker = `${dir}/source.json`, localMetadata = `${dir}/metadata.json`;
const initial = JSON.stringify({uuid: 'forma-widgets@forma.desktop', version: 42, 'shell-version': ['51']});
const payload = new TextEncoder().encode('test update package');
const digest = GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, payload);
const nextMetadata = JSON.stringify({uuid: 'forma-widgets@forma.desktop', version: 43, 'shell-version': ['51']});
GLib.file_set_contents(localMetadata, initial);
const [, initialBytes] = GLib.file_get_contents(localMetadata);
GLib.file_set_contents(marker, JSON.stringify({source: 'github', metadataSha256: GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, initialBytes)}));
let installs = 0, packageMetadata = nextMetadata;
const release = {tag_name: 'v43', assets: [{name: UPDATE_ASSET, state: 'uploaded', size: payload.length,
    digest: `sha256:${digest}`, browser_download_url: `${RELEASE_PAGE}/download/v43/${UPDATE_ASSET}`}]};
const options = {markerPath: marker, metadataPath: localMetadata,
    fetch: async (_session, url) => url === RELEASE_API ? new TextEncoder().encode(JSON.stringify(release)) : payload,
    run: async args => {
        if (args[0] === 'unzip' && args[1] === '-Z1') return 'metadata.json\nextension.js\n';
        if (args[0] === 'unzip' && args[1] === '-p') return packageMetadata;
        if (args[0] === 'cp') return '';
        if (args[0] === 'gnome-extensions') {installs++; GLib.file_set_contents(localMetadata, nextMetadata); return '';}
        throw new Error('Unexpected command');
    }};
const updater = new FormaUpdater(42, options);
const candidate = await updater.check();
if (!candidate.newer || candidate.version !== 43) throw new Error('Update was not found');
packageMetadata = JSON.stringify({uuid: 'other@example.com', version: 43, 'shell-version': ['51']});
try {await updater.install(candidate); throw new Error('Invalid package accepted');} catch (error) {
    if (error.message === 'Invalid package accepted') throw error;
}
if (installs) throw new Error('Invalid package was installed');
packageMetadata = nextMetadata;
try {await updater.install({...candidate, digest: '0'.repeat(64)}); throw new Error('Bad checksum accepted');} catch (error) {
    if (error.message === 'Bad checksum accepted') throw error;
}
if (installs) throw new Error('Bad checksum was installed');
await updater.install(candidate);
if (installs !== 1) throw new Error('Update was not installed');
const [, updatedMarker] = GLib.file_get_contents(marker);
const [, updatedMetadata] = GLib.file_get_contents(localMetadata);
if (JSON.parse(new TextDecoder().decode(updatedMarker)).metadataSha256 !== GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, updatedMetadata))
    throw new Error('Update marker was not refreshed');
GLib.file_set_contents(marker, '{}');
try {await updater.install(candidate); throw new Error('Unmarked installation accepted');} catch (error) {
    if (error.message === 'Unmarked installation accepted') throw error;
}
if (installs !== 1) throw new Error('Unmarked installation was changed');
updater.destroy();
Gio.File.new_for_path(marker).delete(null); Gio.File.new_for_path(localMetadata).delete(null);
Gio.File.new_for_path(`${dir}/backups`).delete(null); Gio.File.new_for_path(dir).delete(null);
print('UPDATER_INSTALL_AND_REJECTION_PATHS_OK');
