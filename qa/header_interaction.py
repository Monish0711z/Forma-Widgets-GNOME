"""Header sizing under the user's theme, and maximized windows covering the pill."""
import os
import subprocess
import time


def run(evaluate, screenshot, log):
    time.sleep(15)
    evaluate("Main.overview.hide();global.forma=Main.extensionManager.lookup('forma-widgets@forma.desktop').stateObj;global.forma._settings.set_boolean('panel-mode',true);true")
    evaluate("global.extSettings=Gio.Settings.new('org.gnome.shell');global.extSettings.set_strv('enabled-extensions',[...global.extSettings.get_strv('enabled-extensions'),'user-theme@gnome-shell-extensions.gcampax.github.com','apps-menu@gnome-shell-extensions.gcampax.github.com','places-menu@gnome-shell-extensions.gcampax.github.com']);true")
    time.sleep(1.5)
    evaluate("Gio.Settings.new('org.gnome.shell.extensions.user-theme').set_string('name','Graphite-Dark-dracula');true")
    time.sleep(0.6)
    evaluate("for(const source of Main.messageTray.getSources())source.destroy();Main.messageTray.hide();true")
    evaluate("(async()=>{global.C=(await import('gi://Clutter')).default;global.pointer=global.stage.get_context().get_backend().get_default_seat().create_virtual_device(global.C.InputDeviceType.POINTER_DEVICE);global.pointer.notify_absolute_motion(GLib.get_monotonic_time(),720,190);return true;})()")
    evaluate("global.forma._panel.setOpen(true,false);true")
    time.sleep(0.5)
    evaluate("global.nativeIcons=[];function collectIcons(actor){if(actor.has_style_class_name?.('system-status-icon'))global.nativeIcons.push(actor);for(const child of actor.get_children())collectIcons(child);}collectIcons(global.forma._panel.nativePanel.host);global.nativeIcons.length>0")
    evaluate("global.nativeIcons.every(icon=>icon.get_theme_node().get_length('icon-size')===16)")
    evaluate("Main.panel.statusArea['apps-menu'].get_theme_node().get_length('-natural-hpadding')>=6")
    evaluate("global.forma._panel.nativePanel.host.height===38 && Main.panel.get_parent()===Main.layoutManager.panelBox")
    evaluate("global.header=global.forma._panel.nativePanel;Math.abs((global.header.centerHost.x+global.header.centerHost.width/2)-global.header.host.width/2)<=1")
    evaluate("global.header.leftHost.x+global.header.leftHost.width<=global.header.centerHost.x && global.header.centerHost.x+global.header.centerHost.width<=global.header.rightHost.x")
    screenshot('header-graphite-fixed.png')
    evaluate("global.forma._panel.setOpen(false,false);true")
    app = subprocess.Popen(['gjs', '-c', "imports.gi.versions.Gtk='4.0';const Gtk=imports.gi.Gtk;const app=new Gtk.Application({application_id:'dev.forma.HeaderQA'});app.connect('activate',()=>new Gtk.ApplicationWindow({application:app,title:'Forma Header QA',default_width:600,default_height:400}).present());app.run([]);"], stdout=log, stderr=log,
        env={**os.environ, 'WAYLAND_DISPLAY':'forma-test', 'GDK_BACKEND':'wayland', 'GTK_A11Y':'none'})
    try:
        for _ in range(50):
            if 'ready' in evaluate("global.get_window_actors().some(a=>a.meta_window.get_title()==='Forma Header QA') ? 'ready' : 'waiting'"):
                break
            time.sleep(0.2)
        evaluate("global.qaWindow=global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_title()==='Forma Header QA');global.qaWindow.maximize();true")
        time.sleep(0.5)
        evaluate("global.qaWindow.get_frame_rect().y===Main.layoutManager.primaryMonitor.y && Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex).y===Main.layoutManager.primaryMonitor.y")
        evaluate("global.forma._panel.tab.visible && !global.forma._panel.actor.visible")
        screenshot('maximized-covers-pill.png')
        evaluate("Main.overview.showApps();true")
        time.sleep(0.6)
        evaluate("Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex).y===Main.layoutManager.primaryMonitor.y")
        evaluate("Main.overview.hide();true")
        time.sleep(0.4)
        evaluate("global.forma._settings.set_boolean('panel-mode',false);true")
        time.sleep(0.5)
        evaluate("Main.layoutManager._trackedActors.find(item=>item.actor===Main.layoutManager.panelBox).affectsStruts===true")
        print('GRAPHITE_HEADER_ICON_SIZE_AND_MAXIMIZED_WINDOW_COVER_OK', flush=True)
    finally:
        app.terminate()
        app.wait(timeout=3)
