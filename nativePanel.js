// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import GObject from 'gi://GObject';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const CenteredPanelHeader = GObject.registerClass(
class CenteredPanelHeader extends Clutter.LayoutManager {
    vfunc_get_preferred_width(container, forHeight) {
        const widths = container.get_children().map(child => child.get_preferred_width(forHeight));
        const gap = container.get_theme_node().get_length('spacing');
        return [0, 1].map(size => widths.reduce((total, width) => total + width[size], 2 * gap));
    }

    vfunc_get_preferred_height(container, forWidth) {
        const heights = container.get_children().map(child => child.get_preferred_height(forWidth));
        return [0, 1].map(size => Math.max(0, ...heights.map(height => height[size])));
    }

    vfunc_allocate(container, allocation) {
        const children = container.get_children();
        if (children.length !== 3) return;
        const width = allocation.x2 - allocation.x1;
        const height = allocation.y2 - allocation.y1;
        const gap = Math.min(width / 2, container.get_theme_node().get_length('spacing'));
        const naturalWidths = children.map(child => child.get_preferred_width(height)[1]);
        const total = naturalWidths.reduce((sum, value) => sum + value, 0);
        const shrink = total > 0 ? Math.min(1, (width - 2 * gap) / total) : 1;
        const [left, center, right] = naturalWidths.map(value => value * shrink);
        const centerStart = Math.max(left + gap,
            Math.min((width - center) / 2, width - right - gap - center));
        const starts = [0, centerStart, width - right];
        const widths = [left, center, right];
        children.forEach((child, i) => {
            const start = allocation.x1 + starts[i];
            child.allocate(new Clutter.ActorBox({
                x1: Math.round(start), y1: allocation.y1,
                x2: Math.round(start + widths[i]), y2: allocation.y2,
            }));
        });
    }
});

// Keep GNOME's panel in its original chrome container. Docks and the overview
// depend on that actor's allocation, even while its buttons appear in Forma.
export class NativePanel {
    constructor() {
        this.host = new St.Widget({x_expand: true, visible: false,
            layout_manager: new CenteredPanelHeader(),
            style_class: 'forma-native-panel'});
        this.leftHost = new St.BoxLayout({style_class: 'forma-native-left', clip_to_allocation: true});
        this.centerHost = new St.BoxLayout({clip_to_allocation: true});
        this.rightHost = new St.BoxLayout({style_class: 'forma-native-right', clip_to_allocation: true});
        for (const box of [this.leftHost, this.centerHost, this.rightHost]) this.host.add_child(box);
        this.pillHost = new St.BoxLayout({style_class: 'forma-pill-controls',
            visible: false, height: 32, reactive: true});
        this.origins = new Map();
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
            if (actor === this.close) return;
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
                if (actor === this.close) continue;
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

    fadeInAfterMaximize() {
        const panel = Main.panel;
        if (panel.opacity === 0 || panel.get_transition('opacity')) return;
        const opacity = panel.opacity;
        this.maximizeFadeOpacity = opacity;
        panel.opacity = Math.round(opacity * 0.35);
        panel.ease({
            opacity,
            duration: 180,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            onStopped: () => { this.maximizeFadeOpacity = undefined; },
        });
    }

    finishMaximizeFade() {
        if (this.maximizeFadeOpacity === undefined) return;
        const opacity = this.maximizeFadeOpacity;
        this.maximizeFadeOpacity = undefined;
        Main.panel.remove_transition('opacity');
        Main.panel.opacity = opacity;
    }

    get menuOpen() {
        return Boolean(this.saved && Main.panel.menuManager.activeMenu?.isOpen);
    }

    restore(keepReservation = false) {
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
        this.finishMaximizeFade();
        this.restore();
        this.leftHost.destroy();
        this.centerHost.destroy();
        this.rightHost.destroy();
        this.host.destroy();
        this.pillHost.destroy();
        this.origins.clear();
    }
}
