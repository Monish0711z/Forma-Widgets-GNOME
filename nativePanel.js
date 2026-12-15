// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {weatherArt} from './art.js';
import {rgba} from './model.js';
import {condition} from './weather.js';
import {PillSearch} from './pillSearch.js';
import {column, renderCalendar, text} from './views.js';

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
        this.wideControlOpacity = new Map();
        this.quickTrigger = Main.panel.statusArea.quickSettings;
        this.quickTrigger.add_style_class_name('forma-quick-trigger');
        const bar = Main.layoutManager.panelBox;
        this.widePill = new St.Widget({visible: false, style_class: 'forma-wide-pill'});
        this.widePill.add_constraint(new Clutter.BindConstraint({
            source: bar, coordinate: Clutter.BindCoordinate.ALL,
        }));
        this.widePill.set_pivot_point(0.5, 0.5);
        bar.get_parent().insert_child_below(this.widePill, bar);
        this.wideTools = new St.BoxLayout({visible: false, style_class: 'forma-wide-tools'});
        this.wideWeather = new St.BoxLayout({style_class: 'forma-wide-weather',
            y_align: Clutter.ActorAlign.CENTER});
        this.wideWeatherIcon = new St.Bin({y_align: Clutter.ActorAlign.CENTER});
        this.wideWeatherLabel = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this.wideClock = new St.Label({style_class: 'forma-pill-digits', y_align: Clutter.ActorAlign.CENTER});
        this.wideWeather.add_child(this.wideClock);
        this.wideWeather.add_child(this.wideWeatherIcon);
        this.wideWeather.add_child(this.wideWeatherLabel);
        this.wideWeather.add_child(new St.Icon({icon_name: 'preferences-system-notifications-symbolic', icon_size: 14}));
        this.wideStatus = new St.Button({accessible_name: 'Time, weather, and notifications', can_focus: true,
            style_class: 'forma-wide-status', y_align: Clutter.ActorAlign.CENTER, child: this.wideWeather});
        this.wideTools.add_child(this.wideStatus);
        this.wideMenu = new PopupMenu.PopupMenu(this.wideStatus, 0.5, St.Side.TOP);
        Main.uiGroup.add_child(this.wideMenu.actor);
        this.wideMenu.box.add_style_class_name('forma-status-popup');
        this.wideMenu.actor.hide();
        Main.panel.menuManager.addMenu(this.wideMenu);
        this.wideStatus.connect('clicked', () => {
            if (!this.wideMenu.isOpen) {
                this.wideSearch.dismiss();
                this._fillWideMenu();
            }
            this.wideMenu.toggle();
        });
        this.wideEntry = new St.Entry({hint_text: 'Search apps and files', accessible_name: 'Search apps and files',
            can_focus: true, width: 187, height: 26, y_align: Clutter.ActorAlign.CENTER,
            style_class: 'forma-pill-search forma-wide-search'});
        this.wideEntry.set_primary_icon(new St.Icon({icon_name: 'system-search-symbolic', icon_size: 15}));
        this.wideTools.add_child(this.wideEntry);
        this.wideSearch = new PillSearch(this.wideEntry, Main.uiGroup, null,
            () => this.wideEntry.mapped && this.wideTools.visible && !Main.overview.visible, true);
        this.wideSearch.popup.width = 352;
        this.wideSearch.popup.connect('notify::visible', () => this._positionWideSearch());
        this.wideEntry.clutter_text.connect('key-focus-in', () => this.wideMenu.close());
        Main.panel._centerBox.add_child(this.wideTools);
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

    showWidePill({palette, pillWidth, animate, weather, use24h}) {
        const panel = Main.panel;
        const bar = Main.layoutManager.panelBox;
        const expanded = panel.has_style_class_name('forma-expanded-pill');
        panel.add_style_class_name('forma-expanded-pill');
        if (palette._adaptive.dark)
            panel.add_style_class_name('forma-expanded-pill-dark');
        else
            panel.remove_style_class_name('forma-expanded-pill-dark');
        const surface = this.widePill;
        const style = `background-gradient-start: ${rgba(palette.background, 94)};
            background-gradient-end: ${rgba(palette.panel, 90)};`;
        if (surface.style !== style) surface.style = style;
        const sideWidth = Math.max(panel._leftBox.get_preferred_width(-1)[1],
            panel._rightBox.get_preferred_width(-1)[1]);
        this.wideTools.visible = bar.width - 2 * sideWidth >= 180;
        this.wideEntry.visible = bar.width - 2 * sideWidth >= 390;
        if (this.wideTools.visible) {
            const date = panel.statusArea.dateMenu?.container;
            if (!this.wideDate && date && panel.contains(date))
                this.wideDate = {actor: date, visible: date.visible};
            this.wideDate?.actor.hide();
            this.wideEntry.style = `color: ${palette.foreground}; background-color: ${rgba(palette.foreground, 10)};`;
            this.wideStatus.style = `color: ${palette.foreground}; background-color: ${rgba(palette.foreground, 10)};`;
            this.wideMenu.box.style = `color: ${palette.foreground}; background-color: ${rgba(palette.panel, 98)};`;
            this.wideSearch.setPalette(palette);
            this.widePalette = palette;
            this.wideUse24h = use24h;
            this.wideClock.text = GLib.DateTime.new_now_local().format(use24h ? '%H:%M' : '%I:%M');
            this._updateWideWeather(weather, palette.accent);
        } else {
            this._restoreWideDate();
            this.wideMenu.close();
        }
        if (!this.wideEntry.visible || !this.wideTools.visible) this.wideSearch.dismiss();
        if (expanded) return;
        const start = surface.visible ? surface.scale_x : this._widePillScale(pillWidth);
        surface.remove_all_transitions();
        surface.scale_x = animate ? start : 1;
        surface.opacity = 255;
        surface.show();
        if (!animate) return;
        surface.ease({scale_x: 1, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
        for (const box of [panel._leftBox, panel._centerBox, panel._rightBox]) {
            if (box.get_transition('opacity')) continue;
            const opacity = box.opacity;
            this.wideControlOpacity.set(box, opacity);
            box.opacity = 0;
            box.ease({opacity, delay: 160, duration: 110, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onStopped: () => this.wideControlOpacity.delete(box)});
        }
    }

    _updateWideWeather(weather, accent) {
        const available = Boolean(weather && Number.isFinite(weather.weather_code) &&
            Number.isFinite(weather.temperature_2m));
        this.wideWeatherIcon.visible = available;
        this.wideWeatherLabel.visible = available;
        if (!available) return;
        const report = condition(weather.weather_code, Boolean(weather.is_day));
        const iconKey = `${report.kind}:${accent}`;
        if (this.wideWeatherKey !== iconKey) {
            this.wideWeatherIcon.set_child(weatherArt(report.kind, accent, 20));
            this.wideWeatherKey = iconKey;
        }
        this.wideWeatherLabel.text = `${Math.round(weather.temperature_2m)}° ${report.text}`;
    }

    _fillWideMenu() {
        const now = GLib.DateTime.new_now_local();
        const twoColumns = Main.layoutManager.primaryMonitor.width >= 700;
        const wrapper = new PopupMenu.PopupBaseMenuItem({
            reactive: false, activate: false, can_focus: false, style_class: 'forma-status-content',
        });
        const content = new St.BoxLayout({
            orientation: twoColumns ? Clutter.Orientation.HORIZONTAL : Clutter.Orientation.VERTICAL,
            style_class: 'forma-status-columns',
        });
        const calendarColumn = column(10);
        calendarColumn.width = 306;
        const date = text(now.format(this.wideUse24h ? '%A, %B %e · %H:%M' : '%A, %B %e · %I:%M %p'),
            'forma-status-date');
        calendarColumn.add_child(date);
        calendarColumn.add_child(text(this.wideWeatherLabel.visible ? this.wideWeatherLabel.text : 'Weather unavailable'));
        const monthView = column(6);
        monthView.accessible_name = 'Calendar';
        calendarColumn.add_child(monthView);
        const palette = {...this.widePalette, width: 306, padding: 0};
        const showMonth = month => {
            monthView.destroy_all_children();
            renderCalendar(monthView, palette, month, showMonth);
        };
        showMonth(0);
        const notifications = this._wideNotifications(twoColumns ? 5 : 2);
        if (twoColumns) content.add_child(notifications);
        content.add_child(calendarColumn);
        if (!twoColumns) content.add_child(notifications);
        wrapper.add_child(content);
        this.wideMenu.removeAll();
        this.wideMenu.addMenuItem(wrapper);
    }

    _wideNotifications(limit) {
        const list = column(6);
        list.width = 260;
        list.add_child(text('Notifications', 'forma-status-date'));
        const notifications = Main.messageTray.getSources().flatMap(source =>
            source.notifications.map(notification => ({source, notification})));
        notifications.sort((a, b) => b.notification.datetime.compare(a.notification.datetime));
        for (const {source, notification} of notifications.slice(0, limit)) {
            const details = column(3);
            const sender = text(source.title, 'forma-small');
            const title = text(notification.title, 'forma-status-notification-title');
            for (const label of [sender, title, text(notification.body ?? '', 'forma-small')]) {
                if (!label.text) {
                    label.destroy();
                    continue;
                }
                label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                details.add_child(label);
            }
            const item = new St.Button({child: details, can_focus: true, x_expand: true,
                accessible_name: `${source.title} · ${notification.title}`,
                style_class: 'forma-status-notification',
                style: `background-color: ${rgba(this.widePalette.foreground, 8)};`});
            item.connect('clicked', () => {
                this.wideMenu.close();
                if (source.notifications.includes(notification)) notification.activate();
            });
            list.add_child(item);
        }
        if (!notifications.length) list.add_child(text('No notifications', 'forma-small'));
        return list;
    }

    _positionWideSearch() {
        if (!this.wideSearch.popup.visible) return;
        const popup = this.wideSearch.popup;
        const monitor = Main.layoutManager.primaryMonitor;
        const [x, y] = this.wideEntry.get_transformed_position();
        const centered = x + (this.wideEntry.width - popup.width) / 2;
        popup.set_position(Math.round(Math.max(monitor.x + 8,
            Math.min(centered, monitor.x + monitor.width - popup.width - 8))),
        Math.round(y + this.wideEntry.height + 6));
        popup.get_parent().set_child_above_sibling(popup, null);
    }

    _restoreWideDate() {
        if (!this.wideDate) return;
        if (Main.panel.contains(this.wideDate.actor))
            this.wideDate.actor.visible = this.wideDate.visible;
        this.wideDate = null;
    }

    _widePillScale(pillWidth) {
        return Math.min(1, pillWidth / Math.max(1, Main.layoutManager.panelBox.width));
    }

    hideWidePill(pillWidth = null) {
        const surface = this.widePill;
        if (!surface.visible) return;
        const expanded = Main.panel.has_style_class_name('forma-expanded-pill');
        if (!expanded && pillWidth !== null) return;
        surface.remove_all_transitions();
        for (const [box, opacity] of this.wideControlOpacity) {
            box.remove_transition('opacity');
            box.opacity = opacity;
        }
        this.wideControlOpacity.clear();
        this.wideSearch.dismiss();
        this.wideMenu.close();
        this._restoreWideDate();
        this.wideTools.hide();
        Main.panel.remove_style_class_name('forma-expanded-pill');
        Main.panel.remove_style_class_name('forma-expanded-pill-dark');
        if (pillWidth === null) {
            surface.hide();
            return;
        }
        surface.ease({scale_x: this._widePillScale(pillWidth), opacity: 0, duration: 180,
            mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD, onComplete: () => surface.hide()});
    }

    get menuOpen() {
        return Boolean(this.saved && Main.panel.menuManager.activeMenu?.isOpen);
    }

    restore(keepReservation = false) {
        if (!keepReservation) {
            this.hideWidePill();
            this._setReservation(false);
        }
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
        this.quickTrigger.remove_style_class_name('forma-quick-trigger');
        this.leftHost.destroy();
        this.centerHost.destroy();
        this.rightHost.destroy();
        this.host.destroy();
        this.pillHost.destroy();
        this.widePill.destroy();
        this.wideSearch.destroy();
        this.wideMenu.destroy();
        this.wideTools.destroy();
        this.origins.clear();
    }
}
