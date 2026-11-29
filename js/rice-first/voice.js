const get = () => { const w = window; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
export async function voiceAvailable() { const C = get(); if (!C?.available)
    return false; try {
    const r = new C();
    if (!('processLocally' in r))
        return false;
    r.processLocally = true;
    return r.processLocally === true && await C.available({ langs: ['vi-VN'], processLocally: true, quality: 'dictation' }) === 'available';
}
catch {
    return false;
} }
/** Deliberately narrow grammar: explicit three digits or spoken digit tokens. Never infer a missing digit. All results require confirmation. */
export function parseVoice(text) { const words = { 'không': '0', 'một': '1', 'hai': '2', 'ba': '3', 'bốn': '4', 'năm': '5', 'sáu': '6', 'bảy': '7', 'tám': '8', 'chín': '9' }; const tokens = text.normalize('NFC').toLocaleLowerCase('vi').trim().split(/[\s,;]+/); const out = []; let partial = ''; for (const t of tokens) {
    if (/^[0-9]{3}$/.test(t) && partial === '') {
        out.push(t);
        continue;
    }
    const d = words[t] ?? (/^[0-9]$/.test(t) ? t : undefined);
    if (d === undefined)
        return null;
    partial += d;
    if (partial.length === 3) {
        out.push(partial);
        partial = '';
    }
} return partial || out.length === 0 || out.length > 25 || out.includes('000') ? null : out; }
export async function listen(onText, onError) { if (!await voiceAvailable())
    throw Error('VOICE_OFFLINE_UNAVAILABLE'); const C = get(); const r = new C(); r.lang = 'vi-VN'; r.processLocally = true; if (!r.processLocally)
    throw Error('VOICE_OFFLINE_UNAVAILABLE'); r.continuous = false; r.interimResults = false; r.maxAlternatives = 1; let ended = false; const finish = (fn) => { if (ended)
    return; ended = true; clearTimeout(timer); fn(); }; const timer = setTimeout(() => { r.abort(); finish(() => onError('Hết thời gian nghe')); }, 15000); r.onresult = e => { const results = Array.from(e.results).filter(x => x.isFinal); if (results.length)
    finish(() => { onText(results.map(x => x[0]?.transcript ?? '').join(' ')); r.abort(); }); }; r.onerror = e => finish(() => onError(e.error)); r.onend = () => finish(() => onError('Không nhận được số cân')); try {
    r.start();
}
catch (e) {
    clearTimeout(timer);
    throw e;
} return () => { ended = true; clearTimeout(timer); r.abort(); }; }
let audio = null;
export function armSound() { try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => { });
}
catch { } }
export function savedSound() { try {
    if (audio?.state !== 'running')
        return;
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880;
    g.gain.value = .06;
    o.connect(g);
    g.connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + .09);
}
catch { } }
