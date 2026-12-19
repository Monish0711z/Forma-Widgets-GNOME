// SPDX-License-Identifier: GPL-3.0-or-later
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import Cairo from 'cairo';
import Pango from 'gi://Pango';
import GLib from 'gi://GLib';
import {drawing,ink} from './art.js';
import {column,row,text} from './views.js';
import {rgba} from './model.js';
import {formatBytes} from './metricsModel.js';
import {roundGlass} from './glass.js';

export function renderPerformance(parent,owner,palette,width) {
    const service=owner._performance,scale=width/868;
    const canvas=new St.Widget({width,height:456*scale,layout_manager:new Clutter.FixedLayout()});parent.add_child(canvas);
    const updates=[],gauges=[];let animation=null,dead=false;
    const card=(x,y,w,h)=>{const box=column(8);box.set_position(x*scale,y*scale);box.set_size(w,h);box.set_scale(scale,scale);
        box.style=`padding: 18px; spacing: 10px; border-radius: 20px; border: 1px solid ${rgba(palette.foreground,6)}; background-color: ${rgba(palette.background,palette.tileOpacity)}; color: ${palette.foreground};`;
        box.clip_to_allocation=true;box.offscreen_redirect=Clutter.OffscreenRedirect.ALWAYS;roundGlass(box,20);canvas.add_child(box);return box;};
    const label=(value,size=12)=>{const l=new St.Label({text:value,style:`font-size: ${size}px;`});l.clutter_text.ellipsize=Pango.EllipsizeMode.END;return l;};
    const gauge=(box,title,get)=>{
        const display={value:null,target:null,from:0,start:0};
        box.add_child(label(title,14));const host=new St.Widget({width:136,height:136,x_align:Clutter.ActorAlign.CENTER,layout_manager:new Clutter.BinLayout()});
        const circle=drawing(136,136,(cr,w,h)=>{const r=Math.min(w,h)*0.4;cr.setLineWidth(7);cr.setLineCap(Cairo.LineCap.ROUND);
            ink(cr,palette.accent,0.11);cr.arc(w/2,h/2,r,0,Math.PI*2);cr.stroke();
            if(Number.isFinite(display.value)&&display.value>0){ink(cr,palette.accent);cr.arc(w/2,h/2,r,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(100,display.value)/100);cr.stroke();}});
        host.add_child(circle);const value=label('—',30);value.x_align=value.y_align=Clutter.ActorAlign.CENTER;host.add_child(value);box.add_child(host);
        const detail=label('Measuring…'),sub=label('');box.add_child(detail);box.add_child(sub);
        gauges.push({display,value,circle});
        updates.push(()=>{const metric=get(),target=Number.isFinite(metric.percent)?metric.percent:null;
            if(target!==display.target){display.from=display.value??0;display.start=GLib.get_monotonic_time()/1000;display.target=target;
                if(target===null||!owner._wallpaper.interface.get_boolean('enable-animations'))display.value=target;}
            value.text=display.value===null?'—':`${Math.round(display.value)}%`;detail.text=metric.detail;sub.text=metric.sub;circle.queue_repaint();});
    };
    const specs=[{title:'Processor',get:()=>{const c=service.state.cpu;return{percent:c?.usage,detail:c?.temperature!==null&&c?.temperature!==undefined?`${c.temperature.toFixed(1)}°C · CPU`:'CPU temperature not exposed',sub:c?`${c.threads} threads · load ${c.load[0]}`:'Measuring…'};}},
        {title:'Memory',get:()=>{const m=service.state.memory;return{percent:m?.percent,detail:m?`${formatBytes(m.used)} / ${formatBytes(m.total)}`:'Measuring…',sub:m?`Swap ${formatBytes(m.swapUsed)} / ${formatBytes(m.swap)}`:'Physical memory'};}}];
    for(const gpu of service.gpus)specs.push({title:gpu.vendor==='0x10de'?'NVIDIA GPU':gpu.name,get:()=>({percent:gpu.usage,
        detail:gpu.temperature!==null?`${gpu.temperature.toFixed(1)}°C${Number.isFinite(gpu.power)?` · ${gpu.power.toFixed(0)} W`:''}`:gpu.status,
        sub:gpu.memoryUsed!==null&&gpu.memoryTotal?`VRAM ${formatBytes(gpu.memoryUsed)} / ${formatBytes(gpu.memoryTotal)}`:gpu.temperature!==null?gpu.status:''})});
    const columns=Math.min(4,specs.length),w=(868-12*(columns-1))/columns;
    specs.forEach((spec,i)=>{const box=card(i%columns*(w+12),Math.floor(i/columns)*266,w,254);gauge(box,spec.title,spec.get);});
    const y=Math.ceil(specs.length/columns)*266, bottomWidth=(868-24)/3;
    if(y+190>456)canvas.height=(y+190)*scale;
    const thermal=card(0,y,bottomWidth,190);thermal.add_child(label('Temperatures',14));
    const tempLabels=Array.from({length:4},()=>{const line=row(8),name=label(''),value=label('');name.x_expand=true;value.style=`font-size: 12px; color: ${palette.accent};`;
        line.add_child(name);line.add_child(value);thermal.add_child(line);return {name,value};});
    updates.push(()=>{const seen=new Set();const temps=service.state.temperatures.filter(s=>{
            if(/ucsi|acpi/i.test(s.chip)||seen.has(s.chip))return false;seen.add(s.chip);return true;}).slice(0,4);
        tempLabels.forEach((l,i)=>{const t=temps[i];l.name.text=t?({amdgpu:'Integrated GPU',k10temp:'Processor',coretemp:'Processor',nvme:'Storage',mt7921_phy0:'Wi-Fi'}[t.chip]??t.chip):i===0&&!temps.length?'No sensors exposed':'';
            l.value.text=t?`${t.value.toFixed(1)}°C`:'';});});
    const network=card(bottomWidth+12,y,bottomWidth,190);network.add_child(label('Network',14));const rates=label('Measuring…');network.add_child(rates);
    const plot=drawing(bottomWidth-32,80,(cr,w,h)=>{const data=service.history;if(data.length<2)return;const max=Math.max(1024,...data);
        ink(cr,palette.accent,0.15);cr.setLineWidth(1);cr.moveTo(0,h-1);cr.lineTo(w,h-1);cr.stroke();
        ink(cr,palette.accent);cr.setLineWidth(2);data.forEach((v,i)=>{const x=i/(data.length-1)*w,y=h-4-v/max*(h-8);if(i)cr.lineTo(x,y);else cr.moveTo(x,y);});cr.strokePreserve();
        cr.lineTo(w,h); cr.lineTo(0,h); cr.closePath();
        ink(cr,palette.accent,0.12); cr.fill();});
    network.add_child(plot);network.add_child(label('Live traffic · last 60 seconds',10));updates.push(()=>{const net=service.state.network;rates.text=net?.rx!==null&&net?.rx!==undefined?`↓ ${formatBytes(net.rx)}/s   ↑ ${formatBytes(net.tx)}/s`:'Measuring…';plot.queue_repaint();});
    const storage=card((bottomWidth+12)*2,y,bottomWidth,190);storage.add_child(label('Storage',14));const diskValue=label('Measuring…',28);storage.add_child(diskValue);const space = drawing(bottomWidth - 40, 14, (cr, width, height) => {
        const used = service.state.disk?.percent;
        if (!Number.isFinite(used)) return;
        const count = 36, step = width / count;
        for (let i = 0; i < count; i++) {
            ink(cr, palette.accent, i < Math.round(count * used / 100) ? 0.95 : 0.18);
            cr.rectangle(i * step, 1, step - 2, height - 2);
            cr.fill();
        }
    });
    space.y_expand = false;
    storage.add_child(space);
    const diskDetail=label('');storage.add_child(diskDetail);const uptime=label('');storage.add_child(uptime);
    updates.push(()=>{space.queue_repaint();const disk=service.state.disk;diskValue.text=disk?.percent!==null&&disk?.percent!==undefined?`${disk.percent.toFixed(0)}% used`:'Unavailable';diskDetail.text=disk?`${formatBytes(disk.total-disk.used)} available`:'Filesystem data not exposed';
        const seconds=service.state.uptime??0;uptime.text=`Up ${Math.floor(seconds/3600)}h ${Math.floor(seconds/60)%60}m`;});
    const frame=()=>{const now=GLib.get_monotonic_time()/1000;let running=false;
        for(const g of gauges){const d=g.display;if(d.target===null)continue;
            const t=owner._wallpaper.interface.get_boolean('enable-animations')?Math.min(1,(now-d.start)/420):1;
            d.value=d.from+(d.target-d.from)*(1-(1-t)**3);g.value.text=`${Math.round(d.value)}%`;g.circle.queue_repaint();if(t<1)running=true;}
        return running;};
    const update=()=>{if(dead || !service.active)return;for(const fn of updates)fn();if(frame()&&!animation)animation=GLib.timeout_add(GLib.PRIORITY_DEFAULT,16,()=>{
            if(dead||!service.active||!frame()){animation=null;return GLib.SOURCE_REMOVE;}return GLib.SOURCE_CONTINUE;});};
    canvas.connect('destroy',()=>{dead=true;if(animation)GLib.source_remove(animation);animation=null;});
    update();return {canvas,update};
}
