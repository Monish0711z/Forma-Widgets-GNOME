// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {WorkspaceBackground as OverviewBackground} from 'resource:///org/gnome/shell/ui/workspace.js';
import {WorkspaceBackground as SwitchBackground} from 'resource:///org/gnome/shell/ui/workspaceAnimation.js';
import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import {IDS, NAMES, SHAPES, PALETTES, readConfig, preserveLegacyDefaults, updateConfig, resetWidget, panelGeometry, panelWorkArea, dashboardLayout, filledPanelRows, panelRows, rgba, snapPosition, arrangePosition, overlaps, resizeBounds, GRID} from './model.js';
import {roundGlass} from './glass.js';
import {flowerSurface} from './art.js';
import {render, column} from './views.js';
import {WeatherService} from './weather.js';
import {WallpaperTheme} from './wallpaper.js';
import {MediaService} from './media.js';
import {WidgetPanel} from './panel.js';
import {renderDashboard} from './panelViews.js';
import {PerformanceService} from './performance.js';
import {LyricsService} from './lyrics.js';
import {UpdateNotifier} from './updateNotify.js';

export default class FormaExtension extends Extension {
    enable() {
        this._stopping = false;
        this._lastMediaSignature = null;
        this._lastMediaArt = null;
        this._settings = this.getSettings();
        if (this._settings.get_int('design-version') < 2) {
            this._settings.set_string('previous-layout', this._settings.get_string('widgets'));
            this._settings.set_string('widgets', '{}');
            this._settings.set_int('design-version', 2);
        }
        preserveLegacyDefaults(this._settings);
        this._updates = []; this._cards = []; this._menus = [];
        this._widgetSignals = new Map();
        this._month = 0; this._dragging = false;
        this._calendarBack = false; this._calendarFlip = false; this._calendarClick = null;
        this._pendingBuild = false;
        this._panelOpen = false; this._resizeFrames = [];
        this._panelTab = 'dashboard';
        this._pillLastLayout=null;this._pillGreeting=null;this._focusPillState={};
        this._mouse = new Gio.Settings({schema_id: 'org.gnome.desktop.peripherals.mouse'});
        this._layer = new St.Widget({layout_manager: new Clutter.FixedLayout()});
        Main.layoutManager._backgroundGroup.add_child(this._layer);
        this._layer.set_size(global.screen_width, global.screen_height);
        this._installPreviews();
        this._indicator = new PanelMenu.Button(0, 'Forma widgets');
        this._indicator.add_child(new St.Icon({icon_name: 'view-grid-symbolic', style_class: 'system-status-icon'}));
        this._show = new PopupMenu.PopupSwitchMenuItem('Show widgets', this._settings.get_boolean('visible'));
        this._show.connect('toggled', (_item, value) => this._settings.set_boolean('visible', value));
        this._indicator.menu.addMenuItem(this._show);
        this._edit = new PopupMenu.PopupSwitchMenuItem('Arrange widgets', !this._settings.get_boolean('locked'));
        this._edit.connect('toggled', (_item, value) => this._settings.set_boolean('locked', !value));
        this._indicator.menu.addMenuItem(this._edit);
        this._resizeToggle = new PopupMenu.PopupSwitchMenuItem('Resize widgets', this._settings.get_boolean('resize-mode'));
        this._resizeToggle.connect('toggled', (_item, value) => this._settings.set_boolean('resize-mode', value));
        this._indicator.menu.addMenuItem(this._resizeToggle);
        this._panelToggle = new PopupMenu.PopupSwitchMenuItem('Merge widgets into panel', this._settings.get_boolean('panel-mode'));
        this._panelToggle.connect('toggled', (_item, value) => this._settings.set_boolean('panel-mode', value));
        this._indicator.menu.addMenuItem(this._panelToggle);
        this._indicator.menu.addAction('Show / hide widget panel', () => {
            if (!this._settings.get_boolean('panel-mode')) {
                this._panelOpen = true; this._settings.set_boolean('panel-mode', true);
            } else this._panel?.setOpen(!this._panelOpen);
        });
        this._indicator.menu.addAction('Refresh weather', () => this._weather.refresh());
        this._indicator.menu.addAction('Customize Forma…', () => this.openPreferences());
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        this._settings.connectObject('changed', (_s, key) => {
            if (this._dragging && ['locked', 'resize-mode', 'panel-mode', 'visible'].includes(key)) this._finishMove(false);
            if (key === 'resize-mode' && this._settings.get_boolean(key)) this._settings.set_boolean('locked', true);
            if (key === 'resize-mode' && this._settings.get_boolean(key)) this._panelTab = 'dashboard';
            if (key === 'locked' && !this._settings.get_boolean(key)) this._settings.set_boolean('resize-mode', false);
            if (key === 'panel-mode') {
                this._panelOpen = this._settings.get_boolean(key);
                if (this._panelOpen) this._panelTab = 'dashboard';
                else this._lyrics?.update(null);
            }
            if (key === 'widgets' && this._lastClick && Date.now() - this._lastClick.at < 500)
                this._replayId = this._lastClick.id;
            if (['weather-city', 'weather-units', 'weather-location'].includes(key)) this._weather.refresh();
            if (key === 'update-notifications') this._updateNotifier?.sync();
            if (['widgets', 'locked', 'snap', 'resize-mode', 'panel-mode', 'pill-depth', 'adaptive-colors', 'adaptive-blur', 'adaptive-opacity', 'playful'].includes(key) && !this._dragging) this._queueBuild();
            this._syncVisibility();
            this._show.setToggleState(this._settings.get_boolean('visible'));
            this._edit.setToggleState(!this._settings.get_boolean('locked'));
            this._resizeToggle.setToggleState(this._settings.get_boolean('resize-mode'));
            this._panelToggle.setToggleState(this._settings.get_boolean('panel-mode'));
        }, this);
        Main.layoutManager.connectObject('monitors-changed', () => {
            if (this._move) this._finishMove(false);
            this._queueBuild();
        }, this);
        global.workspace_manager.connectObject('active-workspace-changed', () => this._syncVisibility(), this);
        global.window_manager.connectObject('switch-workspace', () => this._syncVisibility(), this);
        Main.overview.connectObject('showing', () => this._syncVisibility(), 'hidden', () => this._syncVisibility(), this);
        Main.sessionMode.connectObject('updated', () => this._syncVisibility(), this);
        global.stage.connectObject('captured-event', (_stage, event) => this._moveEvent(event), this);
        this._wallpaper = new WallpaperTheme(() => this._queueBuild(), {width: global.screen_width, height: global.screen_height});
        this._weather = new WeatherService(this._settings, () => this._queueBuild());
        this._performance = new PerformanceService(() => this._panel?.performance?.update());
        this._lyrics = new LyricsService(() => this._panel?.refreshPill());
        this._media = new MediaService(() => this._mediaChanged());
        this._updateNotifier = new UpdateNotifier(this._settings, this.metadata.version, version =>
            Main.notify('Forma update available', `Version ${version} is available. Open Forma Studio to update.`));
        this._build();
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            // A session can outlive the tile that started it (for example when music starts).
            const deadline = Number(this._settings.get_int64('focus-end'));
            if (deadline && deadline <= Date.now() / 1000) {
                this._settings.set_int('focus-left', 0);
                this._settings.set_int64('focus-end', 0);
                if (Date.now() / 1000 - deadline < 60)
                    Main.notify('Focus complete', 'Time for a break.');
            }
            const primary = Main.layoutManager.primaryMonitor;
            if (!primary) return GLib.SOURCE_CONTINUE;
            if (primary !== this._builtMonitor || this._layer.width !== global.screen_width ||
                this._layer.height !== global.screen_height) this._queueBuild();
            const visible = this._settings.get_boolean('visible') && !Main.sessionMode.isLocked;
            if (this._layer.visible !== visible || (visible && Main.layoutManager._backgroundGroup.get_last_child() !== this._layer))
                this._syncVisibility();
            // A dock can return controls to the former pill after panel mode is disabled.
            if (!this._panel) this._nativePanel?.placePillControls(false);
            for (const update of this._updates) update();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _mediaChanged() {
        const {art, ...details} = this._media?.state ?? {};
        const signature = JSON.stringify(details);
        const sameArt = art === this._lastMediaArt || Boolean(art && this._lastMediaArt && art.equal(this._lastMediaArt));
        if (signature === this._lastMediaSignature && sameArt) {
            this._panel?.refreshPill();
            return;
        }
        this._lastMediaSignature = signature;
        this._lastMediaArt = art;
        this._queueBuild();
    }

    _installPreviews() {
        // Shell builds separate wallpaper actors for overview and swipe gestures.
        // Keep the real input targets on the desktop, below application windows.
        this._previews = new Set();
        this._injections = new InjectionManager();
        const owner = this;
        this._injections.overrideMethod(OverviewBackground.prototype, '_init', original =>
            function (...args) {
                original.apply(this, args);
                owner._addPreview(this._bin, Main.layoutManager.monitors[this._monitorIndex], true);
            });
        this._injections.overrideMethod(SwitchBackground.prototype, '_createBackground', original =>
            function () {
                original.call(this);
                owner._addPreview(this, this._monitor);
            });
    }

    _addPreview(parent, monitor, overview = false) {
        if (!monitor) return;
        const viewport = new Clutter.Actor({
            layout_manager: new Clutter.FixedLayout(), clip_to_allocation: true,
            // Never impose the desktop's minimum size on a scaled workspace.
            ...(overview ? {x_expand: true, y_expand: true, min_width: 0, min_height: 0,
                natural_width: 0, natural_height: 0} : {width: monitor.width, height: monitor.height}),
        });
        const clone = new Clutter.Clone({source: this._layer, x: -monitor.x, y: -monitor.y});
        viewport.add_child(clone);
        this._layer.bind_property('visible', viewport, 'visible', GObject.BindingFlags.SYNC_CREATE);
        viewport.connect('notify::allocation', () => {
            const scale = Math.min(viewport.width / monitor.width, viewport.height / monitor.height);
            if (scale <= 0) return;
            clone.set_scale(scale, scale);
            clone.set_position((viewport.width - monitor.width * scale) / 2 - monitor.x * scale,
                -monitor.y * scale);
        });
        this._previews.add(viewport);
        viewport.connect('destroy', () => this._previews.delete(viewport));
        parent.add_child(viewport);
    }

    _syncVisibility() {
        const visible = this._settings.get_boolean('visible') && !Main.sessionMode.isLocked;
        if (!visible && this._move) this._finishMove(false);
        const backgrounds = Main.layoutManager._backgroundGroup;
        if (this._layer.get_parent() !== backgrounds) {
            this._layer.get_parent()?.remove_child(this._layer);
            backgrounds.add_child(this._layer);
        }
        if (visible && backgrounds.get_last_child() !== this._layer)
            backgrounds.set_child_above_sibling(this._layer, null);
        this._layer.visible = visible;
        this._panel?.syncVisibility(visible);
    }

    _panelWorkArea() {
        const monitor = Main.layoutManager.primaryMonitor;
        const work = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.primaryIndex);
        const bar = Main.layoutManager.panelBox;
        const nativeControlsAvailable = Main.panel.get_parent() === bar &&
            !(bar.opacity === 0 && Main.panel.opacity === 0);
        return panelWorkArea(work, monitor, nativeControlsAvailable ? Main.panel.height : 0);
    }

    _queueBuild() {
        if (this._calendarFlip) {this._pendingBuild = true; return;}
        if (this._stopping || this._rebuildSource) return;
        this._rebuildSource = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._rebuildSource = null;
            if (!this._dragging) this._build();
            return GLib.SOURCE_REMOVE;
        });
    }

    _build() {
        if (this._calendarFlip) {this._pendingBuild = true; return;}
        if (this._dragging || this._stopping || !Main.layoutManager.primaryMonitor) return;
        this._updates = [];
        this._disconnectWidgetSignals();
        for (const frame of this._resizeFrames) frame.destroy();
        this._resizeFrames = [];
        this._clearGuides();
        for (const menu of this._menus) menu.destroy();
        this._menus = [];
        for (const card of this._cards) card.destroy();
        this._cards = [];
        this._panel?.destroy(); this._panel = null;
        if (!this._settings.get_boolean('panel-mode')) this._nativePanel?.restore();
        if (!Main.layoutManager.primaryMonitor) return;
        this._layer.set_size(global.screen_width, global.screen_height);
        const arrange = !this._settings.get_boolean('locked');
        const resizing = this._settings.get_boolean('resize-mode');
        const edit = arrange || resizing;
        this._layer.reactive = edit;
        const config = readConfig(this._settings);
        const panelMonitor = Main.layoutManager.primaryMonitor;
        const panelRect = panelGeometry(this._panelWorkArea());
        const panelStyle = this._wallpaper.panelStyle({...panelRect, x: panelRect.x - panelMonitor.x, y: panelRect.y - panelMonitor.y}, panelMonitor);
        const members = IDS.filter(id => config[id].enabled && config[id].inPanel)
            .sort((a, b) => config[a].panelOrder - config[b].panelOrder);
        const dashboardScale = panelRect.contentWidth / 868;
        this._panelLayout = {dashboard: dashboardLayout(members, 868, panelRect.contentHeight / dashboardScale)};
        const visible = members;
        const items = visible.map(id => {
            const c = config[id], monitor = Main.layoutManager.monitors[c.monitor] ?? panelMonitor;
            return {id, width: c.width, height: c.height + (id === 'weather' && c.expanded ? 142 : 0),
                scale: c.scale / 100 * Math.max(0.6, this._desktopScale(monitor, config))};
        });
        this._panelLayout.rows = resizing ? panelRows(items, panelRect.contentWidth) : filledPanelRows(items, panelRect.contentWidth, panelRect.contentHeight);
        this._panelLayout.extraRows = filledPanelRows(items.filter(item => !this._panelLayout.dashboard[item.id]), panelRect.contentWidth);
        const extraSizes = Object.fromEntries(this._panelLayout.extraRows.flatMap(row => row.items.map(item => [item.id, item])));
        if (arrange) this._drawGrid();
        const calendarInPanel = this._settings.get_boolean('panel-mode') && config.calendar.inPanel;
        this._media.setVisible(config.calendar.enabled && !calendarInPanel && this._calendarBack);
        for (const id of IDS) {
            let c = {...config[id]};
            if (!c.enabled) continue;
            if (id === 'weather' && c.expanded) c.height += 142;
            const monitor = Main.layoutManager.monitors[c.monitor] ?? Main.layoutManager.primaryMonitor;
            const weather = config.weather;
            const weatherMonitor = Main.layoutManager.monitors[weather.monitor] ?? Main.layoutManager.primaryMonitor;
            if (id !== 'weather' && c.flow && weather.enabled && weather.expanded && monitor === weatherMonitor &&
                c.x < weather.x + weather.width && c.x + c.width > weather.x && c.y >= weather.y + weather.height - 10)
                c.y += 142;
            // Fit the whole default composition on smaller laptop displays.
            const desktopScale = this._desktopScale(monitor, config);
            const scale = c.scale / 100 * Math.max(0.6, desktopScale);
            const pos = snapPosition(c.x * desktopScale, c.y * desktopScale,
                c.width * scale, c.height * scale, monitor, [], false);
            c = this._wallpaper.style(c, {x: pos.x, y: pos.y, width: c.width * scale, height: c.height * scale}, monitor,
                {colors: this._settings.get_boolean('adaptive-colors'), blur: this._settings.get_boolean('adaptive-blur'),
                    opacity: this._settings.get_boolean('adaptive-opacity')}, IDS.indexOf(id));
            const inPanel = this._settings.get_boolean('panel-mode') && c.inPanel;
            if (inPanel) {
                // Tiles reveal the shared, blurred panel backdrop; type stays opaque.
                Object.assign(c, {shape: 'rounded', radius: 20, blur: 0, shadow: false, border: true, padding: 16, opacity: panelStyle.tileOpacity});
                Object.assign(c, {background: panelStyle.background, foreground: panelStyle.foreground, accent: panelStyle.accent});
                const bounds = this._panelLayout.dashboard[id];
                if (this._panelTab === 'dashboard' && bounds && !resizing) {
                    Object.assign(c, {width: bounds.width, height: bounds.height, dashboard: true});
                }
                if (this._panelTab === 'dashboard' && !bounds && !resizing && extraSizes[id])
                    Object.assign(c, {width: extraSizes[id].width, height: extraSizes[id].height});
            }
            const actor = new St.Widget({reactive: true, can_focus: true, width: c.width, height: c.height,
                clip_to_allocation: true, offscreen_redirect: Clutter.OffscreenRedirect.ALWAYS,
                layout_manager: new Clutter.BinLayout(), accessible_name: `${NAMES[id]} widget`});
            actor._formaId = id;
            actor._formaScale = scale;
            actor._formaStyle = c;
            const face = new St.Widget({x_expand: true, y_expand: true, layout_manager: new Clutter.BinLayout()});
            actor.add_child(face); actor._formaFace = face;
            const corners = c.shape === 'pill' ? `${Math.min(c.width, c.height) / 2}px` :
                c.shape === 'leaf' ? `${Math.min(c.width, c.height) * 0.34}px 18px` : `${c.radius}px`;
            if (c.blur > 0) {
                const glass = new St.Widget({x_expand: true, y_expand: true, clip_to_allocation: true,
                    layout_manager: new Clutter.FixedLayout()});
                // Render the wallpaper into the surface before applying blur and the silhouette mask.
                // BACKGROUND-mode blur can darken the rectangular allocation outside rounded corners.
                const wallpaper = new St.Widget({width: monitor.width, height: monitor.height});
                glass.add_child(wallpaper);
                const background = new Background.BackgroundManager({container: wallpaper,
                    monitorIndex: Main.layoutManager.monitors.indexOf(monitor), controlPosition: false});
                wallpaper.set_scale(1 / scale, 1 / scale);
                wallpaper.set_position(-pos.x / scale, -pos.y / scale);
                glass.connect('destroy', () => background.destroy());
                glass.add_effect(new Shell.BlurEffect({radius: c.blur, brightness: c.blurBrightness, mode: Shell.BlurMode.ACTOR}));
                roundGlass(glass, c.shape === 'pill' ? Math.min(c.width, c.height) / 2 : c.radius, c.shape);
                face.add_child(glass);
            }
            const surface = c.shape === 'flower' ? flowerSurface(c) : new St.Widget({x_expand: true, y_expand: true,
                style: `border-radius: ${corners}; background-color: ${rgba(c.background, c.opacity)};
                    border: ${c.border ? '1px solid ' + rgba(c.foreground, inPanel ? 7 : 20) : '0px solid transparent'};
                    ${c.shadow ? 'box-shadow: 0px 6px 20px 0px rgba(0,0,0,0.12);' : ''}`});
            face.add_child(surface);
            const spacing = id === 'clock' ? 0 : id === 'weather' ? 5 : 8;
            const content = column(spacing);
            content.clip_to_allocation = true;
            content.style = `spacing: ${spacing}px; padding: ${['analog', 'avatar'].includes(id) ? 0 : c.padding}px;
                color: ${c.foreground}; font-family: "${c.font}"; font-size: ${c.fontSize}px;`;
            face.add_child(content);
            actor._formaContent = content;
            this._layer.add_child(actor);
            this._cards.push(actor);
            actor._formaUpdates = [];
            actor._formaContext = {inPanel, settings: this._settings, weather: this._weather, month: this._month,
                owner: this, actor, updates: actor._formaUpdates, rebuild: () => this._queueBuild()};
            if (!c.dashboard || !renderDashboard(id, content, c, actor._formaContext)) render(id, content, c, actor._formaContext);
            this._updates.push(() => {for (const update of actor._formaUpdates) update();});
            this._applyType(content, c.fontSize / 14);
            // Clip the final composite as well as the glass: blur paint volumes and
            // themed shadows can extend beyond a child effect's rounded mask.
            roundGlass(actor, c.shape === 'pill' ? Math.min(c.width, c.height) / 2 : c.radius, c.shape);
            actor.set_scale(scale, scale);
            actor.set_position(monitor.x + pos.x, monitor.y + pos.y);
            if (this._replayId === id) {
                this._replayId = null;
                if (c.playful && this._settings.get_boolean('playful')) this._play(actor);
            }
            this._context(actor, id, c);
            if (arrange && !(this._settings.get_boolean('panel-mode') && c.inPanel)) {
                this._makeMovable(actor, id, c);
                if (this._focusId === id) actor.grab_key_focus();
            }
            this._connectWidget(actor, 'captured-event', (_actor, event) => {
                if (!edit && event.type() === Clutter.EventType.BUTTON_RELEASE && event.get_button() === 1) {
                    this._lastClick = {id, at: Date.now()};
                    if (c.playful && this._settings.get_boolean('playful')) {
                        actor._formaReact?.(); this._play(actor);
                    }
                }
                return Clutter.EVENT_PROPAGATE;
            });
            this._connectWidget(actor, 'button-release-event', (_actor, event) => {
                if (event.get_button() !== 1 || edit) return Clutter.EVENT_PROPAGATE;
                if (id === 'analog') updateConfig(this._settings, id, {shape: c.shape === 'flower' ? 'rounded' : 'flower'});
                else if (id === 'clock') updateConfig(this._settings, id, {expanded: !c.expanded});
                else if (id === 'calendar' && !inPanel) {
                    const [x, y] = event.get_coords(), t = event.get_time() || GLib.get_monotonic_time() / 1000;
                    const previous = this._calendarClick;
                    this._calendarClick = {x, y, t};
                    if (previous && t - previous.t <= this._mouse.get_int('double-click') && Math.hypot(x - previous.x, y - previous.y) <= 12) {
                        this._calendarClick = null; this._flipCalendar(actor); return Clutter.EVENT_STOP;
                    }
                }
                return Clutter.EVENT_PROPAGATE;
            });
            if (id === 'calendar' && !inPanel) this._connectWidget(actor, 'key-press-event', (_actor, event) => {
                if (!edit && global.stage.get_key_focus() === actor && [Clutter.KEY_Return, Clutter.KEY_space].includes(event.get_key_symbol())) {
                    this._flipCalendar(actor); return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            });
        }
        if (this._settings.get_boolean('panel-mode')) {
            const cards = this._cards.filter(card => config[card._formaId].inPanel)
                .sort((a, b) => config[a._formaId].panelOrder - config[b._formaId].panelOrder);
            this._panel = new WidgetPanel(this, cards, panelStyle);
        }
        if (resizing) for (const actor of this._cards) this._makeResizable(actor);
        this._builtMonitor = panelMonitor;
        this._syncVisibility();
    }

    _flipCalendar(actor = this._cards.find(card => card._formaId === 'calendar')) {
        if (!actor || actor._formaPanel || this._calendarFlip || this._dragging || this._stopping) return;
        const face = actor._formaFace;
        const swap = () => {
            this._calendarBack = !this._calendarBack;
            this._media.setVisible(this._calendarBack);
            actor._formaUpdates.length = 0;
            for (const child of actor._formaContent.get_children()) child.destroy();
            render('calendar', actor._formaContent, actor._formaStyle, actor._formaContext);
            this._applyType(actor._formaContent, actor._formaStyle.fontSize / 14);
        };
        const done = () => {
            if (this._stopping) return;
            face.rotation_angle_y = 0;
            this._calendarFlip = false;
            if (this._pendingBuild) {this._pendingBuild = false; this._queueBuild();}
        };
        actor._formaContent.remove_all_transitions();
        actor._formaContent.set_scale(1, 1); actor._formaContent.translation_y = 0; actor._formaContent.rotation_angle_z = 0;
        if (!this._wallpaper.interface.get_boolean('enable-animations')) {swap(); return;}
        this._calendarFlip = true;
        face.set_pivot_point(0.5, 0.5);
        face.ease({rotation_angle_y: 90, duration: 150, mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => {
                if (this._stopping) return;
                swap(); face.rotation_angle_y = 270;
                face.ease({rotation_angle_y: 360, duration: 220, mode: Clutter.AnimationMode.EASE_OUT_CUBIC, onComplete: done});
            }});
    }

    _desktopScale(monitor, config) {
        const extra = config.weather.enabled && config.weather.expanded ? 142 : 0;
        // Moving the robot must not rescale every widget and invalidate a drop.
        const width = config.avatar.enabled ? 1182 : 960;
        return Math.min(1, (monitor.width - 48) / width, (monitor.height - 64) / (680 + extra));
    }

    _connectWidget(actor, signal, callback) {
        if (!this._widgetSignals.has(actor)) {
            this._widgetSignals.set(actor, []);
            // Forget actors that are destroyed independently of a full rebuild.
            const destroyId = actor.connect('destroy', () => this._widgetSignals?.delete(actor));
            this._widgetSignals.get(actor).push(destroyId);
        }
        const id = actor.connect(signal, callback);
        this._widgetSignals.get(actor).push(id);
        return id;
    }

    _disconnectWidgetSignals() {
        for (const [actor, ids] of this._widgetSignals ?? [])
            for (const id of ids) actor.disconnect(id);
        this._widgetSignals?.clear();
    }

    _clearGuides() {
        for (const guide of this._guides ?? []) guide.destroy();
        this._guides = [];
    }

    _drawGrid() {
        for (const monitor of Main.layoutManager.monitors) {
            if (this._settings.get_boolean('snap')) {
                const grid = new St.DrawingArea({x: monitor.x, y: monitor.y, width: monitor.width, height: monitor.height});
                this._connectWidget(grid, 'repaint', area => {
                    const cr = area.get_context();
                    cr.setSourceRGBA(1, 1, 1, 0.18); cr.setLineWidth(1);
                    for (let x = GRID.x; x <= monitor.width - GRID.margin; x += GRID.size) {
                        cr.moveTo(x + 0.5, GRID.y); cr.lineTo(x + 0.5, monitor.height - GRID.margin);
                    }
                    for (let y = GRID.y; y <= monitor.height - GRID.margin; y += GRID.size) {
                        cr.moveTo(GRID.x, y + 0.5); cr.lineTo(monitor.width - GRID.margin, y + 0.5);
                    }
                    cr.stroke(); cr.$dispose();
                });
                this._layer.add_child(grid);
                this._guides.push({destroy: () => grid.destroy()});
            }
            const hint = new St.Label({text: this._settings.get_boolean('snap') ?
                'Arrange · 24 px grid · Drag or use arrows · Shift: 4 blocks · Esc: done' :
                'Arrange · Drag to a free space · Arrows: move · Esc: done',
                style_class: 'forma-arrange-hint', x: monitor.x + GRID.x, y: monitor.y + monitor.height - 36});
            this._layer.add_child(hint);
            this._guides.push({destroy: () => hint.destroy()});
        }
    }

    _placement(actor, x, y, scalePercent = actor._formaStyle.scale) {
        const monitors = Main.layoutManager.monitors;
        const width = actor.width * actor._formaScale, height = actor.height * actor._formaScale;
        let index = monitors.findIndex(m => x + width / 2 >= m.x && x + width / 2 < m.x + m.width &&
            y + height / 2 >= m.y && y + height / 2 < m.y + m.height);
        if (index < 0) index = Main.layoutManager.primaryIndex;
        const monitor = monitors[index];
        const desktopScale = this._desktopScale(monitor, readConfig(this._settings));
        const scale = scalePercent / 100 * Math.max(0.6, desktopScale);
        const others = this._cards.filter(card => card !== actor && !card._formaPanel).map(card => ({
            x: card.x - monitor.x, y: card.y - monitor.y,
            width: card.width * card._formaScale, height: card.height * card._formaScale}));
        const pos = arrangePosition(x - monitor.x, y - monitor.y, actor.width * scale, actor.height * scale,
            monitor, others, this._settings.get_boolean('snap'));
        return pos ? {...pos, monitor, index, desktopScale, scale} : null;
    }

    _savePlacement(id, pos, patch = {}) {
        updateConfig(this._settings, id, {...patch, x: pos.x / pos.desktopScale, y: pos.y / pos.desktopScale,
            monitor: pos.index, flow: false});
    }

    _play(actor) {
        if (!this._wallpaper.interface.get_boolean('enable-animations')) return;
        const content = actor._formaContent;
        content.set_pivot_point(0.5, 0.5);
        content.remove_all_transitions();
        const tilt = (this._playCount = (this._playCount ?? 0) + 1) % 2 ? 2 : -2;
        content.ease({scale_x: 0.96, scale_y: 1.035, translation_y: -3, rotation_angle_z: tilt,
            duration: 100, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => content.ease({scale_x: 1, scale_y: 1, translation_y: 0, rotation_angle_z: 0,
                duration: 420, mode: Clutter.AnimationMode.EASE_OUT_ELASTIC})});
    }

    _applyType(parent, scale) {
        const sizes = {'forma-kicker': 13, 'forma-small': 12, 'forma-body': 15, 'forma-title': 25,
            'forma-stacked': 86, 'forma-clock-date': 14, 'forma-countdown': 46, 'forma-temperature': 64,
            'forma-note': 23, 'forma-day': 13, 'forma-attribution': 9, 'forma-media-title': 22,
            'forma-media-status': 9, 'forma-media-album': 11};
        for (const child of parent.get_children()) {
            for (const [cls, size] of Object.entries(sizes)) if (child.has_style_class_name?.(cls))
                child.set_style(`${(child.get_style() ?? '').replace(/;\s*$/, '')}; font-size: ${size * scale}px;`);
            this._applyType(child, scale);
        }
    }

    _context(actor, id, c) {
        const menu = new PopupMenu.PopupMenu(actor, 0.5, St.Side.TOP);
        const manager = new PopupMenu.PopupMenuManager(actor);
        manager.addMenu(menu);
        Main.uiGroup.add_child(menu.actor); menu.actor.hide(); this._menus.push(menu);
        menu.addAction(`Customize ${NAMES[id]}…`, () => this.openPreferences());
        if (id === 'calendar' && !actor._formaContext.inPanel) menu.addAction(this._calendarBack ? 'Flip to calendar' : 'Flip to now playing', () => this._flipCalendar(actor));
        const shapes = new PopupMenu.PopupSubMenuMenuItem('Change shape');
        for (const shape of SHAPES) shapes.menu.addAction(shape[0].toUpperCase() + shape.slice(1), () => updateConfig(this._settings, id, {shape}));
        menu.addMenuItem(shapes);
        const colors = new PopupMenu.PopupSubMenuMenuItem('Color palette');
        for (const [name, palette] of Object.entries(PALETTES)) colors.menu.addAction(name, () => updateConfig(this._settings, id, palette));
        menu.addMenuItem(colors);
        const adaptive = new PopupMenu.PopupSwitchMenuItem('Follow wallpaper on desktop', c.adaptive);
        adaptive.connect('toggled', (_item, value) => updateConfig(this._settings, id, {adaptive: value}));
        menu.addMenuItem(adaptive);
        menu.addAction('Arrange widgets', () => this._settings.set_boolean('locked', false));
        menu.addAction('Resize widgets', () => this._settings.set_boolean('resize-mode', true));
        menu.addAction('Reset to defaults', () => this._resetWidget(id));
        menu.addAction(c.inPanel && this._settings.get_boolean('panel-mode') ? 'Return to desktop' : 'Add to widget panel', () => {
            updateConfig(this._settings, id, {inPanel: !(c.inPanel && this._settings.get_boolean('panel-mode'))});
            this._settings.set_boolean('panel-mode', true); this._panelOpen = true;
        });
        if (this._settings.get_boolean('panel-mode') && c.inPanel) {
            for (const [label, delta] of [['Move earlier in panel', -1], ['Move later in panel', 1]])
                menu.addAction(label, () => this._reorderPanel(id, delta));
        }
        menu.addAction('Hide widget', () => updateConfig(this._settings, id, {enabled: false}));
        this._connectWidget(actor, 'button-press-event', (_a, event) => {
            if (event.get_button() === 3) {menu.toggle(); return Clutter.EVENT_STOP;}
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _makeMovable(actor, id, c) {
        const handle = new St.Label({text: '⠿', style_class: 'forma-drag-handle',
            width: 44, height: 28,
            style: `color: ${c.accent};`});
        const overlay = new St.Widget({x_expand: true, y_expand: true,
            layout_manager: new Clutter.FixedLayout()});
        handle.set_position((c.width - 44) / 2, 5);
        overlay.add_child(handle); actor.add_child(overlay);
        this._connectWidget(actor, 'captured-event', (_a, event) => {
            if (event.type() !== Clutter.EventType.BUTTON_PRESS || event.get_button() !== 1 || this._move)
                return Clutter.EVENT_PROPAGATE;
            const [pointerX, pointerY] = event.get_coords();
            this._focusId = id;
            this._move = {actor, id, x: actor.x, y: actor.y, scale: actor._formaScale, pointerX, pointerY};
            this._dragging = true;
            actor.get_parent().remove_child(actor);
            Main.uiGroup.add_child(actor);
            actor.opacity = 225;
            this._moveGrab = Main.pushModal(actor, {actionMode: Shell.ActionMode.ALL});
            actor.grab_key_focus();
            return Clutter.EVENT_STOP;
        });
        this._connectWidget(actor, 'event', (_a, event) => this._move?.actor === actor ? this._moveEvent(event) : Clutter.EVENT_PROPAGATE);
        this._connectWidget(actor, 'scroll-event', (_a, event) => {
            if (this._move) return Clutter.EVENT_STOP;
            const direction = event.get_scroll_direction();
            if (![Clutter.ScrollDirection.UP, Clutter.ScrollDirection.DOWN].includes(direction)) return Clutter.EVENT_PROPAGATE;
            const delta = direction === Clutter.ScrollDirection.UP ? 5 : -5;
            const scale = Math.min(160, Math.max(60, c.scale + delta));
            const pos = this._placement(actor, actor.x, actor.y, scale);
            if (pos) this._savePlacement(id, pos, {scale});
            return Clutter.EVENT_STOP;
        });
        this._connectWidget(actor, 'key-press-event', (_a, event) => {
            if (this._move) return Clutter.EVENT_STOP;
            const step = (this._settings.get_boolean('snap') ? GRID.size : 2) *
                (event.get_state() & Clutter.ModifierType.SHIFT_MASK ? 4 : 1);
            const key = event.get_key_symbol();
            const moves = {[Clutter.KEY_Left]: [-step, 0], [Clutter.KEY_Right]: [step, 0], [Clutter.KEY_Up]: [0, -step], [Clutter.KEY_Down]: [0, step]};
            if (moves[key]) {
                const pos = this._placement(actor, actor.x + moves[key][0], actor.y + moves[key][1]);
                if (pos) this._savePlacement(id, pos);
                return Clutter.EVENT_STOP;
            }
            if (key === Clutter.KEY_Escape) {this._settings.set_boolean('locked', true); return Clutter.EVENT_STOP;}
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _reorderPanel(id, delta) {
        const config = readConfig(this._settings);
        const ids = IDS.filter(key => config[key].enabled && config[key].inPanel).sort((a, b) => config[a].panelOrder - config[b].panelOrder);
        const index = ids.indexOf(id), target = index + delta;
        if (target < 0 || target >= ids.length) return;
        [ids[index], ids[target]] = [ids[target], ids[index]];
        ids.forEach((key, i) => {config[key].panelOrder = i;});
        this._settings.set_string('widgets', JSON.stringify(config));
    }

    _resetWidget(id) {
        if (id === 'calendar') {this._month = 0; this._calendarBack = false;}
        resetWidget(this._settings, id);
    }

    _makeResizable(actor) {
        const frame = new St.Widget({layout_manager: new Clutter.FixedLayout(), can_focus: true,
            style_class: 'forma-resize-frame', accessible_name: `Resize ${NAMES[actor._formaId]}`,
            style: `border-color: ${actor._formaStyle.accent};`});
        actor.get_parent().add_child(frame); this._resizeFrames.push(frame);
        const label = new St.Label({style_class: 'forma-resize-size'}); frame.add_child(label);
        const handles = [];
        for (const edges of ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se']) {
            const handle = new St.Button({reactive: true, can_focus: true,
                accessible_name: `Resize ${NAMES[actor._formaId]} ${edges}`,
                style_class: edges.length === 2 ? 'forma-resize-corner' : 'forma-resize-edge',
                style: `background-color: ${rgba(actor._formaStyle.accent, edges.length === 2 ? 100 : 45)};`});
            handle._formaEdges = edges; frame.add_child(handle); handles.push(handle);
            handle.connect('button-press-event', (_a, event) => {
                if (event.get_button() !== 1 || this._move) return Clutter.EVENT_PROPAGATE;
                this._startResize(actor, frame, edges, event); return Clutter.EVENT_STOP;
            });
        }
        frame._formaLayout = () => {
            const w = actor.width * actor._formaScale, h = actor.height * actor._formaScale;
            frame.set_position(actor.x, actor.y); frame.set_size(w, h);
            label.text = `${Math.round(actor.width)} × ${Math.round(actor.height - (actor._formaId === 'weather' && actor._formaStyle.expanded ? 142 : 0))}`;
            label.set_position(Math.max(16, w / 2 - 48), Math.max(16, h - 29));
            for (const handle of handles) {
                const edges = handle._formaEdges, corner = edges.length === 2;
                const hw = corner ? 16 : edges === 'n' || edges === 's' ? Math.max(16, w - 32) : 8;
                const hh = corner ? 16 : edges === 'w' || edges === 'e' ? Math.max(16, h - 32) : 8;
                const x = edges.includes('w') ? 0 : edges.includes('e') ? w - hw : 16;
                const y = edges.includes('n') ? 0 : edges.includes('s') ? h - hh : 16;
                handle.set_position(x, y); handle.set_size(hw, hh);
            }
        };
        frame._formaLayout(); frame._formaId = actor._formaId;
        frame.connect('event', (_a, event) => this._move?.frame === frame ? this._moveEvent(event) : Clutter.EVENT_PROPAGATE);
        frame.connect('key-press-event', (_a, event) => {
            if (event.get_key_symbol() !== Clutter.KEY_Escape) return Clutter.EVENT_PROPAGATE;
            this._settings.set_boolean('resize-mode', false); return Clutter.EVENT_STOP;
        });
    }

    _startResize(actor, frame, edges, event) {
        const [pointerX, pointerY] = event.get_coords();
        const [x, y] = actor.get_transformed_position();
        const scale = actor._formaScale;
        const monitor = Main.layoutManager.monitors.find(m => x + actor.width * scale / 2 >= m.x &&
            x + actor.width * scale / 2 < m.x + m.width && y + actor.height * scale / 2 >= m.y &&
            y + actor.height * scale / 2 < m.y + m.height) ?? Main.layoutManager.primaryMonitor;
        this._move = {resize: true, actor, frame, id: actor._formaId, edges, pointerX, pointerY,
            parent: actor.get_parent(), localX: actor.x, localY: actor.y, width: actor.width, height: actor.height,
            rect: {x, y, width: actor.width * scale, height: actor.height * scale}, scale, monitor};
        this._dragging = true;
        for (const child of [actor, frame]) {child.get_parent().remove_child(child); Main.uiGroup.add_child(child);}
        actor.set_position(x, y); frame._formaLayout(); frame.reactive = true;
        this._moveGrab = Main.pushModal(frame, {actionMode: Shell.ActionMode.ALL}); frame.grab_key_focus();
    }

    _updateResize(x, y) {
        const move = this._move, {actor, scale, monitor} = move;
        const extra = move.id === 'weather' && actor._formaStyle.expanded ? 142 : 0;
        const rect = resizeBounds(move.rect, x - move.pointerX, y - move.pointerY, move.edges, {
            minWidth: 180 * scale, maxWidth: actor._formaPanel ? Math.min(640 * scale, this._panel.contentWidth) : 640 * scale,
            minHeight: (120 + extra) * scale, maxHeight: (800 + extra) * scale});
        if (!actor._formaPanel) {
            if (rect.x < monitor.x + GRID.x || rect.y < monitor.y + 40 ||
                rect.x + rect.width > monitor.x + monitor.width - GRID.margin ||
                rect.y + rect.height > monitor.y + monitor.height - GRID.margin) return;
            const others = this._cards.filter(card => card !== actor && !card._formaPanel).map(card => ({
                x: card.x, y: card.y, width: card.width * card._formaScale, height: card.height * card._formaScale}));
            if (others.some(card => overlaps(rect, card))) return;
        }
        move.resized = rect;
        actor.set_size(rect.width / scale, rect.height / scale); actor.set_position(rect.x, rect.y);
        move.frame._formaLayout();
    }

    _finishResize(save) {
        const move = this._move; this._move = null;
        if (this._moveGrab) Main.popModal(this._moveGrab); this._moveGrab = null;
        const {actor, frame} = move, rect = save ? move.resized : null;
        for (const child of [actor, frame]) {child.get_parent().remove_child(child); move.parent.add_child(child);}
        actor.set_position(move.localX, move.localY);
        if (!rect) actor.set_size(move.width, move.height);
        frame._formaLayout();
        if (rect && !this._stopping) {
            const extra = move.id === 'weather' && actor._formaStyle.expanded ? 142 : 0;
            const patch = {width: Math.round(rect.width / move.scale), height: Math.round(rect.height / move.scale - extra)};
            if (!actor._formaPanel) {
                const desktopScale = this._desktopScale(move.monitor, readConfig(this._settings));
                Object.assign(patch, {x: (rect.x - move.monitor.x) / desktopScale,
                    y: (rect.y - move.monitor.y) / desktopScale, flow: false});
            }
            updateConfig(this._settings, move.id, patch);
        }
        this._dragging = false;
        if (!this._stopping) this._queueBuild();
    }

    _moveEvent(event) {
        if (!this._move) return Clutter.EVENT_PROPAGATE;
        const kind = event.type();
        if (kind === Clutter.EventType.MOTION) {
            const [x, y] = event.get_coords();
            const move = this._move;
            if (move.resize) {this._updateResize(x, y); return Clutter.EVENT_STOP;}
            move.placement = this._placement(move.actor, move.x + x - move.pointerX, move.y + y - move.pointerY);
            if (move.placement) {
                const pos = move.placement;
                move.actor.set_scale(pos.scale, pos.scale);
                move.actor.set_position(pos.monitor.x + pos.x, pos.monitor.y + pos.y);
            }
            return Clutter.EVENT_STOP;
        }
        if (kind === Clutter.EventType.BUTTON_RELEASE && event.get_button() === 1) {
            this._finishMove(true); return Clutter.EVENT_STOP;
        }
        if (kind === Clutter.EventType.KEY_PRESS && event.get_key_symbol() === Clutter.KEY_Escape) {
            this._finishMove(false); return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _finishMove(save) {
        const move = this._move;
        if (!move) return;
        if (move.resize) {this._finishResize(save); return;}
        this._move = null;
        if (this._moveGrab) Main.popModal(this._moveGrab);
        this._moveGrab = null;
        const {actor, id} = move;
        const pos = save ? move.placement ?? null : null;
        actor.get_parent()?.remove_child(actor);
        this._layer.add_child(actor);
        actor.set_position(pos ? pos.monitor.x + pos.x : move.x, pos ? pos.monitor.y + pos.y : move.y);
        actor.set_scale(pos ? pos.scale : move.scale, pos ? pos.scale : move.scale);
        actor.opacity = 255;
        if (pos && !this._stopping) this._savePlacement(id, pos);
        this._dragging = false;
        if (!this._stopping) this._queueBuild();
    }

    disable() {
        this._stopping = true;
        this._injections.clear();
        for (const preview of this._previews) preview.destroy();
        this._calendarFlip = false;
        this._finishMove(false);
        this._disconnectWidgetSignals();
        this._clearGuides();
        global.workspace_manager.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        global.stage.disconnectObject(this);
        if (this._timer) GLib.source_remove(this._timer);
        if (this._rebuildSource) GLib.source_remove(this._rebuildSource);
        this._timer = this._rebuildSource = null;
        this._updateNotifier?.destroy();
        this._updateNotifier = null;
        this._weather?.destroy();
        this._media?.destroy();
        this._lyrics?.destroy(); this._performance?.destroy();
        this._wallpaper?.destroy();
        this._settings?.disconnectObject(this);
        Main.layoutManager.disconnectObject(this); Main.overview.disconnectObject(this); Main.sessionMode.disconnectObject(this);
        for (const menu of this._menus ?? []) menu.destroy();
        for (const card of this._cards ?? []) card.destroy();
        for (const frame of this._resizeFrames ?? []) frame.destroy();
        this._resizeFrames = [];
        this._panel?.destroy(); this._panel = null;
        this._nativePanel?.destroy();
        this._nativePanel = null;
        // These menu items are also children of the indicator menu. Destroy
        // them explicitly before the parent and release all owned references.
        this._show?.destroy();
        this._show = null;
        this._edit?.destroy();
        this._edit = null;
        this._resizeToggle?.destroy();
        this._resizeToggle = null;
        this._panelToggle?.destroy();
        this._panelToggle = null;
        this._layer?.destroy();
        this._layer = null;
        this._indicator?.destroy();
        this._indicator = null;
        this._settings = null;
        this._mouse = null;
        this._weather = null;
        this._wallpaper = null;
        this._media = null;
        this._lyrics = null;
        this._performance = null;
        this._injections = null;
        this._previews = null;
        this._widgetSignals = null;
        this._updates = [];
        this._cards = [];
        this._menus = [];
    }
}
