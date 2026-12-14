// SPDX-License-Identifier: GPL-3.0-or-later
export function readReminders(value) {
    let raw;try{raw=JSON.parse(value);}catch{return [];}
    if(!Array.isArray(raw))return [];
    return raw.filter(r=>r&&typeof r.id==='string'&&r.id.trim()&&typeof r.title==='string'&&r.title.trim()&&Number.isFinite(r.due)&&r.due>0&&r.due<253402214400)
        .slice(0,50).map(r=>({id:r.id.slice(0,80),title:r.title.trim().slice(0,120),due:Math.floor(r.due)})).sort((a,b)=>a.due-b.due);
}

export function reminderTime(date,time) {
    const d=String(date).match(/^(\d{4})-(\d{2})-(\d{2})$/),t=String(time).match(/^(\d{2}):(\d{2})$/);
    if(!d||!t)return null;
    const [year,month,day]=d.slice(1).map(Number),[hour,minute]=t.slice(1).map(Number);
    const value=new Date(year,month-1,day,hour,minute,0,0);
    return value.getFullYear()===year&&value.getMonth()===month-1&&value.getDate()===day&&value.getHours()===hour&&value.getMinutes()===minute?value.getTime()/1000:null;
}

export function nextReminder(reminders,now) {
    return reminders.filter(r=>r.due>=now-900).sort((a,b)=>a.due-b.due)[0]??null;
}

export function focusCountdown(end,left,minutes,now,previous={}) {
    const state={...previous},total=Math.max(60,minutes*60);
    const clock=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
    if(end>now){state.lastEnd=end;state.completedUntil=0;const remaining=Math.max(0,Math.ceil(end-now));
        return {state,kind:'running',title:`Focus · ${clock(remaining)}`,progress:Math.max(0,Math.min(1,1-remaining/total))};}
    const completed=end>0?end:left===0?state.lastEnd:null;
    if(completed&&completed!==state.completedFor){state.completedFor=completed;state.completedUntil=now+10;}
    if(!end&&left>=total){state.lastEnd=null;state.completedUntil=0;}
    if((state.completedUntil??0)>now)return {state,kind:'complete',title:'Focus complete ✦',progress:1};
    if(!end&&left>0&&left<total&&state.lastEnd)return {state,kind:'paused',title:`Focus paused · ${clock(left)}`,progress:1-left/total};
    return {state,kind:'idle',title:'',progress:null};
}
