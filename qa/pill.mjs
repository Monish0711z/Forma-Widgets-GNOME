import assert from 'node:assert/strict';
import {readReminders,reminderTime,nextReminder,focusCountdown,parseQuickReminder} from '../pillModel.js';
assert.deepEqual(readReminders('broken'),[]);assert.deepEqual(readReminders('{}'),[]);
const reminders=readReminders(JSON.stringify([{id:'late',title:' Later ',due:2000},{id:'early',title:'Earlier',due:1200},
    {id:'',title:'Bad',due:2000},{id:'bad',title:'',due:2000},{id:'far',title:'Bad',due:1e20}]));
assert.equal(reminders.length,2);assert.equal(reminders[1].title,'Later');assert.equal(nextReminder(reminders,1100).id,'early');
assert.equal(nextReminder(reminders,2150).id,'late');assert.equal(nextReminder(reminders,3000),null);
assert.equal(reminderTime('2026-02-30','12:00'),null);assert.equal(reminderTime('2026-12-20','24:00'),null);
assert.equal(reminderTime('2026-12-20','23:60'),null);assert.equal(reminderTime('bad','14:30'),null);
const due=reminderTime('2027-01-05','14:30'),date=new Date(due*1000);
assert.equal(date.getFullYear(),2027);assert.equal(date.getMonth(),0);assert.equal(date.getDate(),5);assert.equal(date.getHours(),14);assert.equal(date.getMinutes(),30);
let focus=focusCountdown(1100,1500,25,1000);assert.equal(focus.kind,'running');assert.equal(focus.title,'Focus · 1:40');assert.ok(focus.progress>0&&focus.progress<1);
focus=focusCountdown(0,90,25,1010,focus.state);assert.equal(focus.kind,'paused');assert.equal(focus.title,'Focus paused · 1:30');
focus=focusCountdown(1110,90,25,1020,focus.state);assert.equal(focus.kind,'running');
focus=focusCountdown(0,0,25,1111,focus.state);assert.equal(focus.kind,'complete');
focus=focusCountdown(0,0,25,1122,focus.state);assert.equal(focus.kind,'idle');
assert.equal(focusCountdown(0,1500,25,1000).kind,'idle');
assert.equal(focusCountdown(0,1500,30,1000).kind,'idle');
assert.equal(focusCountdown(0,1500,25,1113,{completedUntil:1120}).kind,'idle');
assert.equal(nextReminder(reminders, 1750).id, 'late');
assert.equal(nextReminder(reminders, 2001).id, 'late');
assert.equal(focusCountdown(100, 0, 25, 1100).kind, 'idle');
console.log('Reminder validation/order/expiry/local-time parsing and focus running/paused/completion/reset states passed.');
assert.deepEqual(parseQuickReminder('remind 20m Stretch'), {title: 'Stretch', minutes: 20});
assert.deepEqual(parseQuickReminder('Remind me in 2 hours Call home'), {title: 'Call home', minutes: 120});
for (const bad of ['remind 0m Hello', 'remind 25h Too late', 'remind 5m ', 'remind 2h ' + 'x'.repeat(121)])
    assert.equal(parseQuickReminder(bad), null);
console.log('Quick reminder units, limits and title preservation passed.');
