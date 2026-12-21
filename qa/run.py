"""Isolated GNOME smoke test; run with dbus-run-session -- python3 qa/run.py."""
import json
import os
from pathlib import Path
import shutil
import sys
import subprocess
import tempfile
import time
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

lyrics_requests = []
class LyricsFixture(BaseHTTPRequestHandler):
    def do_GET(self):
        query = parse_qs(urlparse(self.path).query); lyrics_requests.append(query)
        if query.get('track_name') == ['Late Night Signals']:
            payload = {'syncedLyrics': '[00:00.00]A fixture made for testing\n[01:00.00]Every tile finds its place\n[01:12.00]Another original fixture line', 'instrumental': False}
            self.send_response(200)
        else:
            payload = {'code': 404, 'message': 'Fixture has no lyrics'}; self.send_response(404)
        self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(json.dumps(payload).encode())
    def log_message(self, *args): pass

lyrics_server = ThreadingHTTPServer(('127.0.0.1', 0), LyricsFixture)
threading.Thread(target=lyrics_server.serve_forever, daemon=True).start()

project = Path(__file__).resolve().parent.parent
work = Path(tempfile.mkdtemp(prefix='forma-qa-'))
os.environ.update(XDG_CONFIG_HOME=str(work / 'config'), XDG_DATA_HOME=str(work / 'data'), XDG_CACHE_HOME=str(work / 'cache'),
                  GSETTINGS_BACKEND='keyfile', NO_AT_BRIDGE='1',
                  GI_TYPELIB_PATH='/usr/lib64/gnome-shell:/usr/lib64/gnome-shell/girepository-1.0:/usr/lib64/mutter-51',
                  LD_LIBRARY_PATH='/usr/lib64/gnome-shell')
uuid = 'forma-widgets@forma.desktop'
extension = work / 'data/gnome-shell/extensions' / uuid
if '--bundle' in sys.argv:
    import zipfile
    bundle = Path(sys.argv[sys.argv.index('--bundle') + 1]).resolve()
    with zipfile.ZipFile(bundle) as archive:
        archive.extractall(extension)
    subprocess.run(['glib-compile-schemas', '--strict', str(extension / 'schemas')], check=True)
else:
    shutil.copytree(project, extension, ignore=shutil.ignore_patterns('qa', 'dist', '*.zip', '.git'))
(extension / 'forma.js').write_text((extension / 'extension.js').read_text())
(extension / 'extension.js').write_text('''
import Forma from './forma.js';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
export default class Test extends Forma {
    enable() {
        global.context.unsafe_mode = true;
        super.enable();
        GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 6, () => {
            Main.overview.hide();
            global.context.unsafe_mode = true;
            return GLib.SOURCE_REMOVE;
        });
    }
}
''')
enabled = [uuid]
if '--dhruva' in sys.argv:
    dock = 'dhruva@narkagni'
    dock_dir = extension.parent / dock
    shutil.copytree(Path.home() / '.local/share/gnome-shell/extensions' / dock, dock_dir)
    enabled.insert(0, dock)
    def hybrid(value):
        subprocess.run(['gsettings', '--schemadir', str(dock_dir / 'schemas'), 'set',
                        'org.gnome.shell.extensions.dhruva', 'hybrid-panel-mode', value], check=True)
    hybrid('true')
if '--dash-to-dock' in sys.argv:
    dock = 'dash-to-dock@micxgx.gmail.com'
    dock_dir = extension.parent / dock
    shutil.copytree(Path('/usr/share/gnome-shell/extensions') / dock, dock_dir)
    for key, value in [('autohide-in-fullscreen', 'false'), ('dock-position', 'BOTTOM')]:
        subprocess.run(['gsettings', 'set', 'org.gnome.shell.extensions.dash-to-dock', key, value], check=True)
subprocess.run(['gsettings', 'set', 'org.gnome.shell', 'enabled-extensions', str(enabled)], check=True)
subprocess.run(['gsettings', 'set', 'org.gnome.shell', 'welcome-dialog-last-shown-version', '51.1'], check=True)
for key, value in [('picture-uri', ''), ('picture-uri-dark', ''), ('primary-color', '#ede9e0'), ('secondary-color', '#e2e6d8'), ('color-shading-type', 'vertical'), ('picture-options', 'none')]:
    subprocess.run(['gsettings','set','org.gnome.desktop.background',key,value],check=True)
subprocess.run(['gsettings','set','org.gnome.desktop.interface','enable-animations','false'],check=True)
subprocess.run(['gsettings','set','org.gnome.desktop.interface','enable-hot-corners','false'],check=True)
log = open(project / 'qa/shell.log', 'w')
file_search = None
if '--dock-stress' in sys.argv:
    file_search = subprocess.Popen(['gjs', '-m', str(project / 'qa/mock-file-search.js')], stdout=log, stderr=log)
shell = subprocess.Popen(['gnome-shell', '--headless', '--wayland', '--no-x11',
                          '--virtual-monitor=1440x1000', *(['--virtual-monitor=1280x900'] if '--two-displays' in sys.argv else []), '--wayland-display=forma-test'], stdout=log, stderr=log)
prefs = None

def evaluate(code):
    result = subprocess.run(['gdbus', 'call', '--session', '--dest', 'org.gnome.Shell',
                            '--object-path', '/org/gnome/Shell', '--method', 'org.gnome.Shell.Eval', code],
                           text=True, capture_output=True, timeout=15)
    print(result.stdout or result.stderr, flush=True)
    if result.returncode or result.stdout.startswith('(false,') or result.stdout.strip() == "(true, 'false')":
        raise RuntimeError('GNOME smoke check failed: ' + (result.stdout or result.stderr))
    return result.stdout

def screenshot(name):
    return evaluate("(async()=>{ const stream=Gio.File.new_for_path('" + str(project / 'qa' / name) +
                    "').replace(null,false,Gio.FileCreateFlags.REPLACE_DESTINATION,null); "
                    "const result=await new Shell.Screenshot().screenshot(false,stream); stream.close(null); return result; })()")

try:
    if '--notifications-only' in sys.argv:
        time.sleep(8)
        evaluate("global.forma=Main.extensionManager.lookup('forma-widgets@forma.desktop').stateObj;global.n=global.forma._updateNotifier;global.notices=[];global.n.notify=v=>global.notices.push(v);global.n.isGithubInstall=async()=>true;global.n.fetch=async()=>new TextEncoder().encode(JSON.stringify({tag_name:'v44',assets:[{name:'forma-widgets@forma.desktop.shell-extension.zip',state:'uploaded',size:100,digest:'sha256:'+'a'.repeat(64),browser_download_url:'https://github.com/Monish0711z/Forma-Widgets-GNOME/releases/download/v44/forma-widgets%40forma.desktop.shell-extension.zip'}]}));global.n.check();true")
        time.sleep(0.5)
        evaluate("global.notices.join(',')==='44' && global.forma._settings.get_int('notified-update-version')===44")
        evaluate("global.n.check();true")
        time.sleep(0.3)
        evaluate("global.notices.join(',')==='44'")
        evaluate("global.forma._settings.set_boolean('update-notifications',false);global.n.check();true")
        time.sleep(0.3)
        evaluate("global.notices.join(',')==='44' && global.n.initialTimer===null && global.n.intervalTimer===null")
        print('SHELL_UPDATE_NOTIFICATION_OK', flush=True)
        raise SystemExit(0)
    if '--update-install-only' in sys.argv:
        import hashlib
        import zipfile
        time.sleep(8)
        update = work / 'fixture-update.zip'
        current_version = json.loads((extension / 'metadata.json').read_text())['version']
        with zipfile.ZipFile(bundle) as source, zipfile.ZipFile(update, 'w') as target:
            for entry in source.infolist():
                data = source.read(entry.filename)
                if entry.filename == 'metadata.json':
                    metadata = json.loads(data)
                    metadata['version'] = current_version + 1
                    metadata['version-name'] = str(current_version + 1)
                    data = json.dumps(metadata).encode()
                target.writestr(entry, data)
        installed_metadata = extension / 'metadata.json'
        marker = work / 'data/forma/github-install.json'
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text(json.dumps({'source': 'github', 'metadataSha256': hashlib.sha256(installed_metadata.read_bytes()).hexdigest()}))
        subprocess.run(['gjs', '-m', str(project / 'qa/updater-install-shell.js'), str(update), str(current_version)], check=True, timeout=30)
        raise SystemExit(0)
    if '--prefs-only' in sys.argv:
        time.sleep(8)
        evaluate("global.forma=Main.extensionManager.lookup('forma-widgets@forma.desktop').stateObj;global.s=global.forma._settings;global.s.get_boolean('panel-mode') && global.s.get_boolean('visible') && global.s.get_boolean('locked') && global.s.get_boolean('snap') && !global.s.get_boolean('resize-mode') && !global.s.get_boolean('use-24h') && global.s.get_boolean('adaptive-colors') && global.s.get_boolean('adaptive-blur') && global.s.get_boolean('adaptive-opacity') && global.s.get_boolean('playful') && global.s.get_int('pill-depth')===0 && global.forma._cards.map(c=>c._formaId).sort().join(',')==='calendar,clock,weather'")
        print('FRESH_INSTALL_DEFAULTS_OK', flush=True)
        prefs = subprocess.Popen(['gjs', '-m', str(project / 'qa/prefs-smoke.js')],
                                 stdout=log, stderr=log, env={**os.environ, 'WAYLAND_DISPLAY': 'forma-test'})
        time.sleep(5)
        screenshot('preferences.png')
        prefs.terminate()
        prefs.wait(timeout=3)
        raise SystemExit(0)
    if '--corners' in sys.argv:
        time.sleep(9)
        evaluate("Main.overview.hide();Main.messageTray.hide();global.forma=Main.extensionManager.lookup('forma-widgets@forma.desktop').stateObj;global.forma._wallpaper.background.set_string('primary-color','#28538a');global.forma._wallpaper.background.set_string('color-shading-type','solid');global.forma._settings.set_boolean('panel-mode',true);true")
        time.sleep(1)
        evaluate("global.forma._panel.setOpen(true,false);global.forma._panel._cancelHide();true")
        time.sleep(0.2)
        screenshot('corners.png')
        evaluate("global.forma._panel.backdrop.hide();true")
        time.sleep(0.15)
        screenshot('corners-no-blur.png')
        from PIL import Image
        blurred = Image.open(project/'qa/corners.png').convert('RGB')
        plain = Image.open(project/'qa/corners-no-blur.png').convert('RGB')
        x, y = 268, 10
        bottom = max(j for j in range(plain.height) if plain.getpixel((720,j)) != plain.getpixel((0,0)))
        assert bottom > 500 and plain.getpixel((x+3,100)) != blurred.getpixel((x+3,100))
        for left, dx in [(x,1),(x+903,-1)]:
            for top, dy in [(y,1),(bottom,-1)]:
                for i in range(28):
                    for j in range(28):
                        pos = left+i*dx, top+j*dy
                        if plain.getpixel(pos) == plain.getpixel((0,0)):
                            assert blurred.getpixel(pos) == plain.getpixel(pos), pos
        print('FOUR_BLUR_CORNERS_OK', flush=True)
        raise SystemExit(0)
    if '--city-search' in sys.argv:
        time.sleep(10)
        city_test = subprocess.Popen(['gjs', '-m', str(project / 'qa/city-search.js')],
            stdout=log, stderr=log, env={**os.environ, 'WAYLAND_DISPLAY': 'forma-test', 'GDK_BACKEND': 'wayland', 'GTK_A11Y': 'none'})
        time.sleep(4.5)
        screenshot('city-suggestions.png')
        if city_test.wait(timeout=15) != 0:
            raise RuntimeError('City search integration check failed, see qa/shell.log')
        raise SystemExit(0)
    if '--dhruva' in sys.argv:
        time.sleep(15)
        evaluate("Main.overview.hide();global.forma=Main.extensionManager.lookup('forma-widgets@forma.desktop').stateObj;global.forma._settings.set_boolean('panel-mode',true);true")
        time.sleep(1)
        evaluate("(async()=>{global.C=(await import('gi://Clutter')).default;global.pointer=global.stage.get_context().get_backend().get_default_seat().create_virtual_device(global.C.InputDeviceType.POINTER_DEVICE);global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),720,190);Main.messageTray.hide();return true;})()")
        # Simulate the shell's native state without capturing a display.
        evaluate("global.rec=Main.panel.statusArea.screenRecording;global.share=Main.panel.statusArea.screenSharing;global.forma._panel.setOpen(false,false);global.originalOrder=Main.panel._rightBox.get_children();Main.screenshotUI._setScreencastInProgress(true);true")
        time.sleep(1.4)
        evaluate("global.rec.mapped && global.forma._panel.pillControls.contains(global.rec) && global.rec._label.text!=='0:00'")
        screenshot('dhruva-recording.png')
        evaluate("global.share.show();true")
        time.sleep(0.4)
        evaluate("global.share.mapped && global.forma._panel.pillControls.contains(global.share)")
        screenshot('dhruva-sharing.png')
        evaluate("global.forma._panel.setOpen(true,false);true")
        time.sleep(0.3)
        evaluate("global.forma._panel.actor.contains(global.share) && global.rec.mapped")
        screenshot('dhruva-capture-panel.png')
        evaluate("global.share.hide();global.forma._panel.setOpen(false,false);true")
        time.sleep(0.4)
        evaluate("global.stopped=false;Main.screenshotUI.stopScreencast=()=>{global.stopped=true;Main.screenshotUI._setScreencastInProgress(false);};const [x,y]=global.rec.get_transformed_position();const [w,h]=global.rec.get_transformed_size();global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),x+w/2,y+h/2);true")
        time.sleep(0.15)
        evaluate("global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.PRESSED);global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.RELEASED);true")
        time.sleep(0.3)
        evaluate("delete Main.screenshotUI.stopScreencast;global.stopped && !global.rec.visible")
        time.sleep(0.4)
        evaluate("global.originalOrder.every((child,i)=>Main.panel._rightBox.get_child_at_index(i)===child) && !global.forma._panel.pillControls.visible")
        print('DHRUVA_NATIVE_CAPTURE_TIMER_AND_RESTORE_OK',flush=True)
        evaluate("Main.screenshotUI._setScreencastInProgress(true);true")
        for mode in ['true', 'false', 'true', 'false']:
            hybrid(mode)
            time.sleep(1.5)
            evaluate("global.forma._panel.setOpen(false,false);true")
            time.sleep(0.4)
            evaluate(f"global.rec.mapped && global.forma._panel.pillControls.contains(global.rec) && global.forma._nativePanel.activityHost.contains(global.rec)==={mode}")
            evaluate("global.forma._panel.tab.emit('clicked',1);true")
            for tab in ['performance', 'dashboard']:
                evaluate(f"global.forma._panel.tabs.{tab}.emit('clicked',1);true")
                time.sleep(0.4)
                evaluate("[Main.panel.opacity,Main.layoutManager.panelBox.opacity,global.forma._panel.nativePanel.host.visible,global.forma._panel.viewTab,Main.panel.statusArea.quickSettings.container.get_parent()?.toString()]")
                evaluate(f"global.forma._panelOpen && global.forma._panel.viewTab==='{tab}' && (Main.panel.get_parent()===Main.layoutManager.panelBox && (global.forma._panel.nativePanel.saved || Main.layoutManager.panelBox.opacity===0))")
                evaluate(f"global.forma._panel.nativePanel.host.visible!=={mode}")
                screenshot(f'dhruva-{mode}-{tab}.png')
        evaluate("Main.screenshotUI._setScreencastInProgress(false);true")
        print('DHRUVA_PANEL_HANDOFF_OK',flush=True)
        raise SystemExit(0)
    if '--header-check' in sys.argv:
        from header_interaction import run
        run(evaluate, screenshot, log)
        raise SystemExit(0)
    if '--dock-stress' in sys.argv:
        from dock_interaction import run
        run(evaluate, screenshot, log)
        raise SystemExit(0)
    if "--panel-interaction" in sys.argv:
        from panel_interaction import run
        run(evaluate, screenshot, log)
        raise SystemExit(0)
    time.sleep(15)
    evaluate("Object.fromEntries([...Main.extensionManager._extensions].map(([k,v])=>[k,{state:v.state,error:v.error}]))")
    evaluate("Main.overview.hide(); Main.messageTray.hide(); 'desktop ready'")
    evaluate("global.forma=Main.extensionManager.lookup('forma-widgets@forma.desktop').stateObj; JSON.stringify(global.forma._cards.map(c=>({x:c.x,y:c.y,w:c.width,h:c.height})))")
    evaluate("({status:global.forma._weather.status, city:global.forma._weather.data?.city, error:global.forma._weather.error})")
    screenshot('desktop.png')
    evaluate("(async()=>{const {weatherArt}=await import('file://" + str(extension / 'art.js') + "'); const St=(await import('gi://St')).default; global.weatherPreview=new St.Widget({x:20,y:700,width:1400,height:220});Main.uiGroup.add_child(global.weatherPreview);for(const [column,bg,color] of [[0,'#252330','#d0bcff'],[1,'#f3e8b8','#71621d']]){const panel=new St.Widget({x:column*700,width:700,height:220,style:'background-color:'+bg+';border-radius:20px;'});global.weatherPreview.add_child(panel);for(const [i,kind] of ['sun','partly','cloud','rain','snow','storm','moon'].entries()){for(const [size,y] of [[72,20],[30,130]]){const icon=weatherArt(kind,color,size);icon.x_expand=false;icon.y_expand=false;icon.set_position(20+i*96,y);panel.add_child(icon);}}}return true;})()")
    time.sleep(0.3)
    screenshot('weather-icons.png')
    evaluate("global.weatherPreview.destroy(); true")
    evaluate("global.forma._settings.set_string('widgets', JSON.stringify({clock:{blur:24,opacity:45},focus:{radius:60}})); 'glass applied'")
    time.sleep(2)
    screenshot('glass.png')
    evaluate("global.forma._settings.set_boolean('locked',false); 'unlocked'")
    time.sleep(1)
    screenshot('arrange.png')
    evaluate("(async()=>{global.C=(await import('gi://Clutter')).default;global.pointer=global.stage.get_context().get_backend().get_default_seat().create_virtual_device(global.C.InputDeviceType.POINTER_DEVICE);global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),150,150);return 'pointer ready';})()")
    time.sleep(0.4)
    evaluate("global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),150,150); Main.overview.hide(); 'pointer positioned'")
    time.sleep(0.4)
    evaluate("global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.PRESSED); 'pressed'")
    time.sleep(0.25)
    evaluate("global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),250,180); 'drag started'")
    time.sleep(0.25)
    evaluate("global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),350,210); 'drag moved'")
    time.sleep(0.25)
    evaluate("global.forma._move.placement !== null && (global.forma._move.actor.x-16)%24===0 && (global.forma._move.actor.y-48)%24===0")
    evaluate("global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.RELEASED); 'released'")
    time.sleep(0.8)
    evaluate("!global.forma._dragging && JSON.parse(global.forma._settings.get_string('widgets')).analog.x !== 48")
    evaluate("global.moved=global.forma._cards.find(c=>c._formaId==='analog'); global.forma._cards.filter(c=>c!==global.moved).every(c=>!(global.moved.x<c.x+c.width*c._formaScale+12&&global.moved.x+global.moved.width*global.moved._formaScale+12>c.x&&global.moved.y<c.y+c.height*c._formaScale+12&&global.moved.y+global.moved.height*global.moved._formaScale+12>c.y))")
    evaluate("(global.moved.x-16)%24===0 && (global.moved.y-48)%24===0 && global.forma._guides.length===2")
    screenshot('moved.png')
    evaluate("global.keyboard=global.stage.get_context().get_backend().get_default_seat().create_virtual_device(global.C.InputDeviceType.KEYBOARD_DEVICE); global.forma._focusId='avatar'; global.forma._cards.find(c=>c._formaId==='avatar').grab_key_focus(); global.keyboard.notify_keyval(GLib.get_monotonic_time(),global.C.KEY_Right,global.C.KeyState.PRESSED); global.keyboard.notify_keyval(GLib.get_monotonic_time(),global.C.KEY_Right,global.C.KeyState.RELEASED); true")
    time.sleep(0.3)
    evaluate("global.robot=global.forma._cards.find(c=>c._formaId==='avatar'); global.robot.x===976 && global.robot.y===72 && global.robot.width===200 && global.robot.height===220")
    evaluate("global.beforeCancel=global.forma._settings.get_string('widgets'); global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),global.robot.x+100,global.robot.y+100); true")
    time.sleep(0.2)
    evaluate("global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.PRESSED); true")
    time.sleep(0.2)
    evaluate("global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),1300,700); true")
    time.sleep(0.2)
    evaluate("global.forma._move!==null && global.forma._move.placement!==null")
    evaluate("global.keyboard.notify_keyval(GLib.get_monotonic_time(),global.C.KEY_Escape,global.C.KeyState.PRESSED); global.keyboard.notify_keyval(GLib.get_monotonic_time(),global.C.KEY_Escape,global.C.KeyState.RELEASED); true")
    time.sleep(0.2)
    evaluate("global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.RELEASED); !global.forma._dragging && global.forma._settings.get_string('widgets')===global.beforeCancel")
    evaluate("global.forma._settings.set_boolean('snap',false); true")
    time.sleep(0.2)
    evaluate("global.forma._guides.length===1")
    evaluate("global.forma._settings.set_boolean('snap',true); true")
    evaluate("global.forma._settings.set_boolean('locked',true); global.forma._settings.set_string('widgets','{}'); 'restored'")
    evaluate("global.findFormaButton=(root,text)=> {if(root.label===text)return root; for(const child of root.get_children()){const found=global.findFormaButton(child,text);if(found)return found;}return null;}; global.findFormaButton(global.forma._cards.find(c=>c._formaId==='focus'),'Start').emit('clicked', 1); Number(global.forma._settings.get_int64('focus-end'))>Date.now()/1000")
    evaluate("global.findFormaButton(global.forma._cards.find(c=>c._formaId==='focus'),'Pause').emit('clicked', 1); Number(global.forma._settings.get_int64('focus-end'))===0")
    evaluate("global.findFormaButton(global.forma._cards.find(c=>c._formaId==='focus'),'Reset').emit('clicked', 1); global.forma._settings.get_int('focus-left')===1500")
    evaluate("global.forma._menus[0].open(); 'menu opened'")
    evaluate("global.forma._menus[0].close(); 'menu closed'")
    evaluate("global.forma._settings.set_string('widgets',JSON.stringify({weather:{expanded:true}})); 'expanded weather'")
    time.sleep(1)
    screenshot('forecast.png')
    evaluate("global.forma._settings.set_string('widgets','{}'); 'reset layout'")
    evaluate("global.manualWidgets=global.forma._settings.get_string('widgets'); global.forma._wallpaper.background.set_string('picture-options','zoom'); global.forma._wallpaper.background.set_string('picture-uri','file://" + str(project / 'qa') + "/adaptive-fixture.png');global.forma._wallpaper.background.set_string('picture-uri-dark','file://" + str(project / 'qa') + "/adaptive-fixture.png');for(const key of ['adaptive-colors','adaptive-blur','adaptive-opacity'])global.forma._settings.set_boolean(key,true); 'adaptive enabled'")
    time.sleep(2)
    evaluate("global.forma._wallpaper.samples!==null && global.forma._wallpaper.status==='image'")
    evaluate("global.forma._cards.map(c=>({id:c._formaId,bg:c._formaStyle.background,opacity:c._formaStyle.opacity,blur:c._formaStyle.blur,dark:c._formaStyle._adaptive?.dark}))")
    evaluate("global.forma._cards.find(c=>c._formaId==='analog')._formaStyle._adaptive.dark && !global.forma._cards.find(c=>c._formaId==='avatar')._formaStyle._adaptive.dark")
    screenshot('adaptive.png')
    evaluate("global.forma._wallpaper.background.set_string('picture-uri','file://" + str(project / 'qa') + "/adaptive-fixture.xml');global.forma._wallpaper.background.set_string('picture-uri-dark','file://" + str(project / 'qa') + "/adaptive-fixture.xml'); 'slideshow selected'")
    time.sleep(2)
    evaluate("({status:global.forma._wallpaper.status,error:global.forma._wallpaper.error})")
    evaluate("global.forma._wallpaper.samples!==null && global.forma._wallpaper.status==='slideshow-current-frame'")
    evaluate("global.forma._wallpaper.interface.set_boolean('enable-animations',true); global.forma._queueBuild(); 'animations enabled'")
    time.sleep(0.3)
    evaluate("global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),1058,174); 'robot pointer'")
    time.sleep(0.2)
    evaluate("global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.PRESSED); 'robot pressed'")
    time.sleep(0.1)
    evaluate("global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.RELEASED); 'robot released'")
    time.sleep(0.2)
    evaluate("global.forma._cards.find(c=>c._formaId==='avatar')._formaRobot.happyUntil>Date.now() && global.forma._playCount>0")
    screenshot('robot-happy.png')
    evaluate("for(const key of ['adaptive-colors','adaptive-blur','adaptive-opacity'])global.forma._settings.set_boolean(key,false); global.forma._settings.get_string('widgets')===global.manualWidgets")
    time.sleep(0.3)
    evaluate("global.forma._cards.find(c=>c._formaId==='analog')._formaStyle.background==='#f7e6e5'")
    evaluate("global.forma._wallpaper.interface.set_boolean('enable-animations',false);global.forma._wallpaper.background.set_string('picture-uri','file://" + str(project / 'qa') + "/edges-fixture.png');global.forma._wallpaper.background.set_string('picture-uri-dark','file://" + str(project / 'qa') + "/edges-fixture.png');global.forma._settings.set_boolean('visible',false); 'corner baseline'")
    time.sleep(1)
    screenshot('edges-baseline.png')
    evaluate("global.edgeConfig=Object.fromEntries(['analog','clock','weather','calendar','focus','note','system','avatar'].map(id=>[id,{enabled:['analog','clock','weather','note'].includes(id),blur:64,shadow:true,opacity:65}])); global.forma._settings.set_string('widgets',JSON.stringify(global.edgeConfig));global.forma._settings.set_boolean('visible',true); 'strong glass and shadows'")
    time.sleep(1)
    screenshot('edges-fixed.png')
    from PIL import Image
    before=Image.open(project/'qa/edges-baseline.png').convert('RGB')
    after=Image.open(project/'qa/edges-fixed.png').convert('RGB')
    maximum=0
    for x,y,w,h in [(48,74,220,220),(48,314,220,304),(288,74,350,240),(658,314,280,200)]:
        points=[(cx+dx,cy+dy) for cx,cy in [(x,y),(x+w-4,y),(x,y+h-4),(x+w-4,y+h-4)] for dx in range(4) for dy in range(4)]
        points += [(px,y-5) for px in range(x-5,x+w+5)]
        maximum=max(maximum,max(abs(a-b) for point in points for a,b in zip(before.getpixel(point),after.getpixel(point))))
    assert maximum<=3, f'Paint leaked outside widget silhouettes: maximum RGB change {maximum}'
    print('ROUNDED_EDGE_PIXELS_OK:',maximum,flush=True)
    evaluate("global.forma._settings.set_string('widgets','{}'); 'restore default composition'")
    mock = subprocess.Popen(['python3',str(project/'qa/mock-media.py')],stdout=log,stderr=log)
    time.sleep(0.8)
    evaluate("global.forma._media.state?.identity==='Forma Test Player'")
    evaluate("global.forma._wallpaper.interface.set_boolean('enable-animations',true); 'flip animation enabled'")
    time.sleep(0.3)
    evaluate("global.doubleClickForma=async(x,y)=>{const wait=ms=>new Promise(resolve=>GLib.timeout_add(GLib.PRIORITY_DEFAULT,ms,()=>{resolve();return GLib.SOURCE_REMOVE;}));global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),x,y);await wait(70);for(let i=0;i<2;i++){global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.PRESSED);await wait(35);global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.RELEASED);await wait(60);}return true;}; global.doubleClickForma(440,450)")
    time.sleep(0.7)
    evaluate("global.forma._calendarBack && !global.forma._calendarFlip && global.forma._cards.find(c=>c._formaId==='calendar')._formaMediaState?.title==='Late Night Signals'")
    screenshot('calendar-media.png')
    evaluate("global.findMediaControl=(root,role)=>{if(root._formaCommand===role||root._formaRole===role)return root;for(const child of root.get_children()){const found=global.findMediaControl(child,role);if(found)return found;}return null;};global.findMediaControl(global.forma._cards.find(c=>c._formaId==='calendar'),'PlayPause').emit('clicked',1); 'paused'")
    time.sleep(0.2)
    evaluate("global.forma._media.state.status==='Paused'")
    evaluate("global.pausedPosition=global.forma._media.position(); true")
    time.sleep(0.3)
    evaluate("Math.abs(global.forma._media.position()-global.pausedPosition)<0.1")
    evaluate("(async()=>{const b=global.findMediaControl(global.forma._cards.find(c=>c._formaId==='calendar'),'seek');const [x,y]=b.get_transformed_position(),[w,h]=b.get_transformed_size();global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),x+w*0.7,y+h/2);await new Promise(r=>GLib.timeout_add(GLib.PRIORITY_DEFAULT,80,()=>{r();return GLib.SOURCE_REMOVE;}));global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.PRESSED);global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.RELEASED);return true;})()")
    time.sleep(0.3)
    evaluate("global.forma._media.position()/global.forma._media.state.duration>0.65")
    evaluate("global.findMediaControl(global.forma._cards.find(c=>c._formaId==='calendar'),'Next').emit('clicked',1); 'next'")
    time.sleep(0.2)
    evaluate("global.forma._media.state.title==='Morning Orbit'")
    evaluate("global.forma._media._call('org.mpris.MediaPlayer2.FormaTest','/org/mpris/MediaPlayer2','dev.forma.TestPlayer','Capabilities',new GLib.Variant('(b)',[false])).then(()=>true)")
    time.sleep(0.2)
    evaluate("!global.forma._media.state.canSeek&&!global.forma._media.state.canToggle")
    evaluate("global.forma._media._call('org.mpris.MediaPlayer2.FormaTest','/org/mpris/MediaPlayer2','dev.forma.TestPlayer','Length',new GLib.Variant('(x)',[0])).then(()=>true)")
    time.sleep(0.2)
    evaluate("global.forma._media.state.duration===0&&!global.forma._media.state.canSeek")
    evaluate("global.forma._media._call('org.mpris.MediaPlayer2.FormaTest','/org/mpris/MediaPlayer2','dev.forma.TestPlayer','Counts',null).then(([s])=>{const c=JSON.parse(s);return c.PlayPause===1&&c.Next===1&&c.SetPosition===1;})")
    mock.terminate(); mock.wait(timeout=2)
    time.sleep(0.4)
    evaluate("global.forma._media.state===null && global.forma._calendarBack")
    screenshot('calendar-media-empty.png')
    evaluate("global.doubleClickForma(440,450)")
    time.sleep(0.6)
    evaluate("!global.forma._calendarBack&&!global.forma._calendarFlip")
    print('MPRIS_PLAYBACK_SEEK_AND_CALENDAR_FLIP_OK',flush=True)
    evaluate("global.forma._settings.set_string('widgets','{}'); global.forma._settings.set_boolean('resize-mode',true); true")
    time.sleep(0.3)
    evaluate("global.forma._resizeFrames.length===8 && global.forma._settings.get_boolean('locked')")
    screenshot('resize.png')
    evaluate("global.dragFormaHandle=async(id,edge,dx,dy,cancel=false)=>{const wait=ms=>new Promise(r=>GLib.timeout_add(GLib.PRIORITY_DEFAULT,ms,()=>{r();return GLib.SOURCE_REMOVE;}));const frame=global.forma._resizeFrames.find(f=>f._formaId===id);const handle=frame.get_children().find(h=>h._formaEdges===edge);const [x,y]=handle.get_transformed_position(),[w,h]=handle.get_transformed_size();global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),x+w/2,y+h/2);await wait(100);global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.PRESSED);await wait(100);global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),x+w/2+dx,y+h/2+dy);await wait(100);if(cancel){global.keyboard.notify_keyval(GLib.get_monotonic_time(),global.C.KEY_Escape,global.C.KeyState.PRESSED);global.keyboard.notify_keyval(GLib.get_monotonic_time(),global.C.KEY_Escape,global.C.KeyState.RELEASED);await wait(100);}global.pointer.notify_button(GLib.get_monotonic_time(),1,global.C.ButtonState.RELEASED);return true;}; global.dragFormaHandle('avatar','e',48,0)")
    time.sleep(0.4)
    evaluate("JSON.parse(global.forma._settings.get_string('widgets')).avatar.width===248 && !global.forma._dragging")
    evaluate("global.beforeResizeCancel=global.forma._settings.get_string('widgets'); global.dragFormaHandle('avatar','se',24,24,true)")
    time.sleep(0.3)
    evaluate("global.forma._settings.get_string('widgets')===global.beforeResizeCancel && !global.forma._dragging")
    evaluate("global.forma._settings.set_boolean('resize-mode',false); global.forma._settings.set_boolean('panel-autohide',false); global.forma._settings.set_boolean('panel-mode',true); true")
    time.sleep(0.5)
    evaluate("global.forma._panel.actor.visible && global.forma._cards.every(c=>c._formaPanel) && global.forma._panelTab==='dashboard'")
    evaluate("Math.abs(global.forma._panel.actor.x+global.forma._panel.actor.width/2-720)<1 && global.forma._panel.actor.y===42 && global.forma._panel.actor.height<600 && global.forma._panel.mediaActor!==undefined")
    screenshot('panel.png')
    panel_mock = subprocess.Popen(['python3',str(project/'qa/mock-media.py')],stdout=log,stderr=log)
    time.sleep(0.4)
    screenshot('panel-dashboard-media.png')
    evaluate("Object.keys(global.forma._panel.tabs).join(',')==='dashboard,plan,spaces,performance' && global.forma._panel.mediaActor._formaMediaState?.title==='Late Night Signals'")
    evaluate("global.forma._panel.tabs.performance.emit('clicked',1);true")
    evaluate("global.beforePerf=global.forma._settings.get_string('widgets');global.noSystem=JSON.parse(global.beforePerf);global.noSystem.system={...global.noSystem.system,enabled:false};global.forma._settings.set_string('widgets',JSON.stringify(global.noSystem));true")
    time.sleep(4.4)
    evaluate("global.forma._panelTab==='performance' && global.forma._panel.performance!==undefined && global.forma._performance.state.cpu.usage!==null && global.forma._performance.state.memory.total>0 && global.forma._cards.every(c=>c._formaId!=='system')")
    evaluate("global.forma._performance.state.gpus.map(g=>({name:g.name,pci:g.pci,status:g.status,usage:g.usage,temperature:g.temperature}))")
    screenshot('panel-performance.png')
    evaluate("global.forma._settings.set_string('widgets',global.beforePerf);true")
    evaluate("global.forma._settings.set_boolean('resize-mode',true);true")
    time.sleep(0.3)
    evaluate("global.forma._panel.scroll.vadjustment.value=global.forma._panel.scroll.vadjustment.upper; true")
    time.sleep(0.2)
    evaluate("global.forma._settings.set_boolean('resize-mode',true); true")
    time.sleep(0.4)
    evaluate("global.forma._panel.scroll.vadjustment.value>0 && global.forma._resizeFrames.length===8")
    evaluate("global.dragFormaHandle('avatar','e',24,0)")
    time.sleep(0.4)
    evaluate("JSON.parse(global.forma._settings.get_string('widgets')).avatar.width===272 && global.forma._cards.find(c=>c._formaId==='avatar')._formaPanel")
    screenshot('panel-resize.png')
    evaluate("global.forma._settings.set_boolean('resize-mode',false); global.forma._settings.set_boolean('panel-autohide',true); global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),200,800); true")
    time.sleep(1.3)
    evaluate("!global.forma._panel.actor.visible && global.forma._panel.tab.visible")
    screenshot('panel-hidden.png')
    evaluate("global.topTab=global.forma._panel.tab;global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),global.topTab.x+48,global.topTab.y+8); true")
    time.sleep(0.4)
    evaluate("!global.forma._panel.actor.visible && !global.forma._panelOpen && global.forma._panel.tab.hover")
    evaluate("global.forma._panel.tab.emit('clicked',1);true")
    time.sleep(0.3)
    evaluate("global.forma._panel.actor.visible && global.forma._panelOpen")
    evaluate("global.panelConfig=JSON.parse(global.forma._settings.get_string('widgets'));global.panelConfig.system.inPanel=false;global.forma._settings.set_string('widgets',JSON.stringify(global.panelConfig));true")
    time.sleep(0.3)
    evaluate("!global.forma._cards.find(c=>c._formaId==='system')._formaPanel && global.forma._cards.find(c=>c._formaId==='system').get_parent()===global.forma._layer")
    evaluate("global.forma._settings.set_boolean('visible',false); !global.forma._panel.actor.visible && !global.forma._panel.tab.visible")
    evaluate("global.forma._settings.set_boolean('visible',true);global.forma._reorderPanel('avatar',-1);true")
    time.sleep(0.3)
    evaluate("JSON.parse(global.forma._settings.get_string('widgets')).avatar.panelOrder < JSON.parse(global.forma._settings.get_string('widgets')).system.panelOrder")
    evaluate("global.paletteConfig=JSON.parse(global.forma._settings.get_string('widgets'));global.paletteConfig.system.inPanel=true;global.forma._settings.set_string('widgets',JSON.stringify(global.paletteConfig));global.forma._panel.selectTab('dashboard');global.savedPanelWidgets=global.forma._settings.get_string('widgets');global.forma._settings.set_boolean('panel-autohide',false);global.forma._wallpaper.background.set_string('picture-options','none');global.forma._wallpaper.background.set_string('color-shading-type','solid');global.forma._wallpaper.background.set_string('primary-color','#163455');true")
    time.sleep(0.4)
    evaluate("global.darkPanel=global.forma._panel.palette.background;global.forma._panel.palette._adaptive.dark && global.forma._settings.get_string('widgets')===global.savedPanelWidgets")
    screenshot('panel-dark.png')
    evaluate("global.forma._wallpaper.background.set_string('primary-color','#d8b2a0');true")
    time.sleep(0.4)
    evaluate("!global.forma._panel.palette._adaptive.dark && global.forma._panel.palette.background!==global.darkPanel && global.forma._cards.filter(c=>c._formaPanel&&c._formaStyle.adaptive).every(c=>c._formaStyle.background===global.forma._panel.palette.background)")
    screenshot('panel-light.png')
    evaluate("global.beforeReset=JSON.parse(global.forma._settings.get_string('widgets'));global.forma._menus[7]._getMenuItems().find(item=>item.label?.text==='Reset to defaults').activate(null);true")
    time.sleep(0.3)
    evaluate("JSON.parse(global.forma._settings.get_string('widgets')).avatar.width===200 && JSON.stringify(JSON.parse(global.forma._settings.get_string('widgets')).note)===JSON.stringify(global.beforeReset.note)")
    panel_mock.terminate(); panel_mock.wait(timeout=2)
    evaluate("global.forma._settings.set_boolean('panel-mode',false);global.forma._settings.set_string('widgets','{}');true")
    time.sleep(0.3)
    evaluate("global.forma._panel===null && global.forma._cards.every(c=>c.get_parent()===global.forma._layer) && global.forma._cards.find(c=>c._formaId==='avatar').x===958")
    print('RESIZE_POINTER_CANCEL_PANEL_PACK_HIDE_REVEAL_AND_UNMERGE_OK',flush=True)
    evaluate("global.forma._settings.set_boolean('panel-mode',true);global.forma._settings.set_boolean('resize-mode',true);true")
    time.sleep(0.3)
    evaluate("global.forma.disable();global.forma.enable();true")
    time.sleep(0.5)
    evaluate("global.forma._panel.actor.visible && global.forma._resizeFrames.length===8")
    evaluate("Main.overview.show();true")
    time.sleep(0.5)
    evaluate("!global.forma._panel.actor.visible && !global.forma._panel.tab.visible && !global.forma._layer.visible")
    evaluate("Main.overview.hide();true")
    time.sleep(0.5)
    evaluate("!global.forma._panel.tab.visible && global.forma._panel.actor.visible")
    evaluate("global.forma._settings.set_boolean('resize-mode',false);global.forma._settings.set_boolean('panel-autohide',true);true")
    time.sleep(0.3)
    evaluate("global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),200,800);true")
    time.sleep(0.15)
    evaluate("global.forma._panel.setOpen(false,false);global.forma._panel.refreshPill();global.forma._panel.pillVisible && global.forma._panel.tab.opacity===255 && global.forma._panel.palette.blur>0 && global.forma._panel.blurEffect.radius>0")
    screenshot('panel-pill.png')
    evaluate("global.forma._settings.set_int64('focus-end',Math.floor(Date.now()/1000)+90);global.forma._panel.refreshPill();global.forma._panel.pillLabel.text.startsWith('Focus')")
    evaluate("global.forma._settings.set_int64('focus-end',0);true")
    evaluate("global.savedNote=global.forma._settings.get_string('note');global.reminderNow=Math.floor(Date.now()/1000);global.forma._settings.set_string('reminders',JSON.stringify([{id:'later',title:'Later fixture reminder',due:global.reminderNow+3600},{id:'soon',title:'Take a short walk',due:global.reminderNow+120}]));global.forma._panel.refreshPill();true")
    time.sleep(0.35)
    evaluate("global.forma._panel.nextReminder.id==='soon' && global.forma._panel.lyricNext.text==='Take a short walk' && global.forma._panel.tab.height===56")
    screenshot('pill-next-reminder.png')
    evaluate("global.forma._settings.set_int64('focus-end',Math.floor(Date.now()/1000)+90);global.forma._panel.refreshPill();true")
    time.sleep(0.35)
    evaluate("global.forma._panel.pillLabel.text.startsWith('Focus') && global.forma._panel.focusRing.visible && global.forma._panel.lyricNext.text.includes('Take a short walk')")
    screenshot('pill-focus-countdown.png')
    evaluate("global.forma._settings.set_int('focus-left',0);global.forma._settings.set_int64('focus-end',Math.floor(Date.now()/1000)-1);global.forma._panel.refreshPill();global.forma._panel.pillLabel.text.startsWith('Focus complete')")
    evaluate("global.forma._settings.set_int64('focus-end',0);global.forma._settings.set_int('focus-left',1500);global.forma._settings.set_string('reminders','[]');global.forma._settings.get_string('note')===global.savedNote")
    pill_app = subprocess.Popen(['gjs','-c',"imports.gi.versions.Gtk='4.0';const Gtk=imports.gi.Gtk;const app=new Gtk.Application({application_id:'dev.forma.PillQA'});app.connect('activate',()=>{const w=new Gtk.ApplicationWindow({application:app,title:'Forma Pill QA',default_width:500,default_height:300});w.present();});app.run([]);"],
        stdout=log,stderr=log,env={**os.environ,'WAYLAND_DISPLAY':'forma-test'})
    time.sleep(1)
    evaluate("global.pillWindow=global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_title()==='Forma Pill QA');Main.activateWindow(global.pillWindow);true")
    time.sleep(0.3)
    evaluate("global.forma._panel.refreshPill();global.forma._panel.pillVisible && global.forma._panel.tab.opacity===255")
    screenshot('panel-pill-windowed.png')
    evaluate("global.pillWindow.make_fullscreen();true")
    time.sleep(0.5)
    evaluate("global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),720,1);global.forma._panel.tab.emit('clicked',1);global.forma._panel.setOpen(true);true")
    time.sleep(0.2)
    evaluate("global.forma._panel.refreshPill();!global.forma._panel.pillVisible && !global.forma._panel.tab.visible")
    evaluate("!global.forma._panel.tab.reactive && !global.forma._panel.pillBackdrop.visible && !global.forma._panel.actor.visible && !global.forma._panelOpen")
    screenshot('panel-pill-fullscreen-hidden.png')
    evaluate("global.pillWindow.unmake_fullscreen();true")
    time.sleep(0.5)
    evaluate("global.forma._panel.refreshPill();global.forma._panel.pillVisible")
    evaluate("global.forma._pillGreeting={nextAt:0,until:0,index:0};global.forma._panel.refreshPill();true")
    time.sleep(0.3)
    evaluate("global.forma._panel.greetingMessage==='You there? ✦' && global.forma._panel.tab.height===56")
    screenshot('panel-pill-greeting.png')
    evaluate("global.forma._pillGreeting={nextAt:Date.now()+180000,until:0,index:1};global.forma._panel.refreshPill();true")
    time.sleep(0.3)
    evaluate("global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),global.forma._panel.tab.x+40,global.forma._panel.tab.y+12);true")
    time.sleep(0.4)
    evaluate("!global.forma._panel.actor.visible && !global.forma._panelOpen && global.forma._panel.tab.hover")
    evaluate("global.forma._panel.tab.emit('clicked',1);true")
    time.sleep(0.3)
    evaluate("global.forma._panel.actor.visible && global.forma._panelOpen")
    evaluate("global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),200,800);true")
    time.sleep(0.3)
    evaluate("!global.forma._panel.actor.visible")
    evaluate("global.forma._panel.setOpen(false,false);true")
    evaluate("global.pillWindow.minimize();true")
    time.sleep(0.4)
    evaluate("global.forma._panel.refreshPill();global.forma._panel.pillVisible")
    evaluate("global.forma._lyrics.endpoint='http://127.0.0.1:" + str(lyrics_server.server_port) + "/api/get';true")
    spotify_mock = subprocess.Popen(['python3',str(project/'qa/mock-media.py'),'--name','org.mpris.MediaPlayer2.spotify','--identity','Spotify'],stdout=log,stderr=log)
    time.sleep(1.4)
    evaluate("global.forma._panel.refreshPill();global.forma._lyrics.state.status==='synced' && global.forma._panel.tab.width===540 && global.forma._panel.tab.height===56 && global.forma._panel.lyricLabel.text==='Every tile finds its place' && !global.forma._panel.lyricNext.visible")
    evaluate("global.originalLyrics=global.forma._lyrics.state;global.forma._lyrics.state={status:'synced',lines:[{time:0,text:'This deliberately long original fixture line verifies that lyrics stay in a short capsule and ellipsize without hiding the track title above them.'}]};global.forma._panel.refreshPill();true")
    time.sleep(0.3)
    evaluate("global.forma._panel.tab.height===56 && !global.forma._panel.lyricLabel.clutter_text.line_wrap")
    screenshot('spotify-lyrics-wrapped.png')
    evaluate("global.forma._lyrics.state=global.originalLyrics;global.forma._panel.refreshPill();true")
    evaluate("global.pillWindow.unminimize();Main.activateWindow(global.pillWindow);true")
    time.sleep(0.3)
    evaluate("global.forma._panel.refreshPill();global.forma._panel.pillVisible && global.forma._panel.tab.height===56")
    screenshot('spotify-lyrics-pill.png')
    evaluate("global.pillWindow.make_fullscreen();true")
    time.sleep(0.5)
    evaluate("global.forma._panel.refreshPill();!global.forma._panel.pillVisible && !global.forma._panel.tab.visible")
    evaluate("global.pillWindow.unmake_fullscreen();true")
    time.sleep(0.4)
    evaluate("global.forma._media.seek(80/245);true")
    time.sleep(0.4)
    evaluate("global.forma._panel.refreshPill();global.forma._panel.lyricLabel.text==='Another original fixture line'")
    evaluate("global.forma._media.command('PlayPause');true")
    time.sleep(0.6)
    evaluate("global.forma._panel.refreshPill();!global.forma._panel.lyricLabel.visible && global.forma._panel.tab.height<56")
    evaluate("global.forma._media.command('PlayPause');true")
    time.sleep(0.6)
    evaluate("global.forma._panel.refreshPill();global.forma._panel.tab.height===56")
    assert len(lyrics_requests) == 1, lyrics_requests
    assert lyrics_requests[0]['artist_name'] == ['Forma Test Artist']
    evaluate("global.forma._media.command('Next');true")
    time.sleep(1)
    evaluate("global.forma._panel.refreshPill();global.forma._lyrics.state.status==='missing' && global.forma._panel.lyricLabel.text.includes('unavailable')")
    spotify_mock.terminate();spotify_mock.wait(timeout=2)
    print('SPOTIFY_LYRICS_FETCH_SYNC_SEEK_PAUSE_CACHE_AND_FALLBACK_OK',flush=True)
    pill_app.terminate();pill_app.wait(timeout=2)
    evaluate("global.forma._panel.selectTab('dashboard');global.gapConfig=JSON.parse(global.forma._settings.get_string('widgets'));for(const id of ['weather','clock','system'])global.gapConfig[id]={...global.gapConfig[id],enabled:false};global.forma._settings.set_string('widgets',JSON.stringify(global.gapConfig));true")
    time.sleep(0.4)
    evaluate("global.layout=global.forma._panelLayout.dashboard;global.layout.avatar.width===640 && global.layout.calendar.width===640 && global.forma._panel.backdrop.visible")
    screenshot('panel-auto-fill.png')
    evaluate("global.forma._settings.set_string('widgets','{}');true")
    time.sleep(0.3)
    evaluate("global.forma._settings.set_boolean('panel-autohide',false);global.forma._settings.set_boolean('visible',false);true")
    time.sleep(0.2)
    screenshot('panel-round-baseline.png')
    evaluate("global.forma._settings.set_boolean('visible',true);global.forma._panel.setOpen(true,false);true")
    time.sleep(0.3)
    evaluate("global.forma._panel.actor.visible && global.forma._panel.actor.width===904 && global.forma._panel.actor.height===538")
    screenshot('panel-round-glass.png')
    baseline=Image.open(project/'qa/panel-round-baseline.png').convert('RGB')
    actual=Image.open(project/'qa/panel-round-glass.png').convert('RGB')
    points=[(x+dx,y+dy) for x,y in [(268,10),(1168,10),(268,544),(1168,544)] for dx in range(4) for dy in range(4)]
    corner_diff=max(abs(a-b) for point in points for a,b in zip(baseline.getpixel(point),actual.getpixel(point)))
    assert corner_diff<=3, f'Panel paint escaped rounded corners: {corner_diff}'
    print('ROUNDED_PANEL_CORNERS_OK',corner_diff,flush=True)
    evaluate("global.forma._settings.set_boolean('panel-mode',false);global.forma._settings.set_boolean('resize-mode',false);true")
    time.sleep(0.3)
    prefs = subprocess.Popen(['gjs', '-m', str(project / 'qa/prefs-smoke.js')],
                             stdout=log, stderr=log, env={**os.environ, 'WAYLAND_DISPLAY': 'forma-test'})
    time.sleep(5)
    screenshot('preferences.png')
    prefs.terminate()
    evaluate("global.forma._settings.set_boolean('locked',false); true")
    time.sleep(0.2)
    evaluate("global.forma.disable(); global.forma.enable(); 'lifecycle passed'")
    time.sleep(2)
    evaluate("global.forma._guides.length===2 && global.forma._cards.length===8")
finally:
    # Unload before the compositor destroys Main.uiGroup and its popup actors.
    if shell.poll() is None:
        evaluate("if(global.forma && !global.forma._stopping) global.forma.disable();true")
    shell.terminate()
    if file_search:
        file_search.terminate()
        file_search.wait(timeout=3)
    lyrics_server.shutdown();lyrics_server.server_close()
    try:
        shell.wait(timeout=8)
    except subprocess.TimeoutExpired:
        shell.kill()
    log.close()
    print('Log:', project / 'qa/shell.log')
    shell_log = (project / 'qa/shell.log').read_text()
    if any(marker in shell_log for marker in ['JS ERROR', 'JS WARNING', 'Gjs-CRITICAL']):
        raise RuntimeError('GNOME or preferences JavaScript errors: see qa/shell.log')
    if prefs is not None and 'FORMA_PREFERENCES_RESET_BUTTONS_OK' not in shell_log:
        raise RuntimeError('Preferences reset buttons did not pass')
