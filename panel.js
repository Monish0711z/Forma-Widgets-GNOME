// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import Shell from 'gi://Shell';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import {panelGeometry, panelPillVisible, pillGreeting, rgba} from './model.js';
import {pillPalette} from './color.js';
import {renderPlan, renderSpaces, renderNotifications} from './panelPages.js';
import {renderAgenda} from './panelViews.js';
import {column} from './views.js';
import {renderMedia} from './mediaView.js';
import {drawing, ink, weatherArt} from './art.js';
import {roundGlass} from './glass.js';
import {condition} from './weather.js';
import {renderPerformance} from './performanceView.js';
import {spotifyTrack} from './lyricsModel.js';
import {readReminders,nextReminder,focusCountdown} from './pillModel.js';
import {PillSearch} from './pillSearch.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import {NativePanel} from './nativePanel.js';

export class WidgetPanel {
    constructor(owner, cards, style) {
        this.owner = owner;
        this.viewTab = owner._panelTab;
        const monitor = Main.layoutManager.primaryMonitor;
        const work = owner._panelWorkArea();
        const geometry = panelGeometry(work);
        if (owner._panelTab === 'dashboard' && !owner._settings.get_boolean('resize-mode')) {
            const extraHeight = owner._panelLayout.extraRows.reduce((total, row) => total + row.height + 12, 0);
            geometry.height = Math.min(work.height - 32, geometry.height + extraHeight);
        }
        const {width} = geometry;
        this.contentWidth = geometry.contentWidth;
        this.palette = style;
        this.geometry = geometry; this._visible = true;
        this.backdrop = new St.Widget({x: geometry.x, y: geometry.y, width, height: geometry.height,
            clip_to_allocation: true, layout_manager: new Clutter.FixedLayout()});
        const wallpaper = new St.Widget({width: monitor.width, height: monitor.height,
            x: monitor.x - geometry.x, y: monitor.y - geometry.y});
        const blurSurface = new St.Widget({width, height: geometry.height, clip_to_allocation: true, layout_manager: new Clutter.FixedLayout()});
        this.backdrop.add_child(blurSurface);
        blurSurface.add_child(wallpaper);
        this.background = new Background.BackgroundManager({container: wallpaper,
            monitorIndex: Main.layoutManager.primaryIndex, controlPosition: false});
        this.blurEffect = new Shell.BlurEffect({radius: style.blur, brightness: style.blurBrightness, mode: Shell.BlurMode.ACTOR});
        blurSurface.add_effect(this.blurEffect); roundGlass(this.backdrop, 28, 'backdrop');
        // Desktop stacking keeps application windows above every panel surface and input target.
        owner._layer.add_child(this.backdrop);
        this.actor = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, reactive: true, track_hover: true, can_focus: true,
            clip_to_allocation: true, offscreen_redirect: Clutter.OffscreenRedirect.ALWAYS,
            width, height: geometry.height, x: geometry.x, y: geometry.y,
            style_class: 'forma-widget-panel', accessible_name: 'Forma widget panel',
            style: `background-color: ${rgba(style.panel, style.opacity)}; color: ${style.foreground}; border-color: ${rgba(style.foreground, 18)};`});
        owner._layer.add_child(this.actor);
        roundGlass(this.actor,28);
        const header = new St.BoxLayout({style_class: 'forma-panel-header'});
        this.tabs = {};
        for (const [id, label, icon] of [['dashboard', 'Dashboard', 'view-grid-symbolic'],
            ['plan', 'Plan', 'x-office-calendar-symbolic'], ['spaces', 'Spaces', 'view-dual-symbolic'],
            ['performance', 'Performance', 'utilities-system-monitor-symbolic']]) {
            const content = new St.BoxLayout({style: 'spacing: 6px;', y_align: Clutter.ActorAlign.CENTER});
            const active = owner._panelTab === id;
            const labels = width >= 810 || (active && width >= 580);
            if (id === 'performance' && (active || !labels)) {
                const gauge = drawing(18, 18, (cr, w, h) => {
                    ink(cr, active ? style.background : style.foreground); cr.setLineWidth(1.7);
                    cr.arc(w / 2, h * 0.7, w * 0.36, Math.PI, 0); cr.stroke();
                    cr.moveTo(w * 0.15, h * 0.78); cr.lineTo(w * 0.85, h * 0.78); cr.stroke();
                    cr.moveTo(w / 2, h * 0.67); cr.lineTo(w * 0.7, h * 0.3); cr.stroke();
                });
                gauge.x_expand = false; gauge.y_expand = false; gauge.x_align = Clutter.ActorAlign.CENTER; content.add_child(gauge);
            } else if (active || !labels) content.add_child(new St.Icon({icon_name: icon, icon_size: 17, x_align: Clutter.ActorAlign.CENTER}));
            if (labels) {
                content.add_child(new St.Label({text: label, style_class: 'forma-panel-nav-label',
                    y_align: Clutter.ActorAlign.CENTER}));
            }
            const tab = new St.Button({child: content, can_focus: true, x_expand: true,
                style_class: 'forma-panel-nav', accessible_name: label,
                style: `color: ${active ? style.background : style.foreground}; ${active ? 'background-color: ' + style.accent + ';' : ''}`});
            tab.connect('clicked', () => this.selectTab(id)); this.tabs[id] = tab; header.add_child(tab);
        }
        const notifications = new St.Button({
            child: new St.Icon({icon_name: 'preferences-system-notifications-symbolic', icon_size: 16}),
            can_focus: true, accessible_name: 'Notifications', style_class: 'forma-panel-nav forma-panel-notifications',
            style: `color: ${owner._panelTab === 'notifications' ? style.background : style.foreground};
                ${owner._panelTab === 'notifications' ? 'background-color: ' + style.accent + ';' : ''}`,
        });
        notifications.connect('clicked', () => this.selectTab('notifications'));
        this.tabs.notifications = notifications;
        header.add_child(notifications);
        const close = new St.Button({label: '×', can_focus: true, style_class: 'forma-panel-close', accessible_name: 'Hide widget panel'});
        close.connect('clicked', () => {
            owner._settings.set_boolean('locked', true);
            owner._settings.set_boolean('resize-mode', false);
            this.setOpen(false);
        });
        header.add_child(close); this.actor.add_child(header);
        this.nativePanel = owner._nativePanel ??= new NativePanel(owner);
        this.nativePanel.attach(this.actor, this.contentWidth, style, header, owner._indicator.container, close);
        this.scroll = new St.ScrollView({x_expand: true, y_expand: true, overlay_scrollbars: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC});
        this.box = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true, style: 'spacing: 12px;'});
        this.scroll.set_child(this.box); this.actor.add_child(this.scroll);
        this.storage = new St.Widget({visible: false}); this.actor.add_child(this.storage);
        for (const card of cards) {
            card.get_parent().remove_child(card); this.storage.add_child(card); card._formaPanel = true;
        }
        if (owner._settings.get_boolean('resize-mode')) {
            this._mountRows(cards,owner._panelLayout.rows);
        } else if (owner._panelTab === 'dashboard' && cards.length) {
            const scale = this.contentWidth / 868;
            const slot = new St.Widget({width: this.contentWidth, height: geometry.contentHeight, layout_manager: new Clutter.FixedLayout()});
            this.box.add_child(slot);
            for (const card of cards) {
                const bounds = owner._panelLayout.dashboard[card._formaId]; if (!bounds) continue;
                card.get_parent().remove_child(card); slot.add_child(card);
                const s = Math.min(bounds.width / card.width, bounds.height / card.height) * scale;
                card._formaScale = s; card.set_scale(s, s); card.set_position(bounds.x * scale, bounds.y * scale);
            }
            const media = owner._panelLayout.dashboard.media;
            if (media) this._mediaTile(slot, media.x * scale, media.y * scale, media.width, media.height, scale, true);
            this._mountRows(cards,owner._panelLayout.extraRows);
        } else if (owner._panelTab === 'dashboard') {
            this.box.add_child(new St.Label({text: 'Add widgets from their right-click menu or Studio.', style_class: 'forma-panel-empty'}));
        } else if (this.viewTab === 'plan') {
            renderPlan(this);
        } else if (this.viewTab === 'spaces') {
            renderSpaces(this);
        } else if (this.viewTab === 'notifications') {
            renderNotifications(this);
        } else {
            this.performance = renderPerformance(this.box,owner,style,this.contentWidth);
        }
        const wideStyle=owner._wallpaper.panelStyle({x:geometry.x+(geometry.width-540)/2-monitor.x,y:work.y+2-monitor.y,width:540,height:56},monitor);
        const pillStyle = pillPalette(wideStyle);
        this.widePalette = wideStyle;
        this.pillPalette=pillStyle;
        const pillDepth = owner._settings.get_int('pill-depth');
        this.pillBackdrop=new St.Widget({width:300,height:40,opacity:Math.max(100, Math.min(240, 200 + pillDepth * 2)),clip_to_allocation:true,offscreen_redirect:Clutter.OffscreenRedirect.ALWAYS,layout_manager:new Clutter.FixedLayout()});
        this.pillBlurSurface=new St.Widget({width:260,height:32,clip_to_allocation:true,layout_manager:new Clutter.FixedLayout()});
        this.pillBackdrop.add_child(this.pillBlurSurface);
        this.pillWallpaper=new St.Widget({width:monitor.width,height:monitor.height});this.pillBlurSurface.add_child(this.pillWallpaper);
        this.pillBackground=new Background.BackgroundManager({container:this.pillWallpaper,monitorIndex:Main.layoutManager.primaryIndex,controlPosition:false});
        this.pillBlurEffect=new Shell.BlurEffect({radius:Math.max(12,Math.min(28,pillStyle.blur*0.55)),brightness:pillStyle.blurBrightness,mode:Shell.BlurMode.ACTOR});
        this.pillBlurSurface.add_effect(this.pillBlurEffect);
        this.pillTint = new St.Widget({style: `background-color: ${rgba(pillStyle.panel, Math.max(50, Math.min(98, 80 + pillDepth * 0.45)))};`});
        this.pillTint.add_constraint(new Clutter.BindConstraint({
            source: this.pillBlurSurface, coordinate: Clutter.BindCoordinate.SIZE,
        }));
        this.pillBackdrop.add_child(this.pillTint);
        if (!pillStyle._adaptive.dark) {
            this.pillOutline = new St.Widget({style_class: 'forma-pill-outline'});
            this.pillOutline.add_constraint(new Clutter.BindConstraint({
                source: this.pillBlurSurface, coordinate: Clutter.BindCoordinate.SIZE,
            }));
            this.pillBackdrop.add_child(this.pillOutline);
        }
        roundGlass(this.pillBackdrop, 1000, 'backdrop');
        owner._layer.add_child(this.pillBackdrop);
        const pillContent = new St.BoxLayout({style: 'spacing: 8px;'});
        const iconHost=new St.Widget({width:20,height:20,y_align:Clutter.ActorAlign.CENTER,layout_manager:new Clutter.BinLayout()});
        this.pillIcon=new St.Icon({icon_name:'view-grid-symbolic',icon_size:13});iconHost.add_child(this.pillIcon);
        this.focusRing=drawing(20,20,(cr,w,h)=>{const r=Math.min(w,h)*0.4;cr.setLineWidth(2);ink(cr,pillStyle.accent,0.18);cr.arc(w/2,h/2,r,0,Math.PI*2);cr.stroke();
            if(this.focusProgress!==null&&this.focusProgress!==undefined){ink(cr,pillStyle.accent);cr.arc(w/2,h/2,r,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.max(0.001,this.focusProgress));cr.stroke();}});
        this.focusRing.hide();iconHost.add_child(this.focusRing);pillContent.add_child(iconHost);
        this.statusIconHost = iconHost;
        this.clockChannel = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            y_align: Clutter.ActorAlign.CENTER,
            style: `min-width: 44px; padding: 3px 9px; border-radius: 12px; color: ${pillStyle.background}; background-color: ${pillStyle.accent};`,
        });
        this.clockHours = new St.Label({style_class: 'forma-pill-digits', x_align: Clutter.ActorAlign.CENTER});
        this.clockMinutes = new St.Label({style_class: 'forma-pill-digits', x_align: Clutter.ActorAlign.CENTER});
        this.clockMinutes.opacity = 240;
        this.clockChannel.add_child(this.clockHours);
        this.clockChannel.add_child(new St.Label({text: ':', style_class: 'forma-pill-digits'}));
        this.clockChannel.add_child(this.clockMinutes);
        pillContent.add_child(this.clockChannel);
        this.pillArtwork = new St.Widget({
            width: 36, height: 36, y_align: Clutter.ActorAlign.CENTER,
            clip_to_allocation: true, layout_manager: new Clutter.BinLayout(),
            offscreen_redirect: Clutter.OffscreenRedirect.ALWAYS,
        });
        this.pillCover = new St.Icon({icon_size: 36, width: 36, height: 36,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
            style: 'icon-shadow: none;'});
        this.pillArtwork.add_child(this.pillCover);
        pillContent.add_child(this.pillArtwork);
        roundGlass(this.pillCover, 18, 'circle');
        const pillText=column(4);
        this.pillLabel = new St.Label({width: 202, y_align: Clutter.ActorAlign.CENTER});
        this.pillLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END; pillText.add_child(this.pillLabel);
        this.clockWeatherRow = new St.BoxLayout({style: 'spacing: 8px;', y_align: Clutter.ActorAlign.CENTER});
        this.weatherBadge = new St.Bin({y_align: Clutter.ActorAlign.CENTER});
        this.weatherTemperature = new St.Label({style: 'font-size: 15px; font-weight: 600;', y_align: Clutter.ActorAlign.CENTER});
        this.weatherSummary = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        for (const item of [this.weatherBadge, this.weatherTemperature, this.weatherSummary])
            this.clockWeatherRow.add_child(item);
        pillText.add_child(this.clockWeatherRow);
        this.lyricLabel=new St.Label({width:466,style:'font-size: 14px; font-weight: 500;'});
        this.lyricNext=new St.Label({width:466,style:'font-size: 11px;'});
        for(const label of [this.lyricLabel,this.lyricNext]){label.clutter_text.ellipsize=Pango.EllipsizeMode.END;pillText.add_child(label);label.hide();}
        this.lyricLabel.clutter_text.ellipsize=Pango.EllipsizeMode.END;
        this.lyricLabel.clutter_text.line_wrap=false;
        pillContent.add_child(pillText);
        this.tab = new St.Button({child: pillContent, reactive: true, track_hover: true, can_focus: true, clip_to_allocation: true,
            offscreen_redirect: Clutter.OffscreenRedirect.ALWAYS,
            width: 300, height: 40, x: geometry.x + (geometry.width - 300) / 2, y: work.y + 4,
            accessible_name: 'Show widget panel', style_class: 'forma-panel-tab',
            style: `background-color: transparent; background-gradient-direction: horizontal;
                background-gradient-start: ${rgba(pillStyle.background, Math.max(0, 58 + Math.min(0, pillDepth)))};
                background-gradient-end: ${rgba(pillStyle.accent, Math.max(0, 12 + Math.min(0, pillDepth)))};
                color: ${pillStyle.foreground}; border-color:${rgba(pillStyle.foreground,16)};`});
        owner._layer.add_child(this.tab);
        roundGlass(this.tab,1000);
        this.pillControls = this.nativePanel.pillHost;
        this.pillSearch = new St.Entry({
            hint_text: 'Search & actions', accessible_name: 'Search apps, files and actions',
            can_focus: true, visible: false, height: 32, width: 148,
            style_class: 'forma-pill-search',
            style: 'margin: 0; color: ' + pillStyle.foreground + '; background-color: ' + rgba(pillStyle.foreground, 10) + ';',
        });
        this.pillSearch.set_primary_icon(new St.Icon({icon_name: 'system-search-symbolic', icon_size: 15}));
        owner._layer.add_child(this.pillSearch);
        this.workspaceDots = new St.BoxLayout({style: 'spacing: 6px;', y_align: Clutter.ActorAlign.CENTER});
        this.workspaceButton = new St.Button({
            child: this.workspaceDots, can_focus: true, height: 32,
            style_class: 'forma-pill-workspace',
        });
        this.workspaceButton.connect('clicked', () => {
            if (this._canReveal()) Main.overview.toggle();
        });
        this.workspaceButton.connect('scroll-event', (_actor, event) =>
            Main.wm.handleWorkspaceScroll(event));
        owner._layer.add_child(this.workspaceButton);
        this.pillControlsWidth = 0;
        owner._layer.add_child(this.pillControls);
        this.search = new PillSearch(this.pillSearch, owner._layer, pillStyle, () => this.pillVisible && this._canReveal(), owner, true);
        for(const property of ['x','y','width','height'])this.tab.connect(`notify::${property}`,()=>this._syncPillBackdrop());
        this.work = work;
        const previous=owner._pillLastLayout;
        if(previous){this._pillShape=previous.shape;this._pillWasVisible=previous.visible;
            this.tab.set_size(previous.width,previous.height);
            this.tab.set_position(Math.round(geometry.x + (geometry.width - previous.width - previous.extraWidth) / 2), work.y + 4);}
        this._signals = [];
        this._windowSignals = new Map();
        const watch = (object, signal) => this._signals.push([object, object.connect(signal, () => this.refreshPill())]);
        for (const role of ['screenRecording', 'screenSharing']) {
            const indicator = Main.panel.statusArea[role];
            if (indicator) watch(indicator, 'notify::visible');
        }
        watch(global.display, 'notify::focus-window');
        watch(global.display, 'in-fullscreen-changed');
        watch(global.workspace_manager, 'active-workspace-changed');
        watch(global.workspace_manager, 'notify::n-workspaces');
        for (const actor of global.get_window_actors()) this._watchWindow(actor.meta_window);
        this._signals.push([global.display, global.display.connect('window-created', (_display, window) => {
            this._watchWindow(window); this.refreshPill();
        })]);
        for (const signal of ['window-entered-monitor', 'window-left-monitor']) watch(global.display, signal);
        for (const signal of ['map', 'destroy', 'minimize', 'unminimize'])
            watch(global.window_manager, signal);
        this._signals.push([global.stage,global.stage.connect('captured-event',(_stage,event)=>{
            if (event.type() === Clutter.EventType.BUTTON_PRESS && this.search.popup.visible) {
                const target = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, ...event.get_coords());
                if (!target || (!this.search.popup.contains(target) && !this.pillSearch.contains(target)))
                    this.search.dismiss();
            }
            if(event.type()===Clutter.EventType.MOTION&&owner._panelOpen&&!this.editing){
                if(this._containsPointer())this._cancelHide();else if(!this._hideTimer)this.scheduleHide();
            }
            return Clutter.EVENT_PROPAGATE;
        })]);
        owner._updates.push(() => this.refreshPill());
        this.tab.connect('clicked', () => {if(this._canReveal()){this.setOpen(true); this.actor.grab_key_focus();}});
        this.tab.connect('notify::hover', () => {
            if(this._destroyed)return;
            this._pillHovered=this.tab.hover&&this._canReveal()&&!owner._panelOpen;
            this.refreshPill();
        });
        this.actor.connect('notify::hover', () => {
            if(this._destroyed||!this._canReveal())return;
            if(this.actor.hover)this._cancelHide();else this.scheduleHide();
        });
        this.actor.connect('key-press-event', (_a, event) => {
            if (event.get_key_symbol() !== Clutter.KEY_Escape) return Clutter.EVENT_PROPAGATE;
            owner._settings.set_boolean('locked', true); owner._settings.set_boolean('resize-mode', false);
            this.setOpen(false); return Clutter.EVENT_STOP;
        });
        this._restoreScroll = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
            this._restoreScroll = null;
            if (this._destroyed) return GLib.SOURCE_REMOVE;
            this.scroll.vadjustment.value = Math.min(owner._panelScroll ?? 0,
                Math.max(0, this.scroll.vadjustment.upper - this.scroll.vadjustment.page_size));
            return GLib.SOURCE_REMOVE;
        });
        this.setOpen(owner._panelOpen || this.editing, false);
        if(owner._panelTabTransition && owner._wallpaper.interface.get_boolean('enable-animations') && !this.editing) {
            this.box.opacity=0;this.box.translation_y=8;
            this.box.ease({opacity:255,translation_y:0,duration:220,mode:Clutter.AnimationMode.EASE_OUT_CUBIC});
        }
        owner._panelTabTransition=false;
    }

    get editing() {return !this.owner._settings.get_boolean('locked') || this.owner._settings.get_boolean('resize-mode');}

    _mountRows(cards,rows) {
        for(const row of rows){const slot=new St.Widget({width:this.contentWidth,height:row.height,layout_manager:new Clutter.FixedLayout()});this.box.add_child(slot);
            for(const item of row.items){const card=cards.find(c=>c._formaId===item.id);if(!card)continue;
                card.get_parent().remove_child(card);slot.add_child(card);card._formaScale=item.scale;card.set_scale(item.scale,item.scale);card.set_position(item.x,0);}}
    }

    _updateWorkspaces() {
        const manager = global.workspace_manager;
        const count = manager.n_workspaces;
        const active = manager.get_active_workspace_index();
        const key = `${count}:${active}`;
        if (this._workspaceKey === key) return;
        this._workspaceKey = key;
        this.workspaceButton.accessible_name = `Workspace ${active + 1} of ${count} · Show overview`;
        this.workspaceDots.destroy_all_children();
        const start = Math.max(0, Math.min(active - 3, count - 7));
        for (let i = start; i < Math.min(count, start + 7); i++) {
            this.workspaceDots.add_child(new St.Widget({
                width: i === active ? 20 : 6, height: 6, opacity: i === active ? 255 : 115,
                style_class: 'forma-pill-workspace-dot',
            }));
        }
    }

    refreshPill() {
        if (this._destroyed) return;
        if (!Main.layoutManager.primaryMonitor) return;
        const fullscreen = this._isFullscreen();
        const useNativeBar = !fullscreen && this._needsNativeBar();
        this._nativeBarForWindow = useNativeBar;
        const visible = this._visible && !Main.sessionMode.isLocked;
        const showWidePill = useNativeBar && visible && !Main.overview.visible &&
            Main.panel.mapped && Main.panel.opacity > 0;
        const animations = this.owner._wallpaper.interface.get_boolean('enable-animations');
        const animateHandoff = this.tab.mapped && animations;
        const pillWidth = this.tab.width + this.pillControlsWidth;
        const weather = this.owner._weather.data?.data.current;
        if (!showWidePill) {
            const collapse = animations && visible && !fullscreen && !useNativeBar && !Main.overview.visible;
            this.nativePanel.hideWidePill(collapse ? pillWidth : null);
        }
        if (fullscreen || useNativeBar) this._hideForWindow();
        this.nativePanel.sync(visible && !useNativeBar,
            !this.owner._panelOpen && !fullscreen, fullscreen);
        if (showWidePill) {
            const use24h = this.owner._settings.get_boolean('use-24h');
            this.nativePanel.showWidePill({palette: this.widePalette, pillWidth, animate: animateHandoff, weather, use24h, media: this.owner._media.state});
        }
        if (fullscreen || useNativeBar) return;
        const now = GLib.DateTime.new_now_local();
        const end = Number(this.owner._settings.get_int64('focus-end'));
        const seconds=Date.now()/1000;
        const focus=focusCountdown(end,this.owner._settings.get_int('focus-left'),this.owner._settings.get_int('focus-minutes'),seconds,this.owner._focusPillState);
        this.owner._focusPillState=focus.state;
        const reminder=nextReminder(readReminders(this.owner._settings.get_string('reminders')),seconds);
        this.nextReminder=reminder;this.focusProgress=focus.progress;
        this.focusRing.visible=focus.kind==='running'||focus.kind==='complete';this.focusRing.queue_repaint();this.pillIcon.visible=!this.focusRing.visible;
        const media = this.owner._media.state;
        const playingSpotify=spotifyTrack(media)&&media.status==='Playing';
        this.owner._lyrics.update(media);
        this.pillVisible = panelPillVisible({visible, open: this.owner._panelOpen, fullscreen});
        const focusActive = ['running', 'complete'].includes(focus.kind);
        const urgentReminder = reminder && Math.abs(reminder.due - seconds) <= 300;
        const musicPill=playingSpotify&&!focusActive&&!urgentReminder;
        const reminderPill = urgentReminder && !focusActive;
        this.pillArtwork.visible = Boolean(musicPill);
        if (musicPill) {
            this.pillCover.gicon = media.art;
            if (!media.art) this.pillCover.icon_name = 'audio-x-generic-symbolic';
        }
        const idle = this.pillVisible && focus.kind === 'idle' && !reminder &&
            !this._pillHovered && !this.pillSearch.clutter_text.has_key_focus() &&
            !this.search.popup.visible && media?.status !== 'Playing' && !this.editing;
        const greeting = pillGreeting(this.owner._pillGreeting, Date.now(), idle && animations);
        this.owner._pillGreeting=greeting.state;this.greetingMessage=greeting.message;
        this.lyricLabel.visible=Boolean(musicPill);this.lyricNext.visible=Boolean(greeting.message||focusActive||reminderPill);
        this.pillIcon.icon_name=musicPill?'audio-x-generic-symbolic':reminderPill?'alarm-symbolic':focus.kind==='paused'?'media-playback-pause-symbolic':'view-grid-symbolic';
        const reminderWhen = reminder ? GLib.DateTime.new_from_unix_local(reminder.due)
            .format(this.owner._settings.get_boolean('use-24h') ? '%e %b %H:%M' : '%e %b %I:%M %p') : '';
        if (focusActive) {
            this.pillLabel.text = focus.title;
            this.lyricNext.text = reminder ? `${reminderWhen} · ${reminder.title}` :
                focus.kind === 'complete' ? 'Time for a break.' : 'One thing at a time.';
        } else if (reminderPill) {
            const minutes = Math.ceil((reminder.due - seconds) / 60);
            this.pillLabel.text = minutes <= 0 ? 'Reminder · due now' : `In ${minutes} min · ${reminderWhen}`;
            this.lyricNext.text = reminder.title;
        } else if (musicPill) {
            const lyric=this.owner._lyrics.display(this.owner._media.position());
            this.pillLabel.text=`${media.title} · ${media.artist}`;
            this.lyricLabel.text=lyric.current;this.lyricNext.text=lyric.next;
            this.owner._media.setVisible(true);
        } else if(greeting.message) {
            this.pillLabel.text=greeting.message;this.lyricNext.text='A little space, just for you.';
        } else if (focus.kind==='paused') {
            this.pillLabel.text=focus.title;
        } else if (media?.status === 'Playing') this.pillLabel.text = `♫ ${media.title}`;
        const showClock = !focusActive && !reminderPill && !musicPill && !greeting.message &&
            focus.kind !== 'paused' && media?.status !== 'Playing';
        this.clockChannel.visible = showClock || musicPill;
        this.clockHours.text = now.format(this.owner._settings.get_boolean('use-24h') ? '%H' : '%I');
        this.clockMinutes.text = now.format('%M');
        this.statusIconHost.visible = !showClock && !musicPill;
        this.clockWeatherRow.visible = showClock;
        this.pillLabel.visible = !showClock;
        if (showClock) {
            const use24h = this.owner._settings.get_boolean('use-24h');
            this.clockHours.text = now.format(use24h ? '%H' : '%I');
            this.clockMinutes.text = now.format('%M');
            const report = weather && Number.isFinite(weather.weather_code)
                ? condition(weather.weather_code, Boolean(weather.is_day)) : null;
            this.weatherBadge.visible = Boolean(report);
            if (report && report.kind !== this.weatherBadgeKind) {
                this.weatherBadge.set_child(weatherArt(report.kind, this.pillPalette.accent, 25));
                this.weatherBadgeKind = report.kind;
            }
            const saved = this.owner._weather.status === 'stale' ? ' · saved' : '';
            this.weatherTemperature.visible = Boolean(report);
            this.weatherTemperature.text = report ? Math.round(weather.temperature_2m) + '°' : '';
            this.weatherSummary.text = report ? report.text + saved : 'Weather unavailable';
            this.pillLabel.text = now.format(use24h ? '%H:%M' : '%I:%M %p') + ' · ' + [this.weatherTemperature.text, this.weatherSummary.text].filter(Boolean).join(' ');
        }
        const hovered=this.pillVisible&&this._pillHovered;
        if (hovered && !this.lyricLabel.visible && !this.lyricNext.visible) {
            const daily = this.owner._weather.data?.data.daily;
            const high = daily?.temperature_2m_max?.[0], low = daily?.temperature_2m_min?.[0];
            const forecast = daily?.weather_code?.[0];
            this.lyricNext.text = showClock && Number.isFinite(high) && Number.isFinite(low) && Number.isFinite(forecast)
                ? now.format('%a, %e %b') + ' · ' + condition(forecast).text + ' · ↑' + Math.round(high) + '° ↓' + Math.round(low) + '°'
                : 'Click to open your panel';
            if (showClock && reminder)
                this.lyricNext.text = `${reminderWhen} · ${reminder.title}`;
            this.lyricNext.show();
        }
        const baseWidth=musicPill?540:reminderPill?376:greeting.message||focusActive?352:300;
        let targetWidth = baseWidth + (hovered ? (baseWidth === 300 ? 44 : 24) : 0);
        if (showClock) {
            const clockWidth = this.clockChannel.get_preferred_width(-1)[1];
            const weatherWidth = this.clockWeatherRow.get_preferred_width(-1)[1];
            targetWidth = Math.max(hovered ? 344 : 0, clockWidth + weatherWidth + 38);
        }
        this.pillControls.visible = Boolean(this.pillVisible && this.pillControls.get_n_children());
        this.pillControlsWidth = this.pillControls.get_n_children()
            ? Math.ceil(this.pillControls.get_preferred_width(-1)[1]) + 8 : 0;
        this._updateWorkspaces();
        this.workspaceButton.width = this.workspaceDots.get_preferred_width(-1)[1] + 20;
        this.pillControlsWidth += this.workspaceButton.width + 8;
        const available = this.work.width - 32 - this.pillControlsWidth;
        this.pillSearch.width = Math.min(192, Math.max(88, available - 320));
        this.pillControlsWidth += this.pillSearch.width + 12;
        const width = Math.max(1, Math.min(this.work.width - 32 - this.pillControlsWidth, Math.ceil(targetWidth)));
        const height=hovered?(musicPill||reminderPill||greeting.message||focusActive?60:54):musicPill||reminderPill||greeting.message||focusActive?56:40;
        const textWidth = showClock
            ? width - this.clockChannel.get_preferred_width(-1)[1] - 30
            : width - (musicPill ? 66 + this.clockChannel.get_preferred_width(-1)[1] + 8 : 62);
        for (const label of [this.pillLabel, this.lyricLabel, this.lyricNext])
            label.width = Math.max(1, textWidth);
        const shape=`${width}:${height}:${this.pillControlsWidth}`,x=Math.round(this.geometry.x+(this.geometry.width-width-this.pillControlsWidth)/2),y=this.work.y+4;
        if(shape!==this._pillShape){
            const animate=!Main.overview.visible&&this._pillShape&&this._pillWasVisible&&this.pillVisible&&this.owner._wallpaper.interface.get_boolean('enable-animations');
            this._pillShape=shape;
            this.tab.remove_all_transitions();
            if(animate)this.tab.ease({x,y,width,height,duration:260,mode:Clutter.AnimationMode.EASE_OUT_CUBIC});
            else{this.tab.set_size(width,height);this.tab.set_position(x,y);}
        }
        this._pillWasVisible=this.pillVisible;
        this.owner._pillLastLayout={shape,width,height,extraWidth:this.pillControlsWidth,visible:this.pillVisible};
        // Hidden pills leave no input target behind, including at the fullscreen ceiling.
        this.tab.opacity = this.pillVisible ? 255 : 1;
        this.tab.visible = this.pillVisible;
        this.tab.reactive = this.pillVisible;
        this.tab.can_focus = this.pillVisible;
        this.tab.accessible_name=[musicPill ? this.clockHours.text + ':' + this.clockMinutes.text : '',this.pillLabel.text,musicPill?this.lyricLabel.text:this.lyricNext.visible?this.lyricNext.text:''].filter(Boolean).join(' · ');
        this._syncPillBackdrop();
    }

    _isFullscreen(){return !Main.layoutManager.primaryMonitor || global.display.get_monitor_in_fullscreen(Main.layoutManager.primaryIndex)||global.get_window_actors().some(actor=>{
        const w=actor.meta_window;return w&&!w.minimized&&w.get_monitor()===Main.layoutManager.primaryIndex&&
            w.located_on_workspace(global.workspace_manager.get_active_workspace())&&w.is_fullscreen();});}

    _needsNativeBar() {
        const dock = Main.extensionManager.lookup('dash-to-dock@micxgx.gmail.com');
        if (dock?.state !== ExtensionState.ACTIVE) return false;
        const workspace = global.workspace_manager.get_active_workspace();
        const monitor = Main.layoutManager.primaryIndex;
        const layout = this.owner._pillLastLayout;
        const width = layout ? layout.width + layout.extraWidth : this.tab.width;
        const left = Math.round(this.geometry.x + (this.geometry.width - width) / 2);
        const top = this.work.y + 4;
        // Keep the contact area anchored to the compact pill after it expands.
        // A small margin on exit prevents switches during work-area adjustments.
        const bottom = top + (layout?.height ?? 40) + (this._nativeBarForWindow ? 6 : 0);
        return workspace.list_windows().some(window => {
            if (window.get_monitor() !== monitor || window.minimized ||
                !window.showing_on_its_workspace() || window.is_fullscreen()) return false;
            if (window.maximized_horizontally && window.maximized_vertically) return true;
            if (this.owner._panelOpen || window.get_window_type() !== Meta.WindowType.NORMAL) return false;
            const frame = window.get_frame_rect();
            return frame.x < left + width && frame.x + frame.width > left &&
                frame.y <= bottom && frame.y + frame.height > top;
        });
    }

    _queueWindowContactCheck() {
        if (this._contactSource) return;
        this._contactSource = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._contactSource = null;
            if (this._needsNativeBar() !== this._nativeBarForWindow && !this._isFullscreen())
                this.refreshPill();
            return GLib.SOURCE_REMOVE;
        });
    }

    _canReveal() {
        return !this._destroyed && this._visible && !Main.overview.visible &&
            !Main.sessionMode.isLocked && !this._isFullscreen() && !this._needsNativeBar();
    }

    _watchWindow(window) {
        if(!window||this._windowSignals.has(window))return;
        const ids=['notify::fullscreen', 'notify::minimized', 'workspace-changed',
            'notify::maximized-horizontally', 'notify::maximized-vertically'].map(signal=>
            window.connect(signal,()=>this.refreshPill()));
        for (const signal of ['position-changed', 'size-changed'])
            ids.push(window.connect(signal, () => this._queueWindowContactCheck()));
        ids.push(window.connect('unmanaged',()=>{
            for(const id of this._windowSignals.get(window)??[])window.disconnect(id);
            this._windowSignals.delete(window);this.refreshPill();
        }));
        this._windowSignals.set(window,ids);
    }

    _hideForWindow() {
        this.search.dismiss();
        if (this.nativePanel.menuOpen) Main.panel.menuManager.activeMenu.close();
        this._cancelHide();this._pillHovered=false;this.owner._panelOpen=false;this.pillVisible=false;
        this.owner._performance.setActive(Boolean(this.nativePanel.performanceMenu.isOpen));
        for(const actor of [this.actor,this.backdrop,this.tab,this.pillBackdrop,this.pillControls,this.pillSearch,this.workspaceButton]){
            actor.remove_all_transitions();actor.hide();
        }
        this.actor.reactive=false;this.tab.reactive=false;this.tab.can_focus=false;
    }

    _syncPillBackdrop(){if(this._destroyed||!this.tab||!Main.layoutManager.primaryMonitor)return;
        this.pillBackdrop.set_position(this.tab.x,this.tab.y);this.pillBackdrop.set_size(this.tab.width+this.pillControlsWidth,this.tab.height);
        this.pillBlurSurface.set_size(this.tab.width+this.pillControlsWidth,this.tab.height);
        const searchX = Math.round(this.tab.x + this.tab.width + 8);
        const centerY = Math.round(this.tab.y + this.tab.height / 2);
        this.pillSearch.set_position(searchX, Math.round(centerY - this.pillSearch.height / 2));
        this.workspaceButton.set_position(searchX + this.pillSearch.width + 8, centerY - 16);
        this.pillControls.set_position(this.workspaceButton.x + this.workspaceButton.width + 8, centerY - 16);
        this.pillSearch.visible = Boolean(this.pillVisible && this._visible);
        this.workspaceButton.visible = this.pillSearch.visible;
        if (!this.pillSearch.visible || Main.overview.visible) this.search.dismiss();
        const popupWidth = Math.min(340, this.work.width - 24);
        this.search.popup.width = popupWidth;
        const popupX = searchX + (this.pillSearch.width - popupWidth) / 2;
        this.search.popup.set_position(Math.round(Math.max(this.work.x + 12,
            Math.min(this.work.x + this.work.width - popupWidth - 12, popupX))), Math.round(this.tab.y + this.tab.height + 8));
        this.pillControls.visible = this.pillSearch.visible && this.pillControls.get_n_children() > 0;
        const monitor=Main.layoutManager.primaryMonitor;this.pillWallpaper.set_position(monitor.x-this.tab.x,monitor.y-this.tab.y);
        this.pillBackdrop.visible = this.pillSearch.visible;}

    selectTab(id) {
        if (!this._canReveal()||!Object.hasOwn(this.tabs, id)) return;
        if (this.owner._settings.get_boolean('resize-mode')) this.owner._settings.set_boolean('resize-mode', false);
        else if (id === this.viewTab) return;
        this.owner._panelTab = id; this.owner._panelScroll = 0; this.owner._panelOpen = true;
        this.owner._panelTabTransition=true;
        this.owner._queueBuild();
    }

    _mediaTile(parent, x, y, width, height, scale, compact) {
        const c = {...this.palette, width, height, padding: 16};
        const actor = new St.Widget({x, y, width, height, reactive: true, clip_to_allocation: true,
            offscreen_redirect:Clutter.OffscreenRedirect.ALWAYS,
            layout_manager: new Clutter.BinLayout(), style: `background-color: ${rgba(c.background,c.tileOpacity)}; border: 1px solid ${rgba(c.foreground,7)}; border-radius: 20px; color: ${c.foreground};`});
        roundGlass(actor,20);
        actor._formaScale = scale; actor.set_scale(scale, scale); parent.add_child(actor);
        const content = column(12); content.style = `padding: 16px; spacing: 12px; color: ${c.foreground};`;
        actor.add_child(content); const updates = [];
        if (this.owner._media.state)
            renderMedia(content, c, {owner: this.owner, actor, updates, panel: true, panelCompact: compact});
        else
            renderAgenda(content, c, this.owner, updates);
        this.owner._updates.push(() => {for (const update of updates) update();});
        this.mediaActor = actor;
    }

    _cancelHide() {
        if (this._hideTimer) GLib.source_remove(this._hideTimer);
        this._hideTimer = null;
    }

    _containsPointer() {
        const [x,y]=global.get_pointer();
        const inside=actor=>{
            if(!actor.visible)return false;
            const [left,top]=actor.get_transformed_position(),[width,height]=actor.get_transformed_size();
            const px=x-left,py=y-top;if(px<0||py<0||px>width||py>height)return false;
            const radius=Math.min(28,width/2,height/2),cx=Math.max(radius,Math.min(width-radius,px)),cy=Math.max(radius,Math.min(height-radius,py));
            return (px-cx)**2+(py-cy)**2<=radius**2;
        };
        return this.owner._panelOpen&&inside(this.actor)||this.tab.reactive&&inside(this.tab);
    }

    scheduleHide() {
        this._cancelHide();
        if (this._destroyed || this.editing) return;
        this._hideTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 80, () => {
            this._hideTimer = null;
            if (this._destroyed) return GLib.SOURCE_REMOVE;
            if (this._containsPointer() || this.owner._dragging) return GLib.SOURCE_REMOVE;
            if (this.nativePanel.menuOpen || this.owner._menus.some(menu => menu.isOpen)) this.scheduleHide();
            else this.setOpen(false);
            return GLib.SOURCE_REMOVE;
        });
    }

    setOpen(open, animate = true) {
        if (this._destroyed) return;
        if (this._isFullscreen() || this._needsNativeBar()) { this.refreshPill(); return; }
        if(open&&!this._canReveal())open=false;
        this._cancelHide();
        this.owner._panelOpen = open;
        this.actor.reactive=open;this._pillHovered=false;
        this.owner._performance.setActive(open && this._visible && this.viewTab==='performance');
        for (const actor of [this.backdrop, this.actor]) actor.remove_all_transitions();
        const animated = animate && this.owner._wallpaper.interface.get_boolean('enable-animations');
        for (const actor of [this.backdrop, this.actor]) {
        actor.set_pivot_point(0.5,0);
        if(open&&!actor.visible&&animated){actor.translation_y=-10;actor.set_scale(1,1);actor.opacity=0;}
        if (open) actor.show();
        if (animated) actor.ease({translation_y: open ? 0 : -8,scale_x:1,scale_y:1,opacity: open ? 255 : 0,
            duration: open?220:130, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            onComplete: () => {if (!this._destroyed && !open) actor.hide();}});
        else {actor.translation_y=0;actor.set_scale(1,1);actor.opacity=open?255:0;actor.visible=open;}
        }
        this.refreshPill();
        if (open) this.scheduleHide();
    }

    syncVisibility(visible) {
        if (this._destroyed) return;
        this._visible = visible;
        if (Main.overview.visible) this.nativePanel.restore(true);
        this.owner._performance.setActive(visible && this.owner._panelOpen && this.viewTab==='performance');
        if (!visible) {this._cancelHide(); this.actor.hide(); this.backdrop.hide();}
        else if (this.owner._panelOpen) {this.actor.show(); this.backdrop.show();}
        this.refreshPill();
    }

    destroy() {
        this._destroyed = true;
        if (this._contactSource) {
            GLib.source_remove(this._contactSource);
            this._contactSource = null;
        }
        this.search.destroy();
        this.nativePanel.detach();
        this.owner._performance.setActive(false);
        for (const [object, signal] of this._signals) object.disconnect(signal);
        for(const [window,ids] of this._windowSignals)for(const id of ids)window.disconnect(id);
        this._windowSignals.clear();
        this._cancelHide();
        this.owner._panelScroll = this.owner._panelTab === this.viewTab ? this.scroll.vadjustment.value : 0;
        if (this._restoreScroll) GLib.source_remove(this._restoreScroll);
        this.background.destroy();
        this.pillBackground.destroy();
        for (const actor of [this.backdrop, this.actor, this.pillBackdrop, this.tab, this.pillSearch, this.workspaceButton]) {
            actor.remove_all_transitions(); actor.destroy();
        }
    }
}
