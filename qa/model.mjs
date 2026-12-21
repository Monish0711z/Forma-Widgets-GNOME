import assert from 'node:assert/strict';
import {readConfig, snapPosition, arrangePosition, overlaps, resizeBounds, panelRows, filledPanelRows, dashboardLayout, panelPillVisible, pillGreeting, panelGeometry, panelWorkArea, DASHBOARD, resetWidget, GRID, defaults, IDS, preserveLegacyDefaults} from '../model.js';
const settings = value => ({get_string: () => value});
const bad = readConfig(settings(JSON.stringify({weather:{width:2,height:99999,shape:'evil',background:'url(file:///etc/passwd)',font:'A"; color:red;',scale:null}, clock:{x:-20}})));
assert.equal(bad.weather.width, 180);
assert.equal(bad.weather.height, 800);
assert.equal(bad.weather.shape, defaults('weather').shape);
assert.equal(bad.weather.background, defaults('weather').background);
assert.ok(!bad.weather.font.includes(';'));
assert.equal(bad.clock.x, 0);
assert.equal(Object.keys(readConfig(settings('not-json'))).length, IDS.length);
assert.deepEqual(IDS.filter(id => defaults(id).enabled), ['clock', 'weather', 'calendar']);
const legacyValues = {'design-version': 2, widgets: JSON.stringify({clock: {enabled: false, x: 100}, weather: {width: 400}}), 'panel-mode': true};
const legacyStore = {
    get_int: key => legacyValues[key], get_string: key => legacyValues[key],
    get_user_value: key => Object.hasOwn(legacyValues, key) ? legacyValues[key] : null,
    set_boolean: (key, value) => {legacyValues[key] = value;},
    set_string: (key, value) => {legacyValues[key] = value;},
    set_int: (key, value) => {legacyValues[key] = value;},
};
preserveLegacyDefaults(legacyStore);
const legacyWidgets = JSON.parse(legacyValues.widgets);
assert.equal(legacyWidgets.clock.enabled, false);
assert.equal(legacyWidgets.clock.x, 100);
assert.equal(legacyWidgets.weather.width, 400);
assert.equal(legacyWidgets.weather.enabled, true);
assert.equal(legacyWidgets.analog.enabled, true);
assert.equal(legacyValues['panel-mode'], true);
assert.equal(legacyValues['use-24h'], true);
assert.equal(legacyValues['adaptive-colors'], false);
assert.equal(legacyValues['design-version'], 3);
const frozenLegacy = JSON.stringify(legacyValues); preserveLegacyDefaults(legacyStore);
assert.equal(JSON.stringify(legacyValues), frozenLegacy);

const monitor = {width:1440,height:900};
assert.deepEqual(snapPosition(492,80,220,220,monitor,[{x:250,y:80,width:220,height:220}],true), {x:490,y:80});
assert.deepEqual(snapPosition(-500,2000,220,220,monitor,[],false), {x:16,y:664});
assert.deepEqual(arrangePosition(53, 77, 220, 220, monitor), {x:64, y:72});
const occupied = [{x:64, y:72, width:220, height:220}];
const relocated = arrangePosition(64, 72, 220, 220, monitor, occupied);
assert.ok(relocated && !overlaps({...relocated, width:220, height:220}, occupied[0]));
assert.equal((relocated.x - GRID.x) % GRID.size, 0);
assert.equal((relocated.y - GRID.y) % GRID.size, 0);
assert.deepEqual(arrangePosition(83.5, 95.25, 220, 220, monitor, [], false), {x:83.5, y:95.25});
assert.equal(arrangePosition(100, 100, 220, 220, {width:200, height:200}), null);
assert.equal(arrangePosition(100, 100, 220, 220, monitor, [{x:0,y:0,...monitor}]), null);
assert.equal(overlaps({x:0,y:0,width:100,height:100}, {x:112,y:0,width:100,height:100}), false);
for (const snap of [true, false]) {
    for (const display of [{width:800,height:600}, monitor, {width:1920,height:1080}]) {
        const cards = [];
        for (let i = 0; i < 12; i++) {
            const width = 180 + i * 7.25, height = 120 + i * 9.5;
            const p = arrangePosition(200 + i * 11, 150 + i * 7, width, height, display, cards, snap);
            if (!p) continue;
            const card = {...p, width, height};
            assert.ok(p.x >= GRID.x && p.y >= GRID.y);
            assert.ok(p.x + width <= display.width - GRID.margin);
            assert.ok(p.y + height <= display.height - GRID.margin);
            assert.ok(cards.every(other => !overlaps(card, other)));
            if (snap) {
                assert.equal((p.x - GRID.x) % GRID.size, 0);
                assert.equal((p.y - GRID.y) % GRID.size, 0);
            }
            cards.push(card);
        }
    }
}
console.log('Settings validation, grid placement, clearance, scaled bounds and full displays passed.');
const rect = {x:100,y:100,width:220,height:220};
const limits = {minWidth:180,maxWidth:640,minHeight:120,maxHeight:800};
assert.deepEqual(resizeBounds(rect,50,30,'se',limits), {x:100,y:100,width:270,height:250});
assert.deepEqual(resizeBounds(rect,50,30,'nw',limits), {x:140,y:130,width:180,height:190});
assert.deepEqual(resizeBounds(rect,5000,-5000,'ne',limits), {x:100,y:-480,width:640,height:800});
assert.deepEqual(resizeBounds(rect,-5000,5000,'sw',limits), {x:-320,y:100,width:640,height:800});
const rows = panelRows([{id:'a',width:220,height:220,scale:1}, {id:'b',width:220,height:304,scale:1},
    {id:'c',width:640,height:800,scale:1.6}], 580);
assert.equal(rows.length, 2);
assert.equal(rows[0].height,304);
assert.equal(rows[0].items[1].x,232);
assert.equal(rows[1].items[0].scale,580/640);
assert.equal(panelRows([],580).length,0);
for (const width of [200,360,580]) {
    const packed = panelRows(IDS.map(id=>({...defaults(id),id,scale:1})),width);
    for (const row of packed) {
        const bounds = row.items.map(c=>({x:c.x,y:0,width:c.width*c.scale,height:c.height*c.scale}));
        assert.ok(bounds.every(c=>c.x>=0&&c.x+c.width<=width));
        assert.ok(bounds.every((c,i)=>bounds.slice(i+1).every(other=>!overlaps(c,other))));
    }
}
console.log('Anchored resizing, minimum/maximum sizes, panel packing and narrow displays passed.');
for (const id of IDS) {
    const values = {widgets: JSON.stringify(Object.fromEntries(IDS.map(key => [key, {...defaults(key), width: 500, height: 500,
        font: 'Sans', inPanel: false, panelOrder: 50, enabled: false}]))), note: 'Keep this note', 'weather-city': 'London'};
    const store = {get_string: key => values[key], set_string: (key, value) => {values[key] = value;}};
    const before = readConfig(store); resetWidget(store, id); const after = readConfig(store);
    assert.deepEqual(after[id], defaults(id));
    for (const other of IDS.filter(key => key !== id)) assert.deepEqual(after[other],before[other]);
    assert.equal(values.note,'Keep this note'); assert.equal(values['weather-city'],'London');
}
for (const work of [{x:0,y:32,width:1440,height:968},{x:1920,y:64,width:800,height:536},{x:0,y:32,width:360,height:568}]) {
    const g = panelGeometry(work);
    assert.equal(g.x + g.width / 2, work.x + work.width / 2);
    assert.equal(g.y,work.y+10);
    assert.ok(g.width <= work.width-32 && g.height <= work.height-32);
}
const dashboard = Object.values(DASHBOARD);
assert.ok(dashboard.every((a,i)=>dashboard.slice(i+1).every(b=>!overlaps(a,b))));
console.log('Per-widget resets preserve other widgets and content; top-center dashboard geometry passed.');
for (let mask = 1; mask < 32; mask++) {
    const ids = ['weather','avatar','clock','calendar','system'].filter((_,i)=>mask & (1<<i));
    const slots = Object.values(dashboardLayout(ids));
    const area = slots.reduce((sum, r)=>sum+r.width*r.height,0);
    assert.ok(area > 868*456*0.9);
    assert.ok(slots.every(r=>r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.x+r.width<=868+0.001&&r.y+r.height<=456));
    assert.ok(slots.every((r,i)=>slots.slice(i+1).every(other=>!overlaps(r,other,0))));
}
for (const width of [320,580,868]) {
    const rows = filledPanelRows(IDS.map(id=>({...defaults(id),id,scale:1})),width,456);
    for (const row of rows) {
        const last=row.items.at(-1);
        assert.ok(Math.abs(last.x+last.width*last.scale-width)<0.001);
        assert.ok(row.items.every(item=>Math.abs(item.height*item.scale-row.height)<0.001));
    }
}
assert.equal(panelPillVisible({visible:true,open:false,fullscreen:false}),true);
for (const state of [{visible:false,open:false,fullscreen:false},{visible:true,open:true,fullscreen:false},{visible:true,open:false,fullscreen:true,playingSpotify:true}])
    assert.equal(panelPillVisible(state),false);
let greeting=pillGreeting(null,0,true);assert.equal(greeting.message,'');
greeting=pillGreeting(greeting.state,12000,true);assert.equal(greeting.message,'You there? ✦');
const expired=pillGreeting(greeting.state,16000,true);assert.equal(expired.message,'');
assert.ok(expired.state.nextAt>=192000);
assert.equal(pillGreeting(greeting.state,13000,false).message,'');
assert.notEqual(pillGreeting(expired.state,192000,true).message,greeting.message);
console.log('Dashboard filling, fullscreen pill rules and sparse greeting timing passed.');

{
    const monitor = {x: 0, y: 0, width: 1920, height: 1080};
    const reserved = {x: 0, y: 32, width: 1920, height: 968};
    const area = panelWorkArea(reserved, monitor, 32);
    assert.equal(area.y, 0);
    assert.equal(area.y + area.height, 1000);
    assert.equal(reserved.y, 32);
    // GI boxed rectangles expose coordinates through inherited accessors.
    assert.deepEqual(panelWorkArea(Object.create(reserved), monitor, 32), area);
    const topDock = panelWorkArea({...reserved, y: 96, height: 904}, monitor, 32);
    assert.equal(topDock.y, 96);
    assert.equal(topDock.y + topDock.height, 1000);
    const secondary = panelWorkArea({x: 1920, y: 232, width: 1280, height: 768},
        {x: 1920, y: 200, width: 1280, height: 900}, 32);
    assert.equal(secondary.y, 200);
    assert.deepEqual(panelWorkArea(reserved, monitor, 0), reserved);
    assert.equal(panelWorkArea({...reserved, y: 0}, monitor, 32).y, 0);
    console.log('Panel anchoring preserves dock reservations and monitor origins.');
}
