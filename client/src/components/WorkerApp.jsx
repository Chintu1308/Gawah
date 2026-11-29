import React, { useEffect, useState, useRef } from 'react';
import {
  PhoneCall,
  PhoneIncoming,
  Fingerprint,
  RotateCcw,
  Turtle,
  Check,
  X,
  Grid,
  FileText,
  Calendar,
  Wallet,
  History,
  WifiOff,
  Volume2,
  VolumeX,
  Globe,
  Square,
  ChevronRight,
} from 'lucide-react';
import Keypad from './Keypad.jsx';
import {
  probeLanguageSupport,
  speakText,
  speakSequence,
  stopSpeaking,
  startVoiceCapture,
  startWhisperCapture,
} from '../lib/speech.js';
import { getUiStrings } from '../lib/uiStrings.js';

const LANGUAGE_GREETINGS = {
  'en-IN': {
    nativeTitle: 'English',
    sub: 'English (India)',
    sample: 'For English, tap here.',
    badge: 'EN',
  },
  'hi-IN': {
    nativeTitle: 'हिन्दी',
    sub: 'Hindi',
    sample: 'हिन्दी के लिए यहाँ दबाएँ।',
    badge: 'हि',
  },
  'bn-IN': {
    nativeTitle: 'বাংলা',
    sub: 'Bengali',
    sample: 'বাংলার জন্য এখানে টিপুন।',
    badge: 'বা',
  },
  'or-IN': {
    nativeTitle: 'ଓଡ଼ିଆ',
    sub: 'Odia',
    sample: 'ଓଡ଼ିଆ ପାଇଁ ଏଠାରେ ଦବାନ୍ତୁ।',
    badge: 'ଓ',
  },
  'te-IN': {
    nativeTitle: 'తెలుగు',
    sub: 'Telugu',
    sample: 'తెలుగు కోసం ఇక్కడ నొక్కండి.',
    badge: 'తె',
  },
  'ta-IN': {
    nativeTitle: 'தமிழ்',
    sub: 'Tamil',
    sample: 'தமிழுக்கு இங்கே அழுத்தவும்.',
    badge: 'த',
  },
  'ml-IN': {
    nativeTitle: 'മലയാളം',
    sub: 'Malayalam',
    sample: 'മലയാളത്തിനായി ഇവിടെ അമർത്തുക.',
    badge: 'മ',
  },
  'kn-IN': {
    nativeTitle: 'ಕನ್ನಡ',
    sub: 'Kannada',
    sample: 'ಕನ್ನಡಕ್ಕಾಗಿ ಇಲ್ಲಿ ಒತ್ತಿರಿ.',
    badge: 'ಕ',
  },
  'mr-IN': {
    nativeTitle: 'मराठी',
    sub: 'Marathi',
    sample: 'मराठीसाठी येथे दाबा.',
    badge: 'म',
  },
  'gu-IN': {
    nativeTitle: 'ગુજરાતી',
    sub: 'Gujarati',
    sample: 'ગુજરાતી માટે અહીં દબાવો.',
    badge: 'ગુ',
  },
  'pa-IN': {
    nativeTitle: 'ਪੰਜਾਬੀ',
    sub: 'Punjabi',
    sample: 'ਪੰਜਾਬੀ ਲਈ ਇੱਥੇ ਦਬਾਓ।',
    badge: 'ਪੰ',
  },
};

export default function WorkerApp({
  languages,
  languageChosen,
  onChooseLanguage,
  onResetLanguage,
  callState, // 'landing' | 'ringing' | 'active'
  onStartMissedCall,
  reply,
  summary,
  record,
  offlineMode,
  queuedCount,
  selectedLang,
  onSendTurn,
  onDownloadStatement,
  statementMeta,
  guidedCaption,
}) {
  const [tab, setTab] = useState('today'); // 'today' | 'days' | 'week' | 'record'
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState('');
  const [showKeypad, setShowKeypad] = useState(false);
  const [ttsRate, setTtsRate] = useState(1.0);
  const [langSupport, setLangSupport] = useState({});
  const [playingLangCode, setPlayingLangCode] = useState(null);
  const [playingAll, setPlayingAll] = useState(false);
  const [whisperAvailable, setWhisperAvailable] = useState(false);
  const stopCaptureRef = useRef(null);
  const stopSeqRef = useRef(null);
  const micPressTimeRef = useRef(0);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setWhisperAvailable(Boolean(d?.keysConfigured?.groq || d?.keysConfigured?.openai)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const updateProbe = () => {
      setLangSupport(probeLanguageSupport(languages));
    };
    updateProbe();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = updateProbe;
    }
  }, [languages]);

  useEffect(() => {
    return () => {
      stopSeqRef.current?.();
      stopSpeaking();
    };
  }, []);

  const support = langSupport[selectedLang] || { hasRecognition: true, hasVoice: true };
  const effectiveHasVoice = !offlineMode || support.hasVoice;
  const effectiveHasRecognition = whisperAvailable || support.hasRecognition;
  const ui = getUiStrings(selectedLang);

  useEffect(() => {
    if (!languageChosen) return;
    if (reply?.openKeypad) setShowKeypad(true);
    if (reply?.ttsRate) setTtsRate(reply.ttsRate);
    const langMeta = languages[selectedLang];
    if (reply?.say && effectiveHasVoice) {
      speakText(reply.say, langMeta?.ttsLang || selectedLang, reply.ttsRate || ttsRate);
    }
  }, [reply, languageChosen]);
  // Order neutrally (never bias Hindi first)
  const orderedCodes = [
    'en-IN', 'hi-IN', 'bn-IN', 'or-IN',
    'te-IN', 'ta-IN', 'ml-IN', 'kn-IN',
    'mr-IN', 'gu-IN', 'pa-IN',
  ];
  const langEntries = orderedCodes
    .map((c) => languages?.[c])
    .filter((l) => l && !l.stub);

  const handlePlayAllLanguages = () => {
    if (playingAll) {
      stopSeqRef.current?.();
      setPlayingAll(false);
      setPlayingLangCode(null);
      return;
    }
    const items = langEntries.map((l) => ({
      code: l.code,
      ttsLang: l.ttsLang,
      text: LANGUAGE_GREETINGS[l.code]?.sample || l.displayName,
    }));
    setPlayingAll(true);
    stopSeqRef.current = speakSequence(items, {
      onStep: (code) => setPlayingLangCode(code),
      onDone: () => {
        setPlayingAll(false);
        setPlayingLangCode(null);
      },
    });
  };

  const handlePlaySingleLanguage = (e, l) => {
    e.stopPropagation();
    stopSeqRef.current?.();
    setPlayingAll(false);
    setPlayingLangCode(l.code);
    speakText(LANGUAGE_GREETINGS[l.code]?.sample || l.displayName, l.ttsLang, 0.95);
    setTimeout(() => setPlayingLangCode((cur) => (cur === l.code ? null : cur)), 2500);
  };

  const handleSelectLanguageCard = (code) => {
    stopSeqRef.current?.();
    stopSpeaking();
    setPlayingAll(false);
    setPlayingLangCode(null);
    onChooseLanguage(code);
  };

  const handleMicDown = async (e) => {
    e?.preventDefault?.();
    if (transcribing) return;
    // If already listening (tap-to-stop mode), stop now
    if (listening) {
      if (stopCaptureRef.current) {
        if (whisperAvailable) setTranscribing(true);
        stopCaptureRef.current();
        stopCaptureRef.current = null;
      }
      setListening(false);
      return;
    }
    if (!whisperAvailable && !support.hasRecognition) return;
    setMicError('');
    micPressTimeRef.current = Date.now();
    setListening(true);
    const captureFn = whisperAvailable ? startWhisperCapture : startVoiceCapture;
    stopCaptureRef.current = await captureFn({
      lang: languages[selectedLang]?.recognitionLang || selectedLang,
      onResult: ({ transcript, confidence, alternatives }) => {
        setListening(false);
        setTranscribing(false);
        setMicError('');
        onSendTurn({ text: transcript, confidence, alternatives, source: 'voice' });
      },
      onError: (err) => {
        setListening(false);
        setTranscribing(false);
        setMicError(err?.message || 'Mic error — try again or use Keypad');
      },
    });
  };

  const handleMicUp = () => {
    // If user held the button (> 500ms), stop on release (push-to-talk); if quick tap, stay listening until next tap!
    const heldMs = Date.now() - micPressTimeRef.current;
    if (listening && heldMs > 500 && stopCaptureRef.current) {
      if (whisperAvailable) setTranscribing(true);
      stopCaptureRef.current();
      stopCaptureRef.current = null;
      setListening(false);
    }
  };

  const handleRepeat = () => {
    if (reply?.say && effectiveHasVoice) {
      speakText(reply.say, languages[selectedLang]?.ttsLang || selectedLang, ttsRate);
    }
    onSendTurn({ text: 'phir se', source: 'text' });
  };

  const handleSlower = () => {
    const nextRate = 0.7;
    setTtsRate(nextRate);
    if (reply?.say && effectiveHasVoice) {
      speakText(reply.say, languages[selectedLang]?.ttsLang || selectedLang, nextRate);
    }
    onSendTurn({ text: 'dheere boliye', source: 'text' });
  };

  return (
    <div className="w-full max-w-[360px] mx-auto bg-white rounded-[32px] shadow-2xl border border-stone-200/90 overflow-hidden flex flex-col min-h-[650px]">
      {/* Neutral Top Bar before language chosen; localized after */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-800 to-amber-900 text-white px-4 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-amber-500 text-stone-950 flex items-center justify-center font-black text-base shadow-inner">
            G
          </div>
          <div>
            <div className="font-extrabold text-sm tracking-wide leading-tight">
              GAWAH
            </div>
            <div className="text-[11px] text-stone-300">
              {!languageChosen
                ? 'Choose your language'
                : summary?.worker
                  ? summary.worker.name
                  : languages[selectedLang]?.displayName || 'Worker Witness'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {languageChosen && (
            <button
              type="button"
              onClick={onResetLanguage}
              className="px-2 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-semibold flex items-center gap-1 transition"
              title="Change Language"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{LANGUAGE_GREETINGS[selectedLang]?.badge || 'Lang'}</span>
            </button>
          )}
          {offlineMode && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-rose-600 text-[10px] font-bold">
              <WifiOff className="w-3 h-3" /> Offline
            </span>
          )}
          {queuedCount > 0 && (
            <span className="px-2 py-1 rounded-xl bg-amber-500 text-stone-950 text-[10px] font-bold">
              ⏳ {queuedCount}
            </span>
          )}
        </div>
      </div>

      {/* Guided Story Caption Banner */}
      {guidedCaption && (
        <div className="bg-indigo-950 text-indigo-100 px-3.5 py-2 text-xs font-medium border-b border-indigo-800">
          🎬 {guidedCaption}
        </div>
      )}

      {/* Language Support Warning Banner (only if neither server TTS/Whisper nor browser voice/mic is available) */}
      {languageChosen && (!effectiveHasRecognition || !effectiveHasVoice) && (
        <div className="bg-amber-50 border-b border-amber-200 px-3.5 py-1.5 text-[11px] text-amber-900 flex items-center gap-1.5">
          {!effectiveHasVoice ? <VolumeX className="w-3.5 h-3.5 shrink-0" /> : <Volume2 className="w-3.5 h-3.5 shrink-0" />}
          <span>
            {!effectiveHasRecognition && !effectiveHasVoice
              ? 'Text + Keypad only (no mic/voice for this language in browser)'
              : !effectiveHasRecognition
                ? 'Text + Keypad only (SpeechRecognition unavailable)'
                : 'Text only (no TTS voice installed for this language)'}
          </span>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 p-4 flex flex-col gap-3.5 overflow-y-auto bg-gradient-to-b from-stone-50/70 to-white">
        {/* STEP 0: LANGUAGE SELECTION FIRST (Never default to Hindi) */}
        {!languageChosen ? (
          <div className="flex-1 flex flex-col justify-between gap-4 py-1">
            <div className="text-center space-y-1.5">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 mb-1">
                <Globe className="w-6 h-6" />
              </div>
              <h1 className="text-lg font-extrabold text-stone-900">Select Your Language</h1>
              <p className="text-xs text-stone-500">
                Tap a language below, or listen to all options first.
              </p>
            </div>

            {/* Play All Languages Audio Button */}
            <button
              type="button"
              onClick={handlePlayAllLanguages}
              className={`w-full py-3.5 px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-2.5 shadow-sm border transition active:scale-[0.98] ${
                playingAll
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-amber-100 hover:bg-amber-200/80 text-amber-950 border-amber-300'
              }`}
            >
              {playingAll ? <Square className="w-4 h-4 fill-current" /> : <Volume2 className="w-5 h-5" />}
              <span>{playingAll ? 'Stop Audio' : 'Listen in all languages'}</span>
            </button>

            {/* Neutral 2-Column Grid for all 11 Indian Languages (center last odd item) */}
            <div className="grid grid-cols-2 gap-2">
              {langEntries.map((l, idx) => {
                const meta = LANGUAGE_GREETINGS[l.code] || {};
                const isSpeaking = playingLangCode === l.code;
                const isLastOdd = langEntries.length % 2 === 1 && idx === langEntries.length - 1;
                return (
                  <div
                    key={l.code}
                    onClick={() => handleSelectLanguageCard(l.code)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleSelectLanguageCard(l.code)}
                    className={`p-2.5 rounded-2xl border-2 cursor-pointer transition flex items-center justify-between gap-1.5 active:scale-[0.98] ${
                      isLastOdd ? 'col-span-2 w-[calc(50%-0.25rem)] mx-auto' : ''
                    } ${
                      isSpeaking
                        ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-400/40 shadow-md'
                        : 'border-stone-200 bg-white hover:border-amber-400 hover:bg-amber-50/40 shadow-sm'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-stone-900 leading-tight truncate">
                        {meta.nativeTitle || l.displayName}
                      </div>
                      <div className="text-[10px] text-stone-500 truncate">{meta.sub || l.script}</div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handlePlaySingleLanguage(e, l)}
                      className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center transition ${
                        isSpeaking
                          ? 'bg-amber-600 text-white'
                          : 'bg-stone-100 hover:bg-amber-200 text-stone-700'
                      }`}
                      title="Play sample"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            {tab === 'today' && (
              <>
                {callState === 'landing' && (
                  <div className="flex-1 flex flex-col justify-between py-4 gap-6 text-center">
                    <div className="space-y-2 pt-4">
                      <div className="inline-flex px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                        {languages[selectedLang]?.displayName}
                      </div>
                      <h2 className="text-2xl font-black text-stone-900 tracking-tight">
                        {ui.heroTitle}
                      </h2>
                      <p className="text-xs text-stone-500 max-w-[260px] mx-auto">
                        {ui.heroDesc}
                      </p>
                    </div>

                    <div className="py-4">
                      <button
                        type="button"
                        onClick={() => onStartMissedCall(selectedLang)}
                        className="w-full py-5 rounded-3xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-extrabold text-lg shadow-xl shadow-emerald-600/25 flex items-center justify-center gap-3 active:scale-95 transition"
                      >
                        <PhoneCall className="w-7 h-7" />
                        <span>{ui.missedCallBtn}</span>
                      </button>
                    </div>
                  </div>
                )}

                {callState === 'ringing' && (
                  <div className="flex-1 flex flex-col items-center justify-center gap-5 py-10 text-center">
                    <div className="w-28 h-28 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center animate-pulse ring-8 ring-emerald-50">
                      <PhoneIncoming className="w-12 h-12" />
                    </div>
                    <div>
                      <div className="text-xl font-black text-stone-900">{ui.callingBack}</div>
                      <div className="text-xs text-stone-500 mt-1">{ui.connectingLine}</div>
                    </div>
                  </div>
                )}

                {callState === 'active' && (
                  <div className="flex-1 flex flex-col justify-between gap-3">
                    {/* Prompt Bubble */}
                    <div className="bg-amber-50 border border-amber-200/90 rounded-2xl p-4 space-y-2.5 shadow-sm">
                      <div className="text-base font-extrabold text-stone-900 leading-snug">
                        {reply?.show || '...'}
                      </div>
                      {reply?.subtitleEn && (
                        <div className="text-xs text-stone-600 border-t border-amber-200/70 pt-2">
                          {reply.subtitleEn}
                        </div>
                      )}
                      <div className="flex gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={handleRepeat}
                          className="flex-1 py-2 px-2.5 rounded-xl bg-white border border-amber-300 text-xs font-bold text-stone-800 flex items-center justify-center gap-1.5 active:scale-95 shadow-sm"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> {ui.repeat}
                        </button>
                        <button
                          type="button"
                          onClick={handleSlower}
                          className="flex-1 py-2 px-2.5 rounded-xl bg-white border border-amber-300 text-xs font-bold text-stone-800 flex items-center justify-center gap-1.5 active:scale-95 shadow-sm"
                        >
                          <Turtle className="w-3.5 h-3.5" /> {ui.slower} {ttsRate < 1 ? '(0.7x)' : ''}
                        </button>
                      </div>
                    </div>

                    {/* Confirmation Card */}
                    {reply?.card && (
                      <div className="bg-white border border-stone-200 rounded-2xl p-3.5 grid grid-cols-2 gap-2.5 text-xs shadow-sm">
                        <div>
                          <span className="text-stone-400 text-[10px] uppercase font-bold block">{ui.date}</span>
                          <span className="font-bold text-stone-900">{reply.card.dateLabel || reply.card.date}</span>
                        </div>
                        <div>
                          <span className="text-stone-400 text-[10px] uppercase font-bold block">{ui.site}</span>
                          <span className="font-bold text-stone-900">{reply.card.site}</span>
                        </div>
                        <div>
                          <span className="text-stone-400 text-[10px] uppercase font-bold block">{ui.work}</span>
                          <span className="font-bold text-amber-800 uppercase">{reply.card.dayKind || '-'}</span>
                        </div>
                        <div>
                          <span className="text-stone-400 text-[10px] uppercase font-bold block">{ui.wageAdv}</span>
                          <span className="font-extrabold text-emerald-700">₹{reply.card.wage || 0}</span>
                          {reply.card.advance > 0 && (
                            <span className="font-extrabold text-rose-600 ml-1.5">/ -₹{reply.card.advance}</span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Large Yes / No Buttons */}
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => onSendTurn({ text: '1', confidence: 1.0, source: 'keypad' })}
                        className="py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-base shadow-md flex items-center justify-center gap-2 active:scale-95 transition"
                      >
                        <Check className="w-5 h-5" /> {ui.yesBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendTurn({ text: '2', confidence: 1.0, source: 'keypad' })}
                        className="py-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-base shadow-md flex items-center justify-center gap-2 active:scale-95 transition"
                      >
                        <X className="w-5 h-5" /> {ui.noBtn}
                      </button>
                    </div>

                    {/* Keypad */}
                    {showKeypad && (
                      <Keypad
                        mode={reply?.expects === 'KEYPAD_DAY' ? 'KEYPAD_DAY' : 'NUMBER'}
                        onSubmit={(val) => onSendTurn({ text: val, confidence: 1.0, source: 'keypad' })}
                        onQuickKey={(phrase) => onSendTurn({ text: phrase, confidence: 1.0, source: 'keypad' })}
                      />
                    )}

                    {micError && (
                      <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 text-center">
                        {micError}
                      </div>
                    )}

                    {/* Thumbprint Push-to-Talk / Tap-to-Talk Mic + Keypad Toggle */}
                    <div className="flex items-center justify-center gap-5 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowKeypad((s) => !s)}
                        className="w-12 h-12 rounded-2xl bg-stone-100 hover:bg-stone-200 border border-stone-300 flex items-center justify-center text-stone-700 active:scale-95 transition"
                        title="Toggle Keypad"
                      >
                        <Grid className="w-5 h-5" />
                      </button>

                      <button
                        type="button"
                        disabled={!whisperAvailable && !support.hasRecognition}
                        onMouseDown={handleMicDown}
                        onMouseUp={handleMicUp}
                        onTouchStart={handleMicDown}
                        onTouchEnd={handleMicUp}
                        className={`w-20 h-24 rounded-full flex flex-col items-center justify-center shadow-xl transition select-none ${
                          !whisperAvailable && !support.hasRecognition
                            ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                            : transcribing
                              ? 'bg-indigo-600 text-white animate-pulse'
                              : listening
                                ? 'bg-rose-600 text-white scale-105 ring-4 ring-rose-300'
                                : 'bg-gradient-to-b from-amber-500 to-amber-700 text-white active:scale-95'
                        }`}
                      >
                        <Fingerprint className="w-10 h-10" />
                        <span className="text-[10px] font-extrabold mt-1 tracking-wide text-center px-1 leading-tight">
                          {transcribing ? '...' : listening ? ui.listening : ui.holdTalk}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSendTurn({ text: 'Kitna baaki hai?', source: 'text' })}
                        className="w-12 h-12 rounded-2xl bg-stone-100 hover:bg-stone-200 border border-stone-300 flex items-center justify-center text-stone-800 text-xs font-extrabold active:scale-95 transition"
                        title="Ask Balance"
                      >
                        ₹?
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === 'days' && (
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-stone-500">{ui.recentDays}</div>
                {!record?.entries?.length ? (
                  <div className="text-sm text-stone-400 py-10 text-center">{ui.noDays}</div>
                ) : (
                  record.entries
                    .filter((e) => ['full', 'half', 'none', 'overtime'].includes(e.kind))
                    .slice(0, 20)
                    .map((e) => (
                      <div
                        key={e.id}
                        className="p-3 rounded-2xl border border-stone-200 bg-white flex items-center justify-between text-xs shadow-sm"
                      >
                        <div>
                          <div className="font-bold text-stone-900">{e.work_date}</div>
                          <div className="text-stone-500 text-[11px]">
                            {e.contractor_name} · {e.site} · v{e.version}
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px] uppercase">
                            {e.kind}
                          </span>
                          <div className="font-extrabold text-emerald-700 mt-0.5">₹{e.amount}</div>
                        </div>
                      </div>
                    ))
                )}
              </div>
            )}

            {tab === 'week' && (
              <div className="space-y-3">
                {summary ? (
                  <>
                    <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl p-4 shadow-sm">
                      <div className="text-[11px] font-extrabold text-emerald-800 uppercase tracking-wider">
                        {ui.weekSummary}
                      </div>
                      <div className="grid grid-cols-2 gap-3 mt-2.5">
                        <div>
                          <div className="text-[11px] text-stone-600">{ui.daysWorked}</div>
                          <div className="text-2xl font-black text-stone-900">{summary.week.daysWorked}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-stone-600">{ui.earned}</div>
                          <div className="text-2xl font-black text-emerald-700">₹{summary.week.earned}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-stone-600">{ui.advances}</div>
                          <div className="text-lg font-extrabold text-rose-600">₹{summary.week.advances}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-stone-600">{ui.balanceDue}</div>
                          <div className="text-lg font-extrabold text-stone-900">₹{summary.week.balance}</div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-stone-500">{ui.byContractor}</div>
                      {summary.balances.engagements.map((eng) => (
                        <div key={eng.engagementId} className="p-3 rounded-2xl border border-stone-200 bg-white text-xs shadow-sm">
                          <div className="flex justify-between font-bold text-stone-900">
                            <span>
                              {eng.contractorName} ({eng.site})
                            </span>
                            <span className="text-emerald-700">₹{eng.balance}</span>
                          </div>
                          <div className="text-stone-500 mt-1">
                            {eng.daysWorked} {ui.tabDays} · ₹{eng.earned} · -₹{eng.advances}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="p-3 rounded-2xl bg-stone-100 border border-stone-200 text-xs flex items-center justify-between">
                      <span className="font-medium text-stone-700">{ui.rollingDays}</span>
                      <span className="font-extrabold text-stone-900">{summary.rolling.count} / 90</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDownloadStatement(summary.worker.id)}
                      className="w-full py-3.5 rounded-2xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95 shadow-md transition"
                    >
                      <FileText className="w-4 h-4" /> {ui.downloadPdf}
                    </button>

                    {statementMeta && (
                      <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[10px] text-stone-700 break-all">
                        <div className="font-bold text-stone-900">SHA-256 Fingerprint:</div>
                        <div className="font-mono mt-0.5">{statementMeta.sha256}</div>
                        <div className="text-rose-700 font-semibold mt-1">
                          This is a worker-kept record, not proof of eligibility.
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-sm text-stone-400 py-10 text-center">
                    Register or select a worker to view weekly totals.
                  </div>
                )}
              </div>
            )}

            {tab === 'record' && (
              <div className="space-y-2.5">
                <div className="text-xs font-extrabold uppercase tracking-wider text-stone-500">
                  {ui.fullRegister}
                </div>
                {!record?.entries?.length ? (
                  <div className="text-sm text-stone-400 py-10 text-center">{ui.noEntries}</div>
                ) : (
                  record.entries.map((e) => (
                    <div key={e.id} className="p-3 rounded-2xl border border-stone-200 bg-white text-xs space-y-1 shadow-sm">
                      <div className="flex justify-between font-bold">
                        <span>
                          {e.work_date} · {e.kind.toUpperCase()} (v{e.version})
                        </span>
                        <span className="text-emerald-700">₹{e.amount}</span>
                      </div>
                      <div className="text-stone-500 text-[11px]">
                        {e.contractor_name} ({e.site})
                      </div>
                      {e.transcript && (
                        <div className="text-[11px] italic text-stone-600 bg-stone-50 px-2.5 py-1 rounded-lg">
                          “{e.transcript}”
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Tabs (shown once language is chosen) */}
      {languageChosen && (
        <div className="border-t border-stone-200 bg-white grid grid-cols-4 text-[11px] font-bold">
          {[
            { id: 'today', label: ui.tabToday, Icon: Fingerprint },
            { id: 'days', label: ui.tabDays, Icon: Calendar },
            { id: 'week', label: ui.tabWeek, Icon: Wallet },
            { id: 'record', label: ui.tabRecord, Icon: History },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`py-3 flex flex-col items-center gap-0.5 transition ${
                tab === id ? 'text-amber-700 bg-amber-50/80' : 'text-stone-400 hover:text-stone-700'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
