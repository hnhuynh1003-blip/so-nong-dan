const constructor = () => window.SpeechRecognition ?? window.webkitSpeechRecognition;
const vietnamese = { langs: ['vi-VN'], processLocally: true, quality: 'dictation' };
const digits = new Map(Object.entries({
    không:'0', một:'1', hai:'2', ba:'3', bốn:'4', năm:'5', sáu:'6', bảy:'7', tám:'8', chín:'9'
}));

export function voiceSupported() { return !!constructor(); }

export async function localVoiceStatus() {
    try {
        const C = constructor();
        if (!C?.available || !('processLocally' in new C())) return 'unavailable';
        return await C.available(vietnamese);
    } catch {
        return 'unavailable';
    }
}

export async function installLocalVoice() {
    const C = constructor();
    if (!C?.install || !await C.install(vietnamese)) return 'unavailable';
    return localVoiceStatus();
}

export function parseVoice(text) {
    const normalized = text.normalize('NFC').toLocaleLowerCase('vi').trim().replace(/[.!?]$/u, '');
    const decimal = normalized.match(/^([0-9]{2})[,.]([0-9])(?:\s*(?:kg|ki lô gam))?$/u);
    const raw = decimal ? decimal[1]+decimal[2] : /^[0-9]{3}$/.test(normalized) ? normalized :
        normalized.split(/(?:\s+|[,;]\s*)/u).map(word => digits.get(word) ?? (/^[0-9]$/.test(word) ? word : '?')).join('');
    return /^[0-9]{3}$/.test(raw) && raw !== '000' ? raw : null;
}

export function voiceCandidate(result) {
    const alternatives = Array.from(result);
    const best = alternatives[0];
    const raw = parseVoice(best?.transcript ?? '');
    if (!raw) return null;
    const confidence = best.confidence;
    // A browser score is a filter, not a measured probability of a correct bag.
    const trusted = Number.isFinite(confidence) && confidence >= 0.99 && confidence <= 1 &&
        alternatives.length > 1 && alternatives.every(item => parseVoice(item.transcript) === raw);
    return { raw, trusted };
}

export function listen(local, { onResult, onStatus, onTranscript, onError }) {
    const C = constructor();
    if (!C) throw Error('Trình duyệt chưa hỗ trợ nhận dạng giọng nói.');
    const mic = new C();
    mic.lang = 'vi-VN';
    if ('processLocally' in mic) mic.processLocally = local;
    if (local && mic.processLocally !== true) throw Error('Không thể bật nhận dạng tại chỗ.');
    mic.continuous = false;
    mic.interimResults = true;
    mic.maxAlternatives = 3;
    let ended = false;
    function stop() {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        mic.onstart = mic.onaudiostart = mic.onspeechend = mic.onaudioend = mic.onend = mic.onerror = mic.onresult = null;
        try { mic.abort(); } catch {}
    }
    function finish(callback, value) {
        if (ended) return;
        stop();
        callback(value);
    }
    const timer = setTimeout(() => finish(onError, 'timeout'), 15000);
    mic.onaudiostart = () => { if (!ended) onStatus('Mic đang nghe'); };
    mic.onspeechend = mic.onaudioend = () => { if (!ended) onStatus('Đang xử lý…'); };
    mic.onresult = event => {
        if (ended) return;
        const results = Array.from(event.results);
        const transcript = results.map(item => item[0]?.transcript ?? '').join(' ');
        onTranscript(transcript);
        if (results.length && results.every(item => item.isFinal)) {
            const candidate = results.length === 1 ? voiceCandidate(results[0]) : null;
            const raw = parseVoice(transcript);
            finish(onResult, candidate ?? (raw ? { raw, trusted:false } : null));
        }
    };
    mic.onerror = event => finish(onError, event.error);
    mic.onend = () => finish(onError, 'no-speech');
    try { mic.start(); } catch (error) { stop(); throw error; }
    return stop;
}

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
