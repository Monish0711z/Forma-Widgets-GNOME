// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {readText, listNames, symlinkTarget} from '../fileIO.js';
import {PerformanceService} from '../performance.js';

const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve(); return GLib.SOURCE_REMOVE;
}));
const check = (value, message) => { if (!value) throw new Error(message); };
const root = GLib.dir_make_tmp('forma-async-test-XXXXXX');
const cancel = new Gio.Cancellable();
try {
    GLib.file_set_contents(`${root}/fixture`, 'asynchronous fixture\n');
    Gio.File.new_for_path(`${root}/link`).make_symbolic_link('fixture', null);
    check(await readText(`${root}/fixture`, cancel) === 'asynchronous fixture', 'Async read failed');
    check((await listNames(root, cancel)).sort().join(',') === 'fixture,link', 'Async directory enumeration failed');
    check(await symlinkTarget(`${root}/link`, cancel) === 'fixture', 'Async symlink query failed');
    check(await readText(`${root}/missing`, cancel) === null, 'Missing files must remain unavailable');
    cancel.cancel();
    check(await readText(`${root}/fixture`, cancel) === null, 'Cancelled file read returned content');
    check((await listNames(root, cancel)).length === 0, 'Cancelled directory query returned content');

    let updates = 0;
    const early = new PerformanceService(() => updates++);
    early.destroy();
    await wait(100);
    check(updates === 0, 'Discovery updated the UI after destruction');

    const service = new PerformanceService(() => updates++);
    try {
        for (let i = 0; i < 100 && !service.state.memory; i++) await wait(100);
        check(service.state.memory?.total > 0 && service.state.cpu?.threads > 0, 'System snapshot never became available');
        await wait(100);
        await service.sample();
        check(Number.isFinite(service.state.cpu.usage), 'CPU snapshot delta unavailable');
        check(Number.isFinite(service.state.uptime), 'Uptime unavailable');
        const before = updates;
        const pending = service.sample();
        service.destroy();
        await pending;
        await wait(100);
        check(updates === before && service.timer === null && service.cancel.is_cancelled(), 'Sampling continued after destruction');
    } finally { service.destroy(); }
    print('ASYNC_IO_AND_METRICS_CANCELLATION_OK');
} finally {
    for (const filename of ['link', 'fixture']) Gio.File.new_for_path(`${root}/${filename}`).delete(null);
    Gio.File.new_for_path(root).delete(null);
}
