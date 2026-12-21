// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {RELEASE_API, releaseInfo} from './updateModel.js';
import {bytesFrom} from './updateTransport.js';

async function readBytes(path, cancel) {
    return await new Promise((resolve, reject) => {
        Gio.File.new_for_path(path).load_contents_async(cancel, (file, result) => {
            try {const [, data] = file.load_contents_finish(result); resolve(data);} catch (error) {reject(error);}
        });
    });
}

async function isGithubInstall(cancel) {
    const data = GLib.get_user_data_dir();
    const markerPath = GLib.build_filenamev([data, 'forma', 'github-install.json']);
    const metadataPath = GLib.build_filenamev([data, 'gnome-shell', 'extensions', 'forma-widgets@forma.desktop', 'metadata.json']);
    try {
        const [marker, metadata] = await Promise.all([readBytes(markerPath, cancel), readBytes(metadataPath, cancel)]);
        const source = JSON.parse(new TextDecoder().decode(marker));
        return source.source === 'github' && source.metadataSha256 === GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, metadata);
    } catch {return false;}
}

export class UpdateNotifier {
    constructor(settings, version, notify, options = {}) {
        this.settings = settings;
        this.version = Number(version);
        this.notify = notify;
        this.isGithubInstall = options.isGithubInstall ?? isGithubInstall;
        this.fetch = options.fetch ?? bytesFrom;
        this.session = new Soup.Session({timeout: 20, user_agent: 'Forma-Update-Notifier'});
        this.sync();
    }

    sync() {
        if (this.initialTimer) GLib.source_remove(this.initialTimer);
        if (this.intervalTimer) GLib.source_remove(this.intervalTimer);
        this.initialTimer = this.intervalTimer = null;
        this.cancel?.cancel();
        this.cancel = new Gio.Cancellable();
        if (!this.settings?.get_boolean('update-notifications')) return;
        this.initialTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 20, () => {
            this.initialTimer = null; this.check(); return GLib.SOURCE_REMOVE;
        });
        this.intervalTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 6 * 60 * 60, () => {
            this.check(); return GLib.SOURCE_CONTINUE;
        });
    }

    async check() {
        const cancel = this.cancel;
        if (!this.settings?.get_boolean('update-notifications') || !cancel || cancel.is_cancelled() || this.checking) return;
        this.checking = true;
        try {
            if (!await this.isGithubInstall(cancel) || cancel.is_cancelled()) return;
            const bytes = await this.fetch(this.session, RELEASE_API, 1024 * 1024, cancel);
            const release = releaseInfo(JSON.parse(new TextDecoder().decode(bytes)), this.version);
            if (cancel.is_cancelled() || cancel !== this.cancel || !this.settings?.get_boolean('update-notifications')) return;
            if (release.newer && release.version <= 2147483647 && release.version > this.settings.get_int('notified-update-version')) {
                this.notify(release.version);
                this.settings.set_int('notified-update-version', release.version);
            }
        } catch { /* Offline, no release, rate limits and cancellation are retried later. */ }
        finally {this.checking = false;}
    }

    destroy() {
        if (this.initialTimer) GLib.source_remove(this.initialTimer);
        if (this.intervalTimer) GLib.source_remove(this.intervalTimer);
        this.initialTimer = this.intervalTimer = null;
        this.cancel?.cancel(); this.session.abort();
        this.settings = this.notify = null;
    }
}
