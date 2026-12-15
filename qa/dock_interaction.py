"""Fullscreen and app-grid regression with the real system Dash to Dock."""
import os
import subprocess
import time


def run(evaluate, screenshot, log):
    time.sleep(15)
    evaluate("Main.overview.hide();Main.messageTray.hide();global.forma=Main.extensionManager.lookup('forma-widgets@forma.desktop').stateObj;global.nativeChrome=Main.layoutManager._trackedActors.find(item=>item.actor===Main.layoutManager.panelBox);global.forma._settings.set_boolean('panel-mode',true);global.forma._wallpaper.interface.set_boolean('enable-animations',true);true")
    evaluate("global.extSettings=Gio.Settings.new('org.gnome.shell');global.extSettings.set_strv('enabled-extensions',[...global.extSettings.get_strv('enabled-extensions'),'dash-to-dock@micxgx.gmail.com']);true")
    time.sleep(1.5)
    evaluate("Main.extensionManager.lookup('dash-to-dock@micxgx.gmail.com').state===1")
    evaluate("for(const source of Main.messageTray.getSources())source.destroy();Main.messageTray.hide();true")
    time.sleep(0.5)
    evaluate("(async()=>{global.C=(await import('gi://Clutter')).default;global.pointer=global.stage.get_context().get_backend().get_default_seat().create_virtual_device(global.C.InputDeviceType.POINTER_DEVICE);global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),200,800);return true;})()")
    evaluate("(async()=>{const docking=await import(Main.extensionManager.lookup('dash-to-dock@micxgx.gmail.com').dir.get_uri()+'/docking.js');global.realDock=docking.DockManager.allDocks[0];global.dockChanges=0;global.dockWatches=['showing','hiding'].map(signal=>global.realDock.connect(signal,()=>global.dockChanges++));return true;})()")
    evaluate("global.panelHeightChanges=0;global.heightWatch=Main.panel.connect('notify::height',()=>global.panelHeightChanges++);true")
    app = subprocess.Popen(['gjs', '-c', "imports.gi.versions.Gtk='4.0';const Gtk=imports.gi.Gtk;const app=new Gtk.Application({application_id:'dev.forma.DockQA'});app.connect('activate',()=>new Gtk.ApplicationWindow({application:app,title:'Forma Dock QA',default_width:500,default_height:300}).present());app.run([]);"], stdout=log, stderr=log,
        env={**os.environ, 'WAYLAND_DISPLAY': 'forma-test', 'GDK_BACKEND': 'wayland', 'GTK_A11Y': 'none'})
    try:
        time.sleep(1.5)
        evaluate("global.qaWindow=global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_title()==='Forma Dock QA');Boolean(global.qaWindow)")
        for _ in range(3):
            evaluate("global.forma._panel.setOpen(true,false);global.qaWindow.make_fullscreen();true")
            time.sleep(0.5)
            evaluate("!global.forma._panel.tab.visible && !global.forma._panel.actor.visible")
            evaluate("global.dockChanges=0;true")
            for x, y in [(600, 1), (720, 1), (840, 1), (720, 995), (600, 998), (720, 999), (720, 800)]:
                evaluate(f"global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),{x},{y});global.forma._panel.refreshPill();true")
                time.sleep(0.08)
                evaluate("!global.forma._panel.actor.visible && !global.forma._panel.tab.visible && Main.panel.get_parent()===Main.layoutManager.panelBox")
            evaluate("global.dockChanges===0")
            evaluate("Main.overview.showApps();true")
            time.sleep(0.65)
            evaluate("Main.overview._overview.controls._appDisplay.mapped")
            screenshot('dock-fullscreen-app-grid.png')
            evaluate("Main.overview.hide();true")
            time.sleep(0.4)
            evaluate("global.qaWindow.unmake_fullscreen();true")
            time.sleep(0.4)
            evaluate("global.forma._panel.tab.visible")
            evaluate("Main.overview.showApps();true")
            time.sleep(0.65)
            evaluate("Main.overview._overview.controls._appDisplay.mapped")
            screenshot('dock-windowed-app-grid.png')
            evaluate("Main.overview.hide();true")
            time.sleep(0.4)
        evaluate("for(const id of global.dockWatches)global.realDock.disconnect(id);Main.panel.disconnect(global.heightWatch);global.panelHeightChanges")
        evaluate("Main.panel.get_parent()===Main.layoutManager.panelBox")
        evaluate("global.panelHeightChanges<=2")
        evaluate("Main.layoutManager._trackedActors.find(item=>item.actor===Main.layoutManager.panelBox)===global.nativeChrome")
        print('REAL_DASH_TO_DOCK_FULLSCREEN_AND_APP_GRID_OK', flush=True)
    finally:
        app.terminate()
        app.wait(timeout=3)
