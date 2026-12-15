// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Keep GNOME's panel in its original chrome container. Docks and the overview
// depend on that actor's allocation, even while its buttons appear in Forma.
export class NativePanel {
    constructor() {
        this.host = new St.BoxLayout({x_expand: true, visible: false,
            style_class: 'forma-native-panel'});
        this.leftHost = new St.BoxLayout({style_class: 'forma-native-left'});
        this.centerHost = new St.BoxLayout({x_expand: true, x_align: Clutter.ActorAlign.CENTER});
        this.rightHost = new St.BoxLayout({style_class: 'forma-native-right'});
        for (const box of [this.leftHost, this.centerHost, this.rightHost]) this.host.add_child(box);
        this.pillHost = new St.BoxLayout({style_class: 'forma-pill-controls',
            visible: false, height: 32, reactive: true});
        this.origins = new Map();
        this.headerShortcut = this._makeQuickSettingsButton();
        this.pillShortcut = this._makeQuickSettingsButton();
    }

    _makeQuickSettingsButton() {
        const button = new St.Button({style_class: 'forma-quick-settings', can_focus: true,
            accessible_name: 'Quick Settings',
            child: new St.Icon({icon_name: 'preferences-system-symbolic', icon_size: 16})});
        button.connect('clicked', () => Main.panel.toggleQuickSettings());
        return button;
    }

    _showShortcuts(showPill) {
        const panel = Main.panel;
        if (this.originalClip === undefined) {
            this.originalClip = panel.has_clip ? panel.get_clip() : null;
            // Clip the bar visually without unmapping it or changing its size.
            // Its existing popup lives elsewhere in Shell and still works.
            panel.set_clip(0, 0, 0, 0);
        }
        const target = showPill ? this.pillShortcut : this.headerShortcut;
        const other = showPill ? this.headerShortcut : this.pillShortcut;
        other.get_parent()?.remove_child(other);
        if (!target.get_parent()) {
            if (showPill) this.pillHost.add_child(target);
            else this.header.insert_child_below(target, this.close);
        }
    }

    _restoreShortcuts() {
        if (this.originalClip === undefined) return;
        Main.panel.closeQuickSettings();
        this.headerShortcut.get_parent()?.remove_child(this.headerShortcut);
        this.pillShortcut.get_parent()?.remove_child(this.pillShortcut);
        if (this.originalClip) Main.panel.set_clip(...this.originalClip);
        else Main.panel.remove_clip();
        this.originalClip = undefined;
    }

    attach(container, width, palette, header, indicator, close) {
        this.container = container;
        this.header = header;
        this.indicator = indicator;
        this.close = close;
        this.host.width = width;
        this.host.style = 'color: ' + palette.foreground + ';';
        container.insert_child_at_index(this.host, 0);
        if (this.saved) this._mountHeader();
    }

    _mountHeader() {
        this.container.remove_child(this.header);
        this.header.x_expand = false;
        this.centerHost.add_child(this.header);
        this.header.remove_child(this.close);
        this.rightHost.add_child(this.close);
    }

    _unmountHeader() {
        if (this.header?.get_parent() !== this.centerHost) return;
        this.centerHost.remove_child(this.header);
        this.header.x_expand = true;
        this.container.insert_child_at_index(this.header, 1);
        this.rightHost.remove_child(this.close);
        this.header.add_child(this.close);
    }

    detach() {
        this.headerShortcut.get_parent()?.remove_child(this.headerShortcut);
        this._unmountHeader();
        this.container.remove_child(this.host);
        this.pillHost.get_parent()?.remove_child(this.pillHost);
        this.container = this.header = this.close = null;
    }

    _moveControls(source, target, nativeParent) {
        if (source === target) return;
        const children = source.get_children();
        const nextIndex = nativeParent.get_n_children();
        children.forEach((actor, index) => {
            if (actor === this.close || actor === this.pillShortcut) return;
            // Snapshot positions before removing siblings from the native box.
            if (!this.origins.has(actor)) {
                this.origins.set(actor, {parent: nativeParent,
                    index: source === nativeParent ? index : nextIndex + index});
            }
            this._closeMenuFor(actor);
            source.remove_child(actor);
            target.add_child(actor);
        });
    }

    _closeMenuFor(actor) {
        const menu = Main.panel.menuManager.activeMenu;
        const anchor = menu?.sourceActor;
        if (menu?.isOpen && anchor && (actor === anchor || actor.contains(anchor)))
            menu.close();
    }

    placePillControls(show) {
        if (!this.saved) { this._returnItems(); return; }
        const target = show ? this.pillHost : this.rightHost;
        const nativeRight = Main.panel._rightBox;
        // Include newly registered indicators, without touching controls owned by a dock.
        for (const source of [nativeRight, this.pillHost, this.rightHost])
            this._moveControls(source, target, nativeRight);
    }

    _returnItems() {
        const returning = [];
        for (const [box, fallback] of [[this.leftHost, Main.panel._leftBox],
            [this.rightHost, Main.panel._rightBox], [this.pillHost, Main.panel._rightBox]]) {
            for (const actor of box.get_children()) {
                if (actor === this.close || actor === this.pillShortcut) continue;
                const origin = this.origins.get(actor);
                returning.push({actor, box, parent: origin?.parent ?? fallback,
                    index: origin?.index ?? Infinity});
            }
        }
        returning.sort((a, b) => a.index - b.index);
        for (const {actor, box, parent, index} of returning) {
            this._closeMenuFor(actor);
            box.remove_child(actor);
            parent.insert_child_at_index(actor, Math.min(index, parent.get_n_children()));
        }
        // A dock can have taken an item. Its remembered Forma parent remains
        // alive, and a later sync returns that item when the dock releases it.
        this.origins.clear();
    }

    _setReservation(release) {
        const layout = Main.layoutManager;
        const bar = layout.panelBox;
        const record = layout._trackedActors.find(item => item.actor === bar);
        if (!record) { this.reservation = null; return; }
        if (release && record.affectsStruts) {
            // Keep the chrome record and its fullscreen visibility handlers
            // intact. Only the work-area reservation changes.
            this.reservation = record;
            record.affectsStruts = false;
            layout._queueUpdateRegions();
        } else if (!release && this.reservation) {
            if (this.reservation === record) {
                record.affectsStruts = true;
                layout._queueUpdateRegions();
            }
            this.reservation = null;
        }
    }

    sync(visible, showPill = false, fullscreen = false) {
        const panel = Main.panel;
        const bar = Main.layoutManager.panelBox;
        const date = panel.statusArea.dateMenu?.container;
        const dockOwnsBar = bar.opacity === 0 && panel.opacity === 0;
        const enabled = visible && !dockOwnsBar && panel.get_parent() === bar;
        // Keep this reservation disabled through fullscreen and overview
        // transitions. Maximized apps can then cover the desktop pill.
        this._setReservation(enabled);
        if (!enabled || Main.overview.visible || fullscreen) {
            this.restore(true);
            return;
        }
        const dashToDock = Main.extensionManager.lookup('dash-to-dock@micxgx.gmail.com');
        if (dashToDock?.state === ExtensionState.ACTIVE) {
            if (this.saved) this.restore(true);
            this._showShortcuts(showPill);
            return;
        }
        this._restoreShortcuts();
        if (!this.saved) {
            this._returnItems();
            this.saved = {reactive: panel.reactive, hadFrameClass: panel.has_style_class_name('forma-panel-frame'),
                date, dateVisible: date?.visible};
            this._mountHeader();
            this.host.show();
        }
        this._moveControls(panel._leftBox, this.leftHost, panel._leftBox);
        if (date && panel.contains(date)) date.hide();
        panel.add_style_class_name('forma-panel-frame');
        // The transparent native frame must let clicks reach Forma's pill.
        panel.reactive = false;
        this.placePillControls(showPill);
        const box = showPill ? this.pillHost : this.rightHost;
        if (!showPill && box.get_last_child() !== this.close)
            box.set_child_above_sibling(this.close, null);
        const end = showPill ? null : this.close;
        if (this.indicator.get_parent() === box && this.indicator.get_next_sibling() !== end) {
            if (showPill) box.set_child_above_sibling(this.indicator, null);
            else box.set_child_below_sibling(this.indicator, this.close);
        }
    }

    get menuOpen() {
        if (this.saved) return Boolean(Main.panel.menuManager.activeMenu?.isOpen);
        return this.originalClip !== undefined && Boolean(Main.panel.statusArea.quickSettings?.menu?.isOpen);
    }

    restore(keepReservation = false) {
        this._restoreShortcuts();
        if (!keepReservation) this._setReservation(false);
        this._returnItems();
        if (!this.saved) return;
        this._unmountHeader();
        if (this.saved.date && Main.panel.contains(this.saved.date))
            this.saved.date.visible = this.saved.dateVisible;
        if (!this.saved.hadFrameClass) Main.panel.remove_style_class_name('forma-panel-frame');
        Main.panel.reactive = this.saved.reactive;
        this.saved = null;
        this.host.hide();
    }

    destroy() {
        this.restore();
        this.leftHost.destroy();
        this.centerHost.destroy();
        this.rightHost.destroy();
        this.host.destroy();
        this.pillHost.destroy();
        this.headerShortcut.destroy();
        this.pillShortcut.destroy();
        this.origins.clear();
    }
}
