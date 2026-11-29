export function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function probeLanguageSupport(languagesObj) {
  const ctor = getSpeechRecognitionCtor();
  const hasRecognition = Boolean(ctor);
  const voices =
    typeof window !== 'undefined' && window.speechSynthesis
      ? window.speechSynthesis.getVoices()
      : [];

  const result = {};
  for (const [code, meta] of Object.entries(languagesObj || {})) {
    if (meta.stub) continue;
    const prefix = code.split('-')[0].toLowerCase();
    const hasVoice =
      voices.length === 0
        ? typeof window !== 'undefined' && 'speechSynthesis' in window
        : voices.some((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
    result[code] = {
      hasRecognition,
      hasVoice,
    };
  }
  return result;
}

export function speakText(text, ttsLang = 'hi-IN', rate = 1.0) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = ttsLang;
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const prefix = ttsLang.split('-')[0].toLowerCase();
    const match = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
    if (match) utter.voice = match;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore TTS errors in headless or unsupported browsers
  }
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function speakSequence(items, { onStep, onDone } = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !items?.length) {
    onDone?.();
    return () => {};
  }
  let cancelled = false;
  window.speechSynthesis.cancel();
  const voices = window.speechSynthesis.getVoices();

  const runNext = (idx) => {
    if (cancelled || idx >= items.length) {
      onStep?.(null);
      onDone?.();
      return;
    }
    const item = items[idx];
    onStep?.(item.code);
    const utter = new SpeechSynthesisUtterance(item.text);
    utter.lang = item.ttsLang || item.code;
    utter.rate = 0.95;
    const prefix = (item.ttsLang || item.code).split('-')[0].toLowerCase();
    const match = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
    if (match) utter.voice = match;

    let advanced = false;
    const next = () => {
      if (advanced) return;
      advanced = true;
      setTimeout(() => runNext(idx + 1), 250);
    };
    utter.onend = next;
    utter.onerror = next;
    window.speechSynthesis.speak(utter);
    // Safety fallback if browser speechSynthesis never fires onend
    setTimeout(next, 4500);
  };

  runNext(0);
  return () => {
    cancelled = true;
    stopSpeaking();
    onStep?.(null);
  };
}

export async function startVoiceCapture({ lang = 'hi-IN', onResult, onError }) {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    onError?.(new Error('SpeechRecognition not supported in this browser'));
    return null;
  }

  let stream = null;
  try {
    if (navigator.mediaDevices?.getUserMedia) {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    }
  } catch {
    // Continue even if getUserMedia prompt is skipped; SpeechRecognition handles its own mic
  }

  const rec = new Ctor();
  rec.lang = lang;
  rec.interimResults = false;
  rec.maxAlternatives = 3;

  rec.onresult = (event) => {
    const res = event.results?.[0];
    if (!res) return;
    const primary = res[0];
    const alternatives = [];
    for (let i = 0; i < res.length; i++) {
      if (res[i]?.transcript) alternatives.push(res[i].transcript);
    }
    onResult?.({
      transcript: primary?.transcript || '',
      confidence: typeof primary?.confidence === 'number' && primary.confidence > 0 ? primary.confidence : 0.85,
      alternatives,
    });
  };

  rec.onerror = (err) => {
    onError?.(err);
  };

  rec.onend = () => {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
  };

  rec.start();
  return () => {
    try {
      rec.stop();
    } catch {
      // ignore
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
  };
}
