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

export function focusCountdown(end,left,minutes,now,previous={}) {
    const state={...previous},total=Math.max(60,minutes*60);
    const clock=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
    if(end>now){state.lastEnd=end;state.completedUntil=0;const remaining=Math.max(0,Math.ceil(end-now));
        return {state,kind:'running',title:`Focus · ${clock(remaining)}`,progress:Math.max(0,Math.min(1,1-remaining/total))};}
    const completed=end>0?end:left===0?state.lastEnd:null;
    if(completed&&completed!==state.completedFor){state.completedFor=completed;state.completedUntil=completed+10;}
    if(!end&&left>=total){state.lastEnd=null;state.completedUntil=0;}
    if((state.completedUntil??0)>now)return {state,kind:'complete',title:'Focus complete ✦',progress:1};
    if(!end&&left>0&&left<total&&state.lastEnd)return {state,kind:'paused',title:`Focus paused · ${clock(left)}`,progress:1-left/total};
    return {state,kind:'idle',title:'',progress:null};
}

// A missed reminder should never obscure an imminent one.
export function nextReminder(reminders, now) {
    const upcoming = reminders.find(item => item.due >= now);
    const recent = reminders.filter(item => item.due < now && item.due >= now - 900).at(-1);
    if (upcoming && upcoming.due - now <= 300) return upcoming;
    if (recent && now - recent.due <= 300) return recent;
    return upcoming ?? recent ?? null;
}

// Only an explicit duration and title produce a writeable reminder.
export function parseQuickReminder(input) {
    const match = input.trim().match(/^remind(?: me)?(?: in)?\s+(\d{1,4})\s*(m|mins?|minutes?|h|hours?)\s+(.+)$/i);
    if (!match) return null;
    const minutes = Number(match[1]) * (/^h/i.test(match[2]) ? 60 : 1);
    const title = match[3].trim();
    return minutes >= 1 && minutes <= 1440 && title && title.length <= 120 ? {minutes, title} : null;
}

export function toggleFocus(settings) {
    const now = Math.floor(Date.now() / 1000);
    const end = Number(settings.get_int64('focus-end'));
    if (end > now) {
        settings.set_int('focus-left', end - now);
        settings.set_int64('focus-end', 0);
    } else {
        const remaining = end ? 0 : settings.get_int('focus-left');
        settings.set_int64('focus-end', now + (remaining || settings.get_int('focus-minutes') * 60));
    }
}
