// The Android shell provides the same event shape as browser recognition.
let androidSession;
let androidSequence = 0;
class AndroidRecognition {
    start() {
        this.id = ++androidSequence;
        androidSession = this;
        window.SndAndroid.startRecognition(this.id);
    }
    abort() {
        if (androidSession === this) androidSession = null;
        window.SndAndroid.abortRecognition(this.id);
    }
}
if (globalThis.window?.SndAndroid) {
    window.sndRecognitionEvent = (id, kind, data, final) => {
        const session = androidSession;
        if (session?.id !== id) return;
        if (kind === 'ready') session.onaudiostart?.();
        else if (kind === 'speechEnd') session.onspeechend?.();
        else if (kind === 'error') session.onerror?.({error:data});
        else if (kind === 'result') {
            data.isFinal = final;
            session.onresult?.({results:[data],resultIndex:0});
        }
    };
}
const constructor = () => window.SndAndroid ? AndroidRecognition : window.SpeechRecognition ?? window.webkitSpeechRecognition;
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

function readTranscript(text) {
    const normalized = text.normalize('NFC').toLocaleLowerCase('vi').trim();
    const tokens = normalized.match(/[+-]?[0-9]+(?:[.,][0-9]+)*|[\p{L}\p{M}]+|[^\s]/gu) ?? [];
    const candidates = [];
    let run = [];
    function flush() {
        if (!run.length) return;
        const raw = run.join('');
        candidates.push(raw.length === 3 && raw !== '000' ? raw : null);
        run = [];
    }
    for (const token of tokens) {
        const digit = digits.get(token) ?? (/^[0-9]$/.test(token) ? token : null);
        if (digit !== null) {
            run.push(digit);
            continue;
        }
        flush();
        const decimal = token.match(/^([0-9]{2})[,.]([0-9])$/);
        if (decimal) candidates.push(decimal[1]+decimal[2]);
        else if (/^[0-9]{3}$/.test(token)) candidates.push(token === '000' ? null : token);
        else if (/^[+-]?[0-9]/.test(token)) candidates.push(null);
    }
    flush();
    const valid = candidates.filter(Boolean);
    return { raw:candidates.length === 1 ? valid[0] ?? null : null,
        ambiguous:candidates.length > 1 && valid.length > 0 };
}

export function parseVoice(text) {
    return readTranscript(text).raw;
}

function recognitionCandidate(results) {
    const heard = results.map(result => readTranscript(result[0]?.transcript ?? ''));
    const valid = heard.filter(item => item.raw);
    if (heard.some(item => item.ambiguous) || valid.length > 1) return { ambiguous:true };
    if (valid.length !== 1) {
        const hasNumber = results.some(result => (result[0]?.transcript ?? '').normalize('NFC')
            .toLocaleLowerCase('vi').match(/[\p{L}\p{M}]+|[0-9]/gu)?.some(token => digits.has(token) || /^[0-9]$/.test(token)));
        return hasNumber ? null : { ignored:true };
    }
    const raw = valid[0].raw;
    const alternatives = Array.from(results.find((_, i) => heard[i].raw === raw));
    const conflicting = alternatives.slice(1).map(item => readTranscript(item.transcript));
    if (conflicting.some(item => item.ambiguous || (item.raw && item.raw !== raw))) return { ambiguous:true };
    const confidence = alternatives[0].confidence;
    const plain = /^(?:[0-9]{3}|[0-9]{2}[,.][0-9]|(?:[\p{L}\p{M}]+|[0-9])(?:\s+(?:[\p{L}\p{M}]+|[0-9])){2})[.!?]?$/u;
    const trusted = results.length === 1 && Number.isFinite(confidence) && confidence >= 0.99 &&
        confidence <= 1 &&
        alternatives.every(item => plain.test(item.transcript.trim()) && parseVoice(item.transcript) === raw);
    return { raw, trusted };
}

export function listen(local, { onResult, onStatus, onTranscript, onError, onTiming = () => {} }) {
    const C = constructor();
    if (!C) throw Error('Trình duyệt chưa hỗ trợ nhận dạng giọng nói.');
    const mic = new C();
    mic.lang = 'vi-VN';
    if ('processLocally' in mic) mic.processLocally = local;
    if (local && mic.processLocally !== true) throw Error('Không thể bật nhận dạng tại chỗ.');
    mic.continuous = false;
    mic.interimResults = true;
    mic.maxAlternatives = 3;
    // A soft hint only. Unsupported browsers continue without it.
    if (local && 'phrases' in mic && typeof window.SpeechRecognitionPhrase === 'function') {
        try { mic.phrases = [...digits.keys()].map(word => new window.SpeechRecognitionPhrase(word, 1)); } catch {}
    }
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
    mic.onaudiostart = () => { if (!ended) {onTiming('audio');onStatus('Mic đang nghe');} };
    mic.onaudioend = () => { if (!ended) onStatus('Đang xử lý…'); };
    mic.onspeechend = () => {
        if (ended) return;
        onTiming('speechEnd');onStatus('Đang xử lý…');
        try { mic.stop?.(); } catch {}
    };
    mic.onresult = event => {
        if (ended) return;
        const results = Array.from(event.results);
        const transcript = results.map(item => item[0]?.transcript ?? '').join(' ');
        const candidate = recognitionCandidate(results);
        const final = results.length > 0 && results.every(item => item.isFinal);
        if (final) onTiming('final');
        else if (results.length) onTiming('interim');
        onTranscript(transcript, candidate?.raw ?? null);
        if (final) finish(onResult, candidate);
    };
    mic.onerror = event => {
        if (event.error === 'phrases-not-supported' && mic.phrases?.length) {
            try { mic.phrases = []; mic.start(); return; } catch {}
        }
        finish(onError, event.error);
    };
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
