// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import {toggleFocus, readReminders, nextReminder} from './pillModel.js';
import {weatherArt} from './art.js';
import {renderPerformance} from './performanceView.js';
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
    constructor(owner) {
        this.owner = owner;
        this.settings = owner._settings;
        this.host = new St.Widget({x_expand: true, visible: false,
            layout_manager: new CenteredPanelHeader(),
            style_class: 'forma-native-panel'});
        this.leftHost = new St.BoxLayout({style_class: 'forma-native-left', clip_to_allocation: true});
        this.centerHost = new St.BoxLayout({clip_to_allocation: true});
        this.rightHost = new St.BoxLayout({style_class: 'forma-native-right', clip_to_allocation: true});
        for (const box of [this.leftHost, this.centerHost, this.rightHost]) this.host.add_child(box);
        this.pillHost = new St.BoxLayout({style_class: 'forma-pill-controls',
            visible: false, height: 32, reactive: true});
        this.activityHost = new St.BoxLayout({style_class: 'forma-capture-controls',
            height: 28, y_align: Clutter.ActorAlign.CENTER});
        this.captureOrigins = [];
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
        this.wideDateLabel = new St.Label({y_align: Clutter.ActorAlign.CENTER, style_class: 'forma-bar-date'});
        this.wideWeather.add_child(this.wideClock);
        this.wideWeather.add_child(this.wideDateLabel);
        this.wideWeather.add_child(this.wideWeatherIcon);
        this.wideWeather.add_child(this.wideWeatherLabel);
        this.wideWeather.add_child(new St.Icon({icon_name: 'preferences-system-notifications-symbolic', icon_size: 14}));
        this.wideStatus = new St.Button({accessible_name: 'Time, weather, and notifications', can_focus: true,
            style_class: 'forma-wide-status', y_align: Clutter.ActorAlign.CENTER, child: this.wideWeather});
        this.wideTools.add_child(this.wideStatus);
        this.wideTabs = new St.BoxLayout({style_class: 'forma-wide-tabs', y_align: Clutter.ActorAlign.CENTER});
        this.widePerformance = new St.Button({label: 'Performance', can_focus: true,
            accessible_name: 'Performance', style_class: 'forma-wide-tab'});
        this.wideTabs.add_child(this.widePerformance);
        this.wideTools.add_child(this.wideTabs);
        this.wideMenu = new PopupMenu.PopupMenu(this.wideStatus, 0.5, St.Side.TOP);
        Main.uiGroup.add_child(this.wideMenu.actor);
        this.wideMenu.box.add_style_class_name('forma-status-popup');
        this.wideMenu.actor.hide();
        Main.panel.menuManager.addMenu(this.wideMenu);
        const toggleDashboard = () => {
            if (!this.wideMenu.isOpen) {
                this.wideSearch.dismiss();
                this._fillWideMenu();
            }
            this.wideMenu.toggle();
        };
        this.wideStatus.connect('clicked', toggleDashboard);
        this.performanceMenu = new PopupMenu.PopupMenu(this.widePerformance, 0.5, St.Side.TOP);
        Main.uiGroup.add_child(this.performanceMenu.actor);
        this.performanceMenu.actor.hide();
        this.performanceMenu.box.add_style_class_name('forma-status-popup');
        Main.panel.menuManager.addMenu(this.performanceMenu);
        this.widePerformance.connect('clicked', () => {
            if (!this.performanceMenu.isOpen) {
                this.wideSearch.dismiss();
                this._fillWidePerformance();
            }
            this.performanceMenu.toggle();
        });
        this.performanceMenu.connect('open-state-changed', (_menu, open) => {
            if (open) this.widePerformance.add_style_pseudo_class('checked');
            else this.widePerformance.remove_style_pseudo_class('checked');
            if (open) {
                owner._performance.setActive(true);
                this.widePerformanceView?.update();
            } else {
                owner._performance?.setActive(false);
                this.widePerformanceView = null;
                this.performanceMenu.removeAll();
            }
        });
        this.wideEntry = new St.Entry({hint_text: 'Search', accessible_name: 'Search apps, files and actions',
            can_focus: true, width: 187, height: 26, y_align: Clutter.ActorAlign.CENTER,
            style_class: 'forma-pill-search forma-wide-search'});
        this.wideEntry.set_primary_icon(new St.Icon({icon_name: 'system-search-symbolic', icon_size: 15}));
        this.wideTools.add_child(this.wideEntry);
        this.focusIcon = new St.Icon({icon_name: 'alarm-symbolic', icon_size: 15});
        this.focusLabel = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        const focusContent = new St.BoxLayout({style: 'spacing: 6px;'});
        focusContent.add_child(this.focusIcon);
        focusContent.add_child(this.focusLabel);
        this.wideFocus = new St.Button({child: focusContent, can_focus: true,
            style_class: 'forma-bar-action', y_align: Clutter.ActorAlign.CENTER});
        this.wideFocus.connect('clicked', () => {
            toggleFocus(this.settings);
            owner._panel?.refreshPill();
        });
        this.wideTools.add_child(this.wideFocus);
        this.playIcon = new St.Icon({icon_size: 15});
        this.widePlay = new St.Button({child: this.playIcon, can_focus: true,
            style_class: 'forma-bar-action', y_align: Clutter.ActorAlign.CENTER});
        this.widePlay.connect('clicked', () => owner._media.command('PlayPause'));
        this.wideTools.add_child(this.widePlay);
        this.wideSearch = new PillSearch(this.wideEntry, Main.uiGroup, null,
            () => this.wideEntry.mapped && this.wideTools.visible && !Main.overview.visible, owner, false);
        this.wideSearch.popup.width = 352;
        this.wideSearch.popup.connect('notify::visible', () => this._positionWideSearch());
        this.wideEntry.clutter_text.connect('key-focus-in', () => {
            this.wideMenu.close();
            this.performanceMenu.close();
        });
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
        this._returnCapture();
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

    // Dhruva leaves these buttons on the hidden panel. Keep GNOME's timer,
    // click gestures and accessibility labels by moving the original containers.
    _syncCapture(showPill) {
        const target = showPill ? this.pillHost : this.header;
        const right = Main.panel._rightBox;
        const indicators = ['screenRecording', 'screenSharing']
            .map(role => Main.panel.statusArea[role])
            .filter(item => item?.visible && item.container.visible)
            .map(item => item.container)
            .filter(actor => [right, this.activityHost].includes(actor.get_parent()));
        if (target === this.activityHost.get_parent() &&
            indicators.length === this.captureOrigins.length &&
            indicators.every((actor, i) => actor === this.captureOrigins[i].actor))
            return;
        this._returnCapture();
        if (!target || !indicators.length) return;
        for (const actor of indicators) {
            this.captureOrigins.push({actor, index: right.get_children().indexOf(actor)});
            right.remove_child(actor);
            this.activityHost.add_child(actor);
        }
        if (showPill) target.add_child(this.activityHost);
        else target.insert_child_below(this.activityHost, this.close);
    }

    _returnCapture() {
        this.activityHost.get_parent()?.remove_child(this.activityHost);
        const right = Main.panel._rightBox;
        for (const {actor, index} of this.captureOrigins.reverse()) {
            if (actor.get_parent() !== this.activityHost) continue;
            this.activityHost.remove_child(actor);
            right.insert_child_at_index(actor, Math.min(index, right.get_n_children()));
        }
        this.captureOrigins = [];
    }

    _returnItems() {
        this._returnCapture();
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
        const hybrid = visible && dockOwnsBar && !fullscreen && !Main.overview.visible &&
            Main.extensionManager.lookup('dhruva@narkagni')?.state === ExtensionState.ACTIVE;
        if (hybrid) {
            if (this.saved) this.restore();
            this._syncCapture(showPill);
            return;
        }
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

    showWidePill({palette, pillWidth, animate, weather, use24h, media}) {
        const panel = Main.panel;
        const bar = Main.layoutManager.panelBox;
        const expanded = panel.has_style_class_name('forma-expanded-pill');
        panel.add_style_class_name('forma-expanded-pill');
        if (palette._adaptive.dark)
            panel.add_style_class_name('forma-expanded-pill-dark');
        else
            panel.remove_style_class_name('forma-expanded-pill-dark');
        const surface = this.widePill;
        const style = `border-bottom: 1px solid ${rgba(palette.accent, 26)}; background-gradient-start: ${rgba(palette.panel, 96)};
            background-gradient-end: ${rgba(palette.background, 93)};`;
        if (surface.style !== style) surface.style = style;
        const sideWidth = Math.max(panel._leftBox.get_preferred_width(-1)[1],
            panel._rightBox.get_preferred_width(-1)[1]);
        const room = bar.width - 2 * sideWidth;
        this.wideTools.visible = room >= 180;
        this.wideTabs.visible = false;
        this.widePerformance.label = room >= 620 ? 'Performance' : '◉';
        this.wideEntry.visible = false;
        this.wideEntry.width = Math.min(220, Math.max(126, room - 760));
        this.wideDateLabel.visible = room >= 820;
        this.wideFocus.visible = false;
        this.widePlay.visible = false;
        if (this.wideTools.visible) {
            const date = panel.statusArea.dateMenu?.container;
            if (!this.wideDate && date && panel.contains(date))
                this.wideDate = {actor: date, visible: date.visible};
            this.wideDate?.actor.hide();
            this.wideEntry.style = `color: ${palette.foreground}; background-color: ${rgba(palette.foreground, 10)};`;
            const chip = `color: ${palette.foreground}; background-color: ${rgba(palette.accent, 14)};`;
            const accent = `color: ${palette.background}; background-color: ${palette.accent};`;
            this.wideStatus.style = chip;
            this.wideTabs.style = chip;
            this.performanceMenu.box.style = `color: ${palette.foreground}; background-color: ${rgba(palette.panel, 97)}; border: 1px solid ${rgba(palette.foreground, 14)}; border-radius: 24px;`;
            this.widePerformanceView?.update();
            this.wideClock.style = accent + ' padding: 2px 10px; border-radius: 13px;';
            this.wideDateLabel.text = GLib.DateTime.new_now_local().format('%a %e %b');
            this.widePlay.style = chip;
            if (this.widePlay.visible) {
                const playing = media.status === 'Playing';
                this.playIcon.icon_name = playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
                this.widePlay.accessible_name = playing ? 'Pause music' : 'Play music';
            }
            this.wideMenu.box.style = `color: ${palette.foreground}; background-color: ${rgba(palette.panel, 97)}; border: 1px solid ${rgba(palette.foreground, 14)}; border-radius: 24px;`;
            this.wideSearch.setPalette(palette);
            this.widePalette = palette;
            this.wideUse24h = use24h;
            this.wideClock.text = GLib.DateTime.new_now_local().format(use24h ? '%H:%M' : '%I:%M');
            this._updateWideWeather(weather, palette.accent);
            if (room < 820 && weather && Number.isFinite(weather.temperature_2m))
                this.wideWeatherLabel.text = Math.round(weather.temperature_2m) + '°';
            const left = Number(this.settings.get_int64('focus-end')) - Math.floor(Date.now() / 1000);
            this.wideFocus.style = left > 0 ? accent : chip;
            this.focusIcon.icon_name = left > 0 ? 'media-playback-pause-symbolic' : 'alarm-symbolic';
            const paused = this.settings.get_int('focus-left');
            const resume = paused > 0 && paused < this.settings.get_int('focus-minutes') * 60;
            this.focusLabel.text = left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` :
                resume ? 'Resume' : 'Focus';
            this.wideFocus.accessible_name = left > 0 ? 'Pause focus' : resume ? 'Resume focus' : 'Start focus';
            if (room < 304) {
                this.wideWeatherIcon.hide();
                this.wideWeatherLabel.hide();
            }
        } else {
            this._restoreWideDate();
            this.wideMenu.close();
            this.performanceMenu.close();
        }
        if (!this.wideTabs.visible) this.performanceMenu.close();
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
        this.weatherReport = null;
        if (!available) return;
        const report = condition(weather.weather_code, Boolean(weather.is_day));
        const iconKey = `${report.kind}:${accent}`;
        if (this.wideWeatherKey !== iconKey) {
            this.wideWeatherIcon.set_child(weatherArt(report.kind, accent, 20));
            this.wideWeatherKey = iconKey;
        }
        this.weatherReport = `${Math.round(weather.temperature_2m)}° ${report.text}`;
        this.wideWeatherLabel.text = this.weatherReport;
    }

    _fillWidePerformance() {
        const monitor = Main.layoutManager.primaryMonitor;
        const width = Math.min(868, monitor.width - 48);
        const wrapper = new PopupMenu.PopupBaseMenuItem({
            reactive: false, activate: false, can_focus: false, style_class: 'forma-status-content',
        });
        const content = column(10);
        const heading = text('Performance', 'forma-title');
        content.add_child(heading);
        const scroll = new St.ScrollView({width, overlay_scrollbars: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC});
        const body = column();
        scroll.set_child(body);
        content.add_child(scroll);
        wrapper.add_child(content);
        this.performanceMenu.removeAll();
        this.performanceMenu.addMenuItem(wrapper);
        this.widePerformanceView = renderPerformance(body, this.owner, this.widePalette, width);
        scroll.height = Math.min(this.widePerformanceView.canvas.height, Math.max(120, monitor.height - 180));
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
        const time = text(now.format(this.wideUse24h ? '%H:%M' : '%I:%M %p'));
        time.style = `font-size: 34px; font-weight: 600; color: ${this.widePalette.accent};`;
        calendarColumn.add_child(time);
        calendarColumn.add_child(text(now.format('%A, %e %B'), 'forma-status-date'));
        const weather = text(this.weatherReport ?? 'Weather unavailable', 'forma-small');
        calendarColumn.add_child(weather);
        const monthView = column(6);
        monthView.accessible_name = 'Calendar';
        calendarColumn.add_child(monthView);
        const palette = {...this.widePalette, width: 306, padding: 0};
        const showMonth = month => {
            monthView.destroy_all_children();
            renderCalendar(monthView, palette, month, showMonth, this.settings);
        };
        showMonth(0);
        const notifications = this._wideNotifications(twoColumns ? 3 : 2);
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
        const header = new St.BoxLayout({x_expand: true});
        header.add_child(text('Notifications', 'forma-status-date'));
        header.add_child(new St.Widget({x_expand: true}));
        const clear = new St.Button({label: 'Clear all', can_focus: true,
            style_class: 'forma-bar-action', accessible_name: 'Clear all dismissible notifications'});
        header.add_child(clear);
        list.add_child(header);
        const notifications = Main.messageTray.getSources().flatMap(source =>
            source.notifications.map(notification => ({source, notification})));
        notifications.sort((a, b) => b.notification.datetime.compare(a.notification.datetime));
        clear.reactive = clear.can_focus = notifications.some(({notification}) => !notification.resident);
        clear.opacity = clear.reactive ? 255 : 100;
        clear.connect('clicked', () => {
            for (const {source, notification} of notifications) {
                if (!notification.resident && source.notifications.includes(notification))
                    notification.destroy();
            }
            this._fillWideMenu();
        });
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
            const line = new St.BoxLayout({x_expand: true, style: 'spacing: 4px;'});
            line.add_child(item);
            if (!notification.resident) {
                const dismiss = new St.Button({label: '×', can_focus: true, style_class: 'forma-bar-action',
                    accessible_name: `Dismiss ${notification.title}`});
                dismiss.connect('clicked', () => {
                    if (source.notifications.includes(notification)) notification.destroy();
                    this._fillWideMenu();
                });
                line.add_child(dismiss);
            }
            list.add_child(line);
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
        this.performanceMenu.close();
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
        this.activityHost.destroy();
        this.widePill.destroy();
        this.wideSearch.destroy();
        this.performanceMenu.destroy();
        this.wideMenu.destroy();
        this.wideTools.destroy();
        this.settings = null;
        this.owner = null;
        this.origins.clear();
    }
}
