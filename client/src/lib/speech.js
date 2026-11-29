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

let activeAudio = null;

function speakViaBrowser(text, ttsLang = 'hi-IN', rate = 1.0, onDone) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) {
    onDone?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = ttsLang;
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const prefix = ttsLang.split('-')[0].toLowerCase();
    const match = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
    if (match) utter.voice = match;
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      onDone?.();
    };
    utter.onend = done;
    utter.onerror = done;
    window.speechSynthesis.speak(utter);
    setTimeout(done, 4500);
  } catch {
    onDone?.();
  }
}

export function stopSpeaking() {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.src = '';
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function speakText(text, ttsLang = 'hi-IN', rate = 1.0, onDone) {
  if (typeof window === 'undefined' || !text) {
    onDone?.();
    return;
  }
  stopSpeaking();
  try {
    const audio = new Audio(`/api/tts?lang=${encodeURIComponent(ttsLang)}&text=${encodeURIComponent(text)}`);
    audio.playbackRate = rate;
    activeAudio = audio;
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      onDone?.();
    };
    audio.onended = done;
    audio.onerror = () => speakViaBrowser(text, ttsLang, rate, done);
    audio.play().catch(() => speakViaBrowser(text, ttsLang, rate, done));
  } catch {
    speakViaBrowser(text, ttsLang, rate, onDone);
  }
}

export function speakSequence(items, { onStep, onDone } = {}) {
  if (typeof window === 'undefined' || !items?.length) {
    onDone?.();
    return () => {};
  }
  let cancelled = false;
  stopSpeaking();

  const runNext = (idx) => {
    if (cancelled || idx >= items.length) {
      onStep?.(null);
      onDone?.();
      return;
    }
    const item = items[idx];
    onStep?.(item.code);
    speakText(item.text, item.ttsLang || item.code, 0.95, () => {
      if (!cancelled) {
        setTimeout(() => runNext(idx + 1), 220);
      }
    });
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

export async function startWhisperCapture({ lang = 'hi-IN', onResult, onError }) {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    onError?.(new Error('Audio recording not supported'));
    return null;
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch (err) {
    onError?.(err);
    return null;
  }

  const mimeType = MediaRecorder.isTypeSupported('audio/webm')
    ? 'audio/webm'
    : MediaRecorder.isTypeSupported('audio/mp4')
      ? 'audio/mp4'
      : '';
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  recorder.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    try {
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const arrayBuf = await blob.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const audioBase64 = btoa(binary);

      const res = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64, mimeType: blob.type || 'audio/webm', language: lang }),
      });
      const data = await res.json();
      if (data.ok && data.transcript) {
        onResult?.({
          transcript: data.transcript,
          confidence: data.confidence || 0.9,
          alternatives: [data.transcript],
        });
      } else {
        onError?.(new Error(data.error || 'Transcription failed'));
      }
    } catch (err) {
      onError?.(err);
    }
  };

  recorder.start();
  return () => {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  };
}
