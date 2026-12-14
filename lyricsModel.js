// SPDX-License-Identifier: GPL-3.0-or-later
export function spotifyTrack(state) {
    return Boolean(state && /spotify/i.test(`${state.name} ${state.identity}`));
}

export function parseLrc(value) {
    const lines = [];
    let offset = 0;
    for (const line of String(value ?? '').split('\n')) {
        const match = line.match(/^\[offset:([+-]?\d+)\]/i); if (match) offset = Number(match[1]) / 1000;
        const times = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
        const text = line.replace(/\[[^\]]*\]/g, '').trim();
        for (const time of times) lines.push({time: Number(time[1]) * 60 + Number(time[2]), text});
    }
    return lines.map(line => ({...line, time: Math.max(0, line.time - offset)})).sort((a, b) => a.time - b.time);
}

export function lyricAt(lines, seconds) {
    let low = 0, high = lines.length - 1, index = -1;
    while (low <= high) {const mid = (low + high) >> 1;
        if (lines[mid].time <= seconds) {index = mid; low = mid + 1;} else high = mid - 1;}
    return {index, current: index >= 0 ? lines[index].text : '', next: lines[index + 1]?.text ?? ''};
}
