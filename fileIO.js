// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export async function readText(path, cancellable) {
    try {
        const bytes = await new Promise((resolve, reject) => {
            Gio.File.new_for_path(path).load_contents_async(cancellable, (file, result) => {
                try { const [, data] = file.load_contents_finish(result); resolve(data); }
                catch (error) { reject(error); }
            });
        });
        return new TextDecoder().decode(bytes).trim();
    } catch { return null; }
}

export async function listNames(path, cancellable) {
    let directory;
    try {
        directory = await new Promise((resolve, reject) => {
            Gio.File.new_for_path(path).enumerate_children_async('standard::name',
                Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancellable, (file, result) => {
                    try { resolve(file.enumerate_children_finish(result)); }
                    catch (error) { reject(error); }
                });
        });
        const names = [];
        while (!cancellable.is_cancelled()) {
            const batch = await new Promise((resolve, reject) => {
                directory.next_files_async(64, GLib.PRIORITY_DEFAULT, cancellable, (enumerator, result) => {
                    try { resolve(enumerator.next_files_finish(result)); }
                    catch (error) { reject(error); }
                });
            });
            if (!batch.length) break;
            names.push(...batch.map(info => info.get_name()));
        }
        return names;
    } catch { return []; }
    finally {
        if (directory) await new Promise(resolve => {
            directory.close_async(GLib.PRIORITY_DEFAULT, null, (enumerator, result) => {
                try { enumerator.close_finish(result); } catch { /* Device removed. */ }
                resolve();
            });
        });
    }
}

export async function symlinkTarget(path, cancellable) {
    try {
        return await new Promise((resolve, reject) => {
            Gio.File.new_for_path(path).query_info_async('standard::symlink-target',
                Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, cancellable, (file, result) => {
                    try { resolve(file.query_info_finish(result).get_symlink_target()); }
                    catch (error) { reject(error); }
                });
        });
    } catch { return null; }
}
