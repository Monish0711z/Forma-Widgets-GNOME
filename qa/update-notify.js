import GLib from 'gi://GLib';
import {UpdateNotifier} from '../updateNotify.js';
import {UPDATE_ASSET, RELEASE_PAGE} from '../updateModel.js';
const values = {'update-notifications': true, 'notified-update-version': 0};
const settings = {get_boolean: key => values[key], get_int: key => values[key], set_int: (key, value) => {values[key] = value;}};
const asset = version => ({name: UPDATE_ASSET, state: 'uploaded', size: 123, digest: `sha256:${'a'.repeat(64)}`,
    browser_download_url: `${RELEASE_PAGE}/download/v${version}/${encodeURIComponent(UPDATE_ASSET)}`});
let version = 43, calls = 0, notices = [], gate = null;
const options = {isGithubInstall: async () => true, fetch: async () => {
    calls++;
    if (gate) await gate;
    return new TextEncoder().encode(JSON.stringify({tag_name: `v${version}`, assets: [asset(version)]}));
}};
const notifier = new UpdateNotifier(settings, 42, value => notices.push(value), options);
await notifier.check(); await notifier.check();
if (notices.join(',') !== '43' || values['notified-update-version'] !== 43) throw new Error('Release notification was not deduplicated');
values['update-notifications'] = false; notifier.sync();
const priorCalls = calls; await notifier.check();
if (calls !== priorCalls) throw new Error('Disabled notifications checked the network');
values['update-notifications'] = true; notifier.sync(); version = 44;
await notifier.check();
if (notices.join(',') !== '43,44') throw new Error('A newer release was not announced');
version = 45;
let resume; gate = new Promise(resolve => {resume = resolve;});
const pending = notifier.check();
while (calls === priorCalls + 1) await new Promise(resolve => GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {resolve(); return GLib.SOURCE_REMOVE;}));
values['update-notifications'] = false; notifier.sync(); resume(); await pending;
if (notices.join(',') !== '43,44') throw new Error('Cancelled notification was displayed');
notifier.destroy();
let unmarkedCalls = 0;
values['update-notifications'] = true;
const unmarked = new UpdateNotifier(settings, 42, () => {throw new Error('Unmarked installation notified');},
    {isGithubInstall: async () => false, fetch: async () => {unmarkedCalls++;}});
await unmarked.check(); unmarked.destroy();
if (unmarkedCalls !== 0) throw new Error('Unmarked installation checked GitHub');
print('UPDATE_NOTIFICATIONS_AND_CANCELLATION_OK');
