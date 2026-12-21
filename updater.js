// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import * as Config from 'resource:///org/gnome/Shell/Extensions/js/misc/config.js';
import {RELEASE_API, releaseInfo, validatePackageMetadata} from './updateModel.js';

Gio._promisify(Soup.Session.prototype, 'send_async', 'send_finish');
Gio._promisify(Gio.InputStream.prototype, 'read_bytes_async', 'read_bytes_finish');
Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async', 'communicate_utf8_finish');

const MAX_METADATA = 1024 * 1024;
const MARKER = GLib.build_filenamev([GLib.get_user_data_dir(), 'forma', 'github-install.json']);
const METADATA = GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions', 'forma-widgets@forma.desktop', 'metadata.json']);

export async function bytesFrom(session, url, limit, cancellable) {
    const message = Soup.Message.new('GET', url);
    message.request_headers.append('Accept', 'application/vnd.github+json');
    const stream = await session.send_async(message, GLib.PRIORITY_DEFAULT, cancellable);
    try {
        if (message.status_code === 404 && url === RELEASE_API) throw new Error('No GitHub release has been published yet.');
        if (message.status_code !== 200) throw new Error(`GitHub returned HTTP ${message.status_code}.`);
        const chunks = []; let size = 0;
        for (;;) {
            const bytes = await stream.read_bytes_async(65536, GLib.PRIORITY_DEFAULT, cancellable);
            const chunk = bytes.get_data();
            if (!chunk?.length) break;
            size += chunk.length;
            if (size > limit) throw new Error('The downloaded file is larger than expected.');
            chunks.push(chunk);
        }
        const result = new Uint8Array(size); let offset = 0;
        for (const chunk of chunks) {result.set(chunk, offset); offset += chunk.length;}
        return result;
    } finally {stream.close(null);}
}

async function command(args, cancel) {
    const process = Gio.Subprocess.new(args, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    try {
        const [stdout, stderr] = await process.communicate_utf8_async(null, cancel);
        if (!process.get_successful()) throw new Error(stderr.trim() || 'The update command failed.');
        return stdout;
    } catch (error) { process.force_exit(); throw error; }
}

function localSourceMatches(markerPath, metadataPath) {
    try {
        const [, marker] = GLib.file_get_contents(markerPath);
        const [, metadata] = GLib.file_get_contents(metadataPath);
        const source = JSON.parse(new TextDecoder().decode(marker));
        return source.source === 'github' && source.metadataSha256 === GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, metadata);
    } catch {return false;}
}

export class FormaUpdater {
    constructor(installedVersion, options = {}) {
        this.installedVersion = Number(installedVersion);
        this.markerPath = options.markerPath ?? MARKER;
        this.metadataPath = options.metadataPath ?? METADATA;
        this.fetch = options.fetch ?? bytesFrom;
        this.run = options.run ?? command;
        this.session = new Soup.Session({timeout: 20, user_agent: 'Forma-Studio-Updater'});
        this.cancel = new Gio.Cancellable();
    }
    async check() {
        const bytes = await this.fetch(this.session, RELEASE_API, MAX_METADATA, this.cancel);
        return releaseInfo(JSON.parse(new TextDecoder().decode(bytes)), this.installedVersion);
    }
    async install(release) {
        if (!localSourceMatches(this.markerPath, this.metadataPath)) throw new Error('This installation is not marked as a GitHub installation. Use your existing extension manager or reinstall Forma from its GitHub repository.');
        const bytes = await this.fetch(this.session, release.url, release.size, this.cancel);
        if (bytes.length !== release.size || GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, bytes) !== release.digest)
            throw new Error('The package checksum does not match the GitHub release.');
        const directory = GLib.dir_make_tmp('forma-update-XXXXXX');
        const file = Gio.File.new_for_path(GLib.build_filenamev([directory, 'update.zip']));
        try {
            file.replace_contents(bytes, null, false, Gio.FileCreateFlags.PRIVATE, null);
            const entries = (await this.run(['unzip', '-Z1', file.get_path()], this.cancel)).split('\n').filter(Boolean);
            if (entries.filter(name => name === 'metadata.json').length !== 1 || entries.some(name => name.startsWith('/') || name.split('/').includes('..') || name.includes('\\')))
                throw new Error('The extension package contains invalid paths.');
            const data = await this.run(['unzip', '-p', file.get_path(), 'metadata.json'], this.cancel);
            const metadata = JSON.parse(data);
            if (!validatePackageMetadata(metadata, release.version, Config.PACKAGE_VERSION.split('.')[0]))
                throw new Error('The package does not match this Forma version or your GNOME Shell version.');
            const extensionPath = GLib.path_get_dirname(this.metadataPath);
            const backupDir = GLib.build_filenamev([GLib.path_get_dirname(this.markerPath), 'backups']);
            GLib.mkdir_with_parents(backupDir, 0o700);
            const backupPath = GLib.build_filenamev([backupDir, `forma-${GLib.uuid_string_random()}`]);
            await this.run(['cp', '-a', '--', extensionPath, backupPath], this.cancel);
            try {
                await this.run(['gnome-extensions', 'install', '--force', file.get_path()], this.cancel);
                const [, installed] = GLib.file_get_contents(this.metadataPath);
                const marker = JSON.stringify({source: 'github', metadataSha256: GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, installed)});
                Gio.File.new_for_path(this.markerPath).replace_contents(marker, null, false, Gio.FileCreateFlags.PRIVATE, null);
            } catch (error) {
                try {
                    const current = Gio.File.new_for_path(extensionPath);
                    if (current.query_exists(null))
                        current.move(Gio.File.new_for_path(`${backupPath}.failed`), Gio.FileCopyFlags.NONE, null, null);
                    Gio.File.new_for_path(backupPath).move(current, Gio.FileCopyFlags.NONE, null, null);
                } catch (restoreError) {
                    throw new Error(`Update failed: ${error.message} Backup could not be restored automatically; it is at ${backupPath}.`);
                }
                throw new Error(`Update failed: ${error.message} The previous installation was restored.`);
            }
        } finally {try {file.delete(null);} catch {} try {Gio.File.new_for_path(directory).delete(null);} catch {}}
    }
    destroy() {this.cancel.cancel(); this.session.abort();}
}
