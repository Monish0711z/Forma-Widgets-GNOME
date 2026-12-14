// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// These two containers outlive the dashboard and performance views. Shell and
// docks can retain references to the parents of native indicators.
export class NativePanel {
    constructor() {
        this.host = new St.Bin({x_expand: true, visible: false});
        this.pillHost = new St.BoxLayout({style_class: 'forma-pill-controls',
            visible: false, height: 32, reactive: true});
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
        // Docks remember the clock's next sibling when taking it. Never let
        // that reference point to a header destroyed on the next tab switch.
        Main.panel._centerBox.insert_child_at_index(this.header, 0);
        this.header.remove_child(this.close);
        Main.panel._rightBox.insert_child_at_index(this.close, 0);
    }

    _unmountHeader() {
        if (this.header?.get_parent() !== Main.panel._centerBox) return;
        Main.panel._centerBox.remove_child(this.header);
        this.header.x_expand = true;
        this.container.insert_child_at_index(this.header, 1);
        Main.panel._rightBox.remove_child(this.close);
        this.header.add_child(this.close);
    }

    detach() {
        this._unmountHeader();
        this.container.remove_child(this.host);
        this.pillHost.get_parent()?.remove_child(this.pillHost);
        this.container = this.header = this.close = null;
    }

    placePillControls(show) {
        // Read the actual children each time. A dock can take or return items
        // while the pill is closed, and extensions can remove their own icons.
        const box = Main.panel._rightBox;
        const source = show ? box : this.pillHost;
        const target = show ? this.pillHost : box;
        for (const actor of source.get_children()) {
            if (actor === this.close) continue;
            source.remove_child(actor);
            target.add_child(actor);
        }
    }

    sync(visible, showPill = false) {
        const panel = Main.panel;
        const parent = panel.get_parent();
        const bar = Main.layoutManager.panelBox;
        const date = panel.statusArea.dateMenu?.container;
        // A dock may take only Quick Settings. Merge the remaining visible
        // bar in that case, without pulling any controls out of the dock.
        const dockOwnsBar = bar.opacity === 0 && panel.opacity === 0;
        if (!visible || dockOwnsBar || (parent !== bar && parent !== this.host)) {
            this.restore();
            return;
        }
        if (!this.saved) {
            this.saved = {parent, index: parent.get_children().indexOf(panel),
                width: panel.width, expand: panel.x_expand, align: panel.x_align,
                date, dateVisible: date?.visible};
            this._mountHeader();
            parent.remove_child(panel);
            panel.width = -1;
            panel.x_expand = true;
            panel.x_align = Clutter.ActorAlign.FILL;
            panel.add_style_class_name('forma-native-panel');
            this.host.set_child(panel);
            this.host.show();
        }
        if (date && panel.contains(date)) date.hide();
        this.placePillControls(showPill);
        const box = showPill ? this.pillHost : panel._rightBox;
        if (!showPill && box.get_last_child() !== this.close)
            box.set_child_above_sibling(this.close, null);
        const end = showPill ? null : this.close;
        if (this.indicator.get_parent() === box && this.indicator.get_next_sibling() !== end) {
            if (showPill) box.set_child_above_sibling(this.indicator, null);
            else box.set_child_below_sibling(this.indicator, this.close);
        }
    }

    get menuOpen() {
        return Boolean(this.saved && Main.panel.menuManager.activeMenu?.isOpen);
    }

    restore() {
        this.placePillControls(false);
        if (!this.saved) return;
        const panel = Main.panel;
        this._unmountHeader();
        if (this.saved.date) this.saved.date.visible = this.saved.dateVisible;
        if (panel.get_parent() === this.host) {
            this.host.set_child(null);
            this.saved.parent.insert_child_at_index(panel, this.saved.index);
            panel.width = this.saved.width;
            panel.x_expand = this.saved.expand;
            panel.x_align = this.saved.align;
        }
        panel.remove_style_class_name('forma-native-panel');
        this.saved = null;
        this.host.hide();
    }

    destroy() {
        this.restore();
        this.host.destroy();
        this.pillHost.destroy();
    }
}
