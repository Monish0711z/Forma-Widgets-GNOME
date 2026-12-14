// SPDX-License-Identifier: GPL-3.0-or-later
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {cpuSnapshot,cpuUsage,memorySnapshot,networkSnapshot,nvidiaSnapshot} from './metricsModel.js';

const read = path => {try {const [,bytes]=GLib.file_get_contents(path);return new TextDecoder().decode(bytes).trim();}catch{return null;}};
const number = path => {const value=read(path);return value!==null&&value!==''&&Number.isFinite(Number(value))?Number(value):null;};
const children = path => {const result=[];try {const dir=Gio.File.new_for_path(path).enumerate_children('standard::name',Gio.FileQueryInfoFlags.NONE,null);
    let info;while((info=dir.next_file(null)))result.push(info.get_name());dir.close(null);}catch{}return result;};

export class PerformanceService {
    constructor(changed) {
        this.changed=changed;this.active=false;this.state={cpu:null,memory:null,network:null,disk:null,temperatures:[],gpus:[]};
        this.history=[];this.lastGpu=0;this.lastDisk=0;this.sensors=[];
        for(const name of children('/sys/class/hwmon')) {
            const root=`/sys/class/hwmon/${name}`, chip=read(`${root}/name`)??name;
            for(const file of children(root).filter(f=>/^temp\d+_input$/.test(f))) {
                const label=read(`${root}/${file.replace('_input','_label')}`)??chip;
                this.sensors.push({path:`${root}/${file}`,chip,label});
            }
        }
        this.gpus=children('/sys/class/drm').filter(name=>/^card\d+$/.test(name)).sort().map(card=>{
            const path=`/sys/class/drm/${card}/device`, vendor=read(`${path}/vendor`);
            if(!vendor)return null;
            const vram=number(`${path}/mem_info_vram_total`);
            const integrated=vendor==='0x8086'&&!vram || vendor==='0x1002'&&vram!==null&&vram<=1073741824;
            const maker={'0x1002':'AMD','0x8086':'Intel','0x10de':'NVIDIA'}[vendor]??'Graphics';
            const hwmon=children(`${path}/hwmon`)[0];
            let pci=null;try{pci=GLib.path_get_basename(GLib.file_read_link(path));}catch{}
            return {path,pci,vendor,integrated,name:`${integrated?'iGPU · ':''}${maker}`,hwmon:hwmon?`${path}/hwmon/${hwmon}`:null,
                usage:null,temperature:null,memoryUsed:null,memoryTotal:vram,status:'Waiting for driver'};
        }).filter(Boolean);
        this.state.gpus=this.gpus;
        this.nvidia=GLib.find_program_in_path('nvidia-smi');
        this.timer=GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,2,()=>{if(this.active)this.sample();return GLib.SOURCE_CONTINUE;});
    }

    setActive(active) {const changed=active!==this.active;this.active=active;if(active&&changed)this.sample();}

    sample() {
        if(!this.changed)return;
        const stat=read('/proc/stat'),memory=read('/proc/meminfo');
        const snapshots=stat?cpuSnapshot(stat):[];
        const usage=snapshots.map((current,i)=>cpuUsage(this.previousCpu?.[i],current));this.previousCpu=snapshots;
        const cpuTemperature=this.sensors.filter(s=>/k10temp|coretemp|zenpower/i.test(s.chip))
            .map(s=>number(s.path)).filter(n=>n!==null&&n>0).map(n=>n/1000);
        const cpuName=read('/proc/cpuinfo')?.match(/model name\s*:\s*(.+)/)?.[1]??'Processor';
        this.state.cpu={name:cpuName,usage:usage[0]??null,cores:usage.slice(1),temperature:cpuTemperature.length?Math.max(...cpuTemperature):null,
            load:(read('/proc/loadavg')??'').split(' ').slice(0,3),threads:Math.max(0,snapshots.length-1)};
        this.state.memory=memory?memorySnapshot(memory):null;
        const now=GLib.get_monotonic_time()/1e6,net=networkSnapshot(read('/proc/net/dev')??'');
        const dt=this.previousNet?now-this.previousNet.time:0;
        this.state.network={rx:dt?Math.max(0,(net.rx-this.previousNet.rx)/dt):null,tx:dt?Math.max(0,(net.tx-this.previousNet.tx)/dt):null};
        this.previousNet={...net,time:now};
        if(this.state.network.rx!==null){this.history.push(this.state.network.rx+this.state.network.tx);if(this.history.length>30)this.history.shift();}
        this.state.uptime=number('/proc/uptime')??Number((read('/proc/uptime')??'0').split(' ')[0]);
        this.state.temperatures=this.sensors.map(sensor=>({...sensor,value:number(sensor.path)}))
            .filter(s=>s.value!==null&&s.value>0&&s.value<150000).map(s=>({...s,value:s.value/1000}));
        for(const gpu of this.gpus) {
            if(gpu.vendor==='0x10de')continue;
            const sleeping=read(`${gpu.path}/power/runtime_status`)==='suspended';
            gpu.usage=sleeping?null:number(`${gpu.path}/gpu_busy_percent`);
            gpu.temperature=sleeping||!gpu.hwmon?null:number(`${gpu.hwmon}/temp1_input`);
            if(gpu.temperature!==null)gpu.temperature/=1000;
            gpu.memoryUsed=sleeping?null:number(`${gpu.path}/mem_info_vram_used`);
            gpu.memoryTotal=number(`${gpu.path}/mem_info_vram_total`);
            gpu.status=sleeping?'Asleep':gpu.usage===null?'Usage not exposed by driver':'Live';
        }
        if(now-this.lastDisk>15&&!this.diskReading){this.lastDisk=now;this.diskReading=true;
            Gio.File.new_for_path('/').query_filesystem_info_async('filesystem::size,filesystem::free',GLib.PRIORITY_DEFAULT,null,(_file,result)=>{
                this.diskReading=false;if(!this.changed)return;
                try{const info=_file.query_filesystem_info_finish(result),total=info.get_attribute_uint64('filesystem::size'),free=info.get_attribute_uint64('filesystem::free');
                    this.state.disk={total,used:total-free,percent:total?100*(total-free)/total:null};this.changed();}catch{}
            });}
        if(now-this.lastGpu>10&&!this.process)this.sampleNvidia(now);
        this.changed();
    }

    async sampleNvidia(now) {
        this.lastGpu=now;
        const devices=this.gpus.filter(gpu=>gpu.vendor==='0x10de');if(!devices.length)return;
        const awake=devices.filter(gpu=>read(`${gpu.path}/power/runtime_status`)!=='suspended');
        for(const gpu of devices)if(!awake.includes(gpu)){Object.assign(gpu,{status:'Asleep',usage:null,temperature:null,memoryUsed:null,power:null});}
        if(!awake.length)return;
        if(!this.nvidia){for(const gpu of awake)gpu.status='nvidia-smi not installed';return;}
        const cancel=new Gio.Cancellable();this.gpuCancel=cancel;
        let process;
        try {
            const args=[this.nvidia,'--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw','--format=csv,noheader,nounits'];
            if(awake.every(gpu=>gpu.pci))args.push(`--id=${awake.map(gpu=>gpu.pci).join(',')}`);
            process=Gio.Subprocess.new(args,
                Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_PIPE);
            this.process=process;
            this.gpuTimeout=GLib.timeout_add(GLib.PRIORITY_DEFAULT,2500,()=>{this.gpuTimeout=null;cancel.cancel();process.force_exit();return GLib.SOURCE_REMOVE;});
            const [,output]=await new Promise((resolve,reject)=>process.communicate_utf8_async(null,cancel,(_p,result)=>{
                try{resolve(_p.communicate_utf8_finish(result));}catch(e){reject(e);}}));
            if(!this.changed)return;
            if(!process.get_successful())throw new Error('Driver unavailable');
            const rows=nvidiaSnapshot(output);
            awake.forEach((gpu,index)=>{const data=rows[index];if(data)Object.assign(gpu,data,{status:'Live'});});
        }catch {if(this.changed){for(const gpu of awake)Object.assign(gpu,{status:'Driver metrics unavailable',usage:null,temperature:null,memoryUsed:null,power:null});this.lastGpu=now+50;}}
        finally {if(this.gpuTimeout)GLib.source_remove(this.gpuTimeout);this.gpuTimeout=null;this.process=null;if(this.changed)this.changed();}
    }

    destroy() {this.changed=null;this.active=false;if(this.timer)GLib.source_remove(this.timer);
        this.gpuCancel?.cancel();this.process?.force_exit();if(this.gpuTimeout)GLib.source_remove(this.gpuTimeout);this.gpuTimeout=null;}
}
