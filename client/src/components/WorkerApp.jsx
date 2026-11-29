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
} from 'lucide-react';
import Keypad from './Keypad.jsx';
import { probeLanguageSupport, speakText, startVoiceCapture } from '../lib/speech.js';

export default function WorkerApp({
  languages,
  sessionId,
  workerId,
  callState, // 'landing' | 'ringing' | 'active'
  onStartMissedCall,
  reply,
  summary,
  record,
  offlineMode,
  queuedCount,
  selectedLang,
  onSelectLang,
  onSendTurn,
  onDownloadStatement,
  statementMeta,
  guidedCaption,
}) {
  const [tab, setTab] = useState('today'); // 'today' | 'days' | 'week' | 'record'
  const [listening, setListening] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);
  const [ttsRate, setTtsRate] = useState(1.0);
  const [langSupport, setLangSupport] = useState({});
  const stopCaptureRef = useRef(null);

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
    if (reply?.openKeypad) setShowKeypad(true);
    if (reply?.ttsRate) setTtsRate(reply.ttsRate);
    const langMeta = languages[selectedLang];
    const support = langSupport[selectedLang];
    if (reply?.say && support?.hasVoice !== false) {
      speakText(reply.say, langMeta?.ttsLang || selectedLang, reply.ttsRate || ttsRate);
    }
  }, [reply]);

  const support = langSupport[selectedLang] || { hasRecognition: true, hasVoice: true };
  const langEntries = Object.values(languages || {}).filter((l) => !l.stub);

  const handleMicDown = async () => {
    if (listening || !support.hasRecognition) return;
    setListening(true);
    stopCaptureRef.current = await startVoiceCapture({
      lang: languages[selectedLang]?.recognitionLang || selectedLang,
      onResult: ({ transcript, confidence, alternatives }) => {
        setListening(false);
        onSendTurn({ text: transcript, confidence, alternatives, source: 'voice' });
      },
      onError: () => {
        setListening(false);
      },
    });
  };

  const handleMicUp = () => {
    if (stopCaptureRef.current) {
      stopCaptureRef.current();
      stopCaptureRef.current = null;
    }
    setListening(false);
  };

  const handleRepeat = () => {
    if (reply?.say && support.hasVoice !== false) {
      speakText(reply.say, languages[selectedLang]?.ttsLang || selectedLang, ttsRate);
    }
    onSendTurn({ text: 'phir se', source: 'text' });
  };

  const handleSlower = () => {
    const nextRate = 0.7;
    setTtsRate(nextRate);
    if (reply?.say && support.hasVoice !== false) {
      speakText(reply.say, languages[selectedLang]?.ttsLang || selectedLang, nextRate);
    }
    onSendTurn({ text: 'dheere boliye', source: 'text' });
  };

  return (
    <div className="w-full max-w-[360px] mx-auto bg-white rounded-[28px] shadow-xl border border-stone-200 overflow-hidden flex flex-col min-h-[640px]">
      {/* Top Bar */}
      <div className="bg-amber-700 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-amber-500 flex items-center justify-center font-bold text-lg">
            ग
          </div>
          <div>
            <div className="font-bold text-sm leading-tight">GAWAH · गवाह</div>
            <div className="text-[11px] text-amber-100">
              {summary?.worker ? summary.worker.name : 'Worker Wage Witness'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {offlineMode && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-[10px] font-bold">
              <WifiOff className="w-3 h-3" /> Offline
            </span>
          )}
          {queuedCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-900 text-[10px] font-semibold">
              ⏳ {queuedCount}
            </span>
          )}
        </div>
      </div>

      {/* Guided Story Caption Banner */}
      {guidedCaption && (
        <div className="bg-indigo-900 text-indigo-50 px-3 py-2 text-xs font-medium border-b border-indigo-700">
          🎬 {guidedCaption}
        </div>
      )}

      {/* Language Support Warning Banner */}
      {(!support.hasRecognition || !support.hasVoice) && (
        <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 text-[11px] text-amber-900 flex items-center gap-1.5">
          {!support.hasVoice ? <VolumeX className="w-3.5 h-3.5 shrink-0" /> : <Volume2 className="w-3.5 h-3.5 shrink-0" />}
          <span>
            {!support.hasRecognition && !support.hasVoice
              ? 'Text + Keypad only (no mic/voice for this language in browser)'
              : !support.hasRecognition
                ? 'Text + Keypad only (SpeechRecognition unavailable)'
                : 'Text only (no TTS voice installed for this language)'}
          </span>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 p-3.5 flex flex-col gap-3 overflow-y-auto">
        {tab === 'today' && (
          <>
            {callState === 'landing' && (
              <div className="flex-1 flex flex-col justify-between py-2 gap-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-stone-500 mb-2">
                    Select Language / भाषा चुनें
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {langEntries.map((l) => {
                      const sup = langSupport[l.code];
                      const active = selectedLang === l.code;
                      return (
                        <button
                          key={l.code}
                          type="button"
                          onClick={() => onSelectLang(l.code)}
                          className={`p-3 rounded-2xl border text-left transition ${
                            active
                              ? 'border-amber-600 bg-amber-50 ring-2 ring-amber-500/30'
                              : 'border-stone-200 bg-stone-50 hover:bg-stone-100'
                          }`}
                        >
                          <div className="font-bold text-sm text-stone-900">{l.displayName}</div>
                          <div className="text-[10px] text-stone-500 mt-1">
                            {sup?.hasRecognition ? '🎙️ Voice' : '⌨️ Text+Keypad'} ·{' '}
                            {sup?.hasVoice ? '🔊 Audio' : '📄 Text'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStartMissedCall(selectedLang)}
                  className="w-full py-5 rounded-3xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-lg shadow-lg flex items-center justify-center gap-3 active:scale-95 transition"
                >
                  <PhoneCall className="w-7 h-7" />
                  <span>Give a missed call</span>
                </button>
              </div>
            )}

            {callState === 'ringing' && (
              <div className="flex-1 flex flex-col items-center justify-center gap-4 py-8 text-center">
                <div className="w-24 h-24 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center animate-pulse">
                  <PhoneIncoming className="w-12 h-12" />
                </div>
                <div className="text-xl font-bold text-stone-900">Gawah Calling Back...</div>
                <div className="text-sm text-stone-500">Toll-free callback connecting</div>
              </div>
            )}

            {callState === 'active' && (
              <div className="flex-1 flex flex-col justify-between gap-3">
                {/* Prompt Bubble */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 space-y-2">
                  <div className="text-base font-bold text-stone-900 leading-snug">
                    {reply?.show || '...'}
                  </div>
                  {reply?.subtitleEn && (
                    <div className="text-xs text-stone-600 border-t border-amber-200/70 pt-1.5">
                      {reply.subtitleEn}
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleRepeat}
                      className="flex-1 py-1.5 px-2 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-stone-800 flex items-center justify-center gap-1 active:scale-95"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Repeat
                    </button>
                    <button
                      type="button"
                      onClick={handleSlower}
                      className="flex-1 py-1.5 px-2 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-stone-800 flex items-center justify-center gap-1 active:scale-95"
                    >
                      <Turtle className="w-3.5 h-3.5" /> Slower {ttsRate < 1 ? '(0.7x)' : ''}
                    </button>
                  </div>
                </div>

                {/* Confirmation Card */}
                {reply?.card && (
                  <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-stone-500 block">Date</span>
                      <span className="font-bold text-stone-900">{reply.card.dateLabel || reply.card.date}</span>
                    </div>
                    <div>
                      <span className="text-stone-500 block">Site</span>
                      <span className="font-bold text-stone-900">{reply.card.site}</span>
                    </div>
                    <div>
                      <span className="text-stone-500 block">Work</span>
                      <span className="font-bold text-stone-900 uppercase">{reply.card.dayKind || '-'}</span>
                    </div>
                    <div>
                      <span className="text-stone-500 block">Wage / Advance</span>
                      <span className="font-bold text-emerald-700">₹{reply.card.wage || 0}</span>
                      {reply.card.advance > 0 && (
                        <span className="font-bold text-rose-600 ml-1.5">/ -₹{reply.card.advance} adv</span>
                      )}
                    </div>
                  </div>
                )}

                {/* Large Yes / No Buttons */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onSendTurn({ text: '1', confidence: 1.0, source: 'keypad' })}
                    className="py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-lg shadow flex items-center justify-center gap-2 active:scale-95"
                  >
                    <Check className="w-6 h-6" /> Yes (1)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSendTurn({ text: '2', confidence: 1.0, source: 'keypad' })}
                    className="py-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-lg shadow flex items-center justify-center gap-2 active:scale-95"
                  >
                    <X className="w-6 h-6" /> No (2)
                  </button>
                </div>

                {/* Keypad (when open) */}
                {showKeypad && (
                  <Keypad
                    mode={reply?.expects === 'KEYPAD_DAY' ? 'KEYPAD_DAY' : 'NUMBER'}
                    onSubmit={(val) => onSendTurn({ text: val, confidence: 1.0, source: 'keypad' })}
                    onQuickKey={(phrase) => onSendTurn({ text: phrase, confidence: 1.0, source: 'keypad' })}
                  />
                )}

                {/* Thumbprint Push-to-Talk Mic + Keypad Toggle */}
                <div className="flex items-center justify-center gap-4 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowKeypad((s) => !s)}
                    className="w-12 h-12 rounded-2xl bg-stone-100 border border-stone-300 flex items-center justify-center text-stone-700 active:scale-95"
                    title="Toggle Keypad"
                  >
                    <Grid className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    disabled={!support.hasRecognition}
                    onMouseDown={handleMicDown}
                    onMouseUp={handleMicUp}
                    onTouchStart={handleMicDown}
                    onTouchEnd={handleMicUp}
                    className={`w-20 h-24 rounded-full flex flex-col items-center justify-center shadow-lg transition select-none ${
                      !support.hasRecognition
                        ? 'bg-stone-300 text-stone-500 cursor-not-allowed'
                        : listening
                          ? 'bg-rose-600 text-white scale-105 ring-4 ring-rose-300'
                          : 'bg-amber-600 hover:bg-amber-700 text-white active:scale-95'
                    }`}
                  >
                    <Fingerprint className="w-10 h-10" />
                    <span className="text-[10px] font-bold mt-1">
                      {listening ? 'LISTENING' : 'HOLD TO TALK'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSendTurn({ text: 'Kitna baaki hai?', source: 'text' })}
                    className="w-12 h-12 rounded-2xl bg-stone-100 border border-stone-300 flex items-center justify-center text-stone-700 text-xs font-bold active:scale-95"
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
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase text-stone-500">Recent Days</div>
            {!record?.entries?.length ? (
              <div className="text-sm text-stone-500 py-8 text-center">No days recorded yet.</div>
            ) : (
              record.entries
                .filter((e) => ['full', 'half', 'none', 'overtime'].includes(e.kind))
                .slice(0, 20)
                .map((e) => (
                  <div
                    key={e.id}
                    className="p-2.5 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-stone-900">{e.work_date}</div>
                      <div className="text-stone-500">
                        {e.contractor_name} · {e.site} · v{e.version}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-bold uppercase text-amber-700">{e.kind}</span>
                      <div className="font-bold text-emerald-700">₹{e.amount}</div>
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
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5">
                  <div className="text-xs font-bold text-emerald-800 uppercase">This Week</div>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <div>
                      <div className="text-[11px] text-stone-600">Days Worked</div>
                      <div className="text-2xl font-black text-stone-900">{summary.week.daysWorked}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-stone-600">Earned</div>
                      <div className="text-2xl font-black text-emerald-700">₹{summary.week.earned}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-stone-600">Advances</div>
                      <div className="text-lg font-bold text-rose-600">₹{summary.week.advances}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-stone-600">Balance Due</div>
                      <div className="text-lg font-bold text-stone-900">₹{summary.week.balance}</div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase text-stone-500">By Contractor</div>
                  {summary.balances.engagements.map((eng) => (
                    <div key={eng.engagementId} className="p-3 rounded-xl border border-stone-200 bg-white text-xs">
                      <div className="flex justify-between font-bold text-stone-900">
                        <span>
                          {eng.contractorName} ({eng.site})
                        </span>
                        <span>₹{eng.balance}</span>
                      </div>
                      <div className="text-stone-500 mt-1">
                        {eng.daysWorked} days · Earned ₹{eng.earned} · Adv ₹{eng.advances}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-3 rounded-xl bg-stone-100 border border-stone-200 text-xs flex items-center justify-between">
                  <span>Rolling 365-day workdays:</span>
                  <span className="font-bold text-stone-900">{summary.rolling.count} / 90</span>
                </div>

                <button
                  type="button"
                  onClick={() => onDownloadStatement(summary.worker.id)}
                  className="w-full py-3 rounded-2xl bg-stone-900 text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-95"
                >
                  <FileText className="w-4 h-4" /> Download Statement PDF
                </button>

                {statementMeta && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[10px] text-stone-700 break-all">
                    <div className="font-bold text-stone-900">SHA-256 Fingerprint:</div>
                    <div className="font-mono">{statementMeta.sha256}</div>
                    <div className="text-rose-700 font-semibold mt-1">
                      This is a worker-kept record, not proof of eligibility.
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-sm text-stone-500 py-8 text-center">Register or select a worker to view week.</div>
            )}
          </div>
        )}

        {tab === 'record' && (
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase text-stone-500">Full Versioned Register</div>
            {!record?.entries?.length ? (
              <div className="text-sm text-stone-500 py-8 text-center">No entries yet.</div>
            ) : (
              record.entries.map((e) => (
                <div key={e.id} className="p-2.5 rounded-xl border border-stone-200 bg-white text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>
                      {e.work_date} · {e.kind.toUpperCase()} (v{e.version})
                    </span>
                    <span>₹{e.amount}</span>
                  </div>
                  <div className="text-stone-500">
                    {e.contractor_name} ({e.site})
                  </div>
                  {e.transcript && (
                    <div className="text-[11px] italic text-stone-600 bg-stone-50 px-2 py-1 rounded">
                      “{e.transcript}”
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Bottom Tabs */}
      <div className="border-t border-stone-200 bg-stone-50 grid grid-cols-4 text-[11px] font-semibold">
        {[
          { id: 'today', label: 'Today', Icon: Fingerprint },
          { id: 'days', label: 'Days', Icon: Calendar },
          { id: 'week', label: 'Week', Icon: Wallet },
          { id: 'record', label: 'Record', Icon: History },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`py-2.5 flex flex-col items-center gap-0.5 ${
              tab === id ? 'text-amber-700 bg-amber-50/70' : 'text-stone-500'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
