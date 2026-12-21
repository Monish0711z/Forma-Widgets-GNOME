// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import {RELEASE_API} from './updateModel.js';

Gio._promisify(Soup.Session.prototype, 'send_async', 'send_finish');
Gio._promisify(Gio.InputStream.prototype, 'read_bytes_async', 'read_bytes_finish');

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
    } finally {stream.close_async(GLib.PRIORITY_DEFAULT, null, null);}
}
