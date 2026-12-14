// SPDX-License-Identifier: GPL-3.0-or-later
export function cpuSnapshot(text) {
    return text.split('\n').filter(line => /^cpu\d*\s/.test(line)).map(line => {
        const [name, ...values] = line.trim().split(/\s+/); const n = values.slice(0, 8).map(Number);
        return {name, total: n.reduce((a,b)=>a+b,0), idle: n[3]+n[4]};
    });
}
export function cpuUsage(previous, current) {
    if (!previous || current.total <= previous.total) return null;
    return Math.max(0, Math.min(100, 100*(1-(current.idle-previous.idle)/(current.total-previous.total))));
}
export function memorySnapshot(text) {
    const value = key => Number(text.match(new RegExp(`^${key}:\\s+(\\d+)`, 'm'))?.[1] ?? 0)*1024;
    const total = value('MemTotal'), available = value('MemAvailable'), swap = value('SwapTotal');
    return {total, used: total-available, percent: total ? 100*(total-available)/total : null,
        swap, swapUsed: swap-value('SwapFree')};
}
export function networkSnapshot(text) {
    let rx=0,tx=0;
    for(const line of text.split('\n')) {const match=line.match(/^\s*([^:]+):\s*(.*)$/);if(!match||match[1]==='lo')continue;
        const values=match[2].trim().split(/\s+/).map(Number);rx+=values[0]||0;tx+=values[8]||0;}
    return {rx,tx};
}
export function nvidiaSnapshot(text) {
    const number = value => value.trim() !== '' && Number.isFinite(Number(value.trim())) ? Number(value.trim()) : null;
    return text.trim().split('\n').filter(Boolean).map(line => {const [name,usage,temp,used,total,power]=line.split(',');
        return {name:name.trim(),usage:number(usage??''),temperature:number(temp??''),
            memoryUsed:number(used??'')===null?null:number(used)*1048576,
            memoryTotal:number(total??'')===null?null:number(total)*1048576,power:number(power??'')};});
}
export function formatBytes(value) {
    if(!Number.isFinite(value))return '—';
    const unit=value>=1073741824?'GiB':value>=1048576?'MiB':value>=1024?'KiB':'B';
    const divisor={GiB:1073741824,MiB:1048576,KiB:1024,B:1}[unit];return `${(value/divisor).toFixed(unit==='B'?0:1)} ${unit}`;
}
