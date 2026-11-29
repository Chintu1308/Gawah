import React, { useEffect, useState, useCallback } from 'react';
import WorkerApp from './components/WorkerApp.jsx';
import UnionDashboard from './components/UnionDashboard.jsx';
import DemoPanel from './components/DemoPanel.jsx';
import { enqueueTurn, flushQueue, getQueuedTurns } from './lib/offlineQueue.js';
import { getUiStrings } from './lib/uiStrings.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function App() {
  const [route, setRoute] = useState(() => (window.location.pathname.startsWith('/union') ? 'union' : 'worker'));
  const [languages, setLanguages] = useState({});
  const [selectedLang, setSelectedLang] = useState('en-IN');
  const [languageChosen, setLanguageChosen] = useState(false);
  const [sessionId, setSessionId] = useState(() => `sess-${Date.now()}`);
  const [workerId, setWorkerId] = useState(null);
  const [callState, setCallState] = useState('landing'); // 'landing' | 'ringing' | 'active'
  const [reply, setReply] = useState(null);
  const [summary, setSummary] = useState(null);
  const [record, setRecord] = useState(null);
  const [today, setToday] = useState('2026-11-14');
  const [offlineMode, setOfflineMode] = useState(false);
  const [queuedCount, setQueuedCount] = useState(() => getQueuedTurns().length);
  const [statementMeta, setStatementMeta] = useState(null);
  const [guidedCaption, setGuidedCaption] = useState('');
  const [guidedRunning, setGuidedRunning] = useState(false);
  const [unionRefresh, setUnionRefresh] = useState(0);

  const navigate = (nextRoute) => {
    setRoute(nextRoute);
    window.history.pushState({}, '', nextRoute === 'union' ? '/union' : '/');
  };

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname.startsWith('/union') ? 'union' : 'worker');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    fetch('/api/languages')
      .then((r) => r.json())
      .then(setLanguages)
      .catch(() => {});
    fetch('/api/demo/clock')
      .then((r) => r.json())
      .then((d) => d.today && setToday(d.today))
      .catch(() => {});
  }, []);

  const refreshWorkerData = useCallback(async (wId) => {
    if (!wId) return;
    const [sumRes, recRes] = await Promise.all([
      fetch(`/api/worker/${wId}/summary`),
      fetch(`/api/worker/${wId}/record`),
    ]);
    if (sumRes.ok) {
      const s = await sumRes.json();
      setSummary(s);
      if (s.today) setToday(s.today);
    }
    if (recRes.ok) {
      setRecord(await recRes.json());
    }
  }, []);

  const postTurn = async (payload) => {
    const res = await fetch('/api/turn', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('Turn failed');
    return res.json();
  };

  const handleStartSession = async ({ lang = selectedLang, callType = 'missed_call', wId = workerId, skipRing = false } = {}) => {
    const newSess = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setSessionId(newSess);
    if (!skipRing && callType === 'missed_call') {
      setCallState('ringing');
      await sleep(900);
    }
    const res = await fetch('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: newSess, workerId: wId, language: lang, callType }),
    });
    const data = await res.json();
    setReply(data);
    if (data.today) setToday(data.today);
    if (data.workerId) {
      setWorkerId(data.workerId);
      await refreshWorkerData(data.workerId);
    }
    setCallState('active');
    return { sessionId: newSess, data };
  };

  const handleSendTurn = async ({ text, confidence = 1.0, alternatives = [], source = 'text', overrideSessionId = null }) => {
    const targetSession = overrideSessionId || sessionId;
    const payload = {
      sessionId: targetSession,
      text,
      confidence,
      alternatives,
      source,
      idempotencyKey: `turn-${targetSession}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };

    if (offlineMode) {
      const q = enqueueTurn(payload);
      setQueuedCount(q.length);
      setReply((prev) => ({
        ...prev,
        show: `ऑफ़लाइन मोड: "${text}" कतार में है।`,
        subtitleEn: `Offline mode: "${text}" queued (${q.length} waiting to send).`,
      }));
      return null;
    }

    const data = await postTurn(payload);
    setReply(data);
    if (data.today) setToday(data.today);
    if (data.workerId) {
      setWorkerId(data.workerId);
      await refreshWorkerData(data.workerId);
    }
    return data;
  };

  const handleToggleOffline = async () => {
    const next = !offlineMode;
    setOfflineMode(next);
    if (!next) {
      const result = await flushQueue(postTurn);
      setQueuedCount(result.remaining);
      if (result.lastReply) {
        setReply(result.lastReply);
        if (result.lastReply.workerId) {
          setWorkerId(result.lastReply.workerId);
          await refreshWorkerData(result.lastReply.workerId);
        }
      }
    }
  };

  const handleSetClock = async (dateStr) => {
    const res = await fetch('/api/demo/clock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ today: dateStr }),
    });
    const data = await res.json();
    setToday(data.today);
    if (workerId) await refreshWorkerData(workerId);
  };

  const handleAdvanceClock = async (days) => {
    const res = await fetch('/api/demo/clock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ advanceDays: days }),
    });
    const data = await res.json();
    setToday(data.today);
    if (workerId) await refreshWorkerData(workerId);
  };

  const handleSeed = async () => {
    const res = await fetch('/api/demo/seed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ today: '2026-11-14', include90DayWorker: true }),
    });
    const data = await res.json();
    setToday(data.today);
    setWorkerId(data.pradeepId);
    const activeLang = languageChosen ? selectedLang : 'en-IN';
    setSelectedLang(activeLang);
    setLanguageChosen(true);
    setUnionRefresh((c) => c + 1);
    await handleStartSession({ wId: data.pradeepId, lang: activeLang, callType: 'sunday', skipRing: true });
  };

  const handleDownloadStatement = async (wId) => {
    const jsonRes = await fetch(`/api/worker/${wId}/statement?format=json`, { method: 'POST' });
    if (jsonRes.ok) {
      const meta = await jsonRes.json();
      setStatementMeta(meta);
    }
    const pdfRes = await fetch(`/api/worker/${wId}/statement`, { method: 'POST' });
    if (pdfRes.ok) {
      const blob = await pdfRes.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gawah-statement-${wId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleRunGuidedStory = async () => {
    setGuidedRunning(true);
    try {
      navigate('worker');
      const activeLang = languageChosen ? selectedLang : 'en-IN';
      setSelectedLang(activeLang);
      setLanguageChosen(true);
      setGuidedCaption('1/6 Seeding Pradeep Behera (Mon–Sat @ ₹650/day)...');
      const seedRes = await fetch('/api/demo/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ today: '2026-11-14', include90DayWorker: false }),
      });
      const seeded = await seedRes.json();
      const pId = seeded.pradeepId;
      setWorkerId(pId);
      setToday('2026-11-14');

      const { sessionId: sId } = await handleStartSession({ wId: pId, lang: activeLang, callType: 'evening', skipRing: true });
      await sleep(700);

      setGuidedCaption('2/6 Misheard advance ("tees sau" = ₹3,000) -> Safety check -> Corrected to ₹300');
      await handleSendTurn({ text: 'tees sau advance', overrideSessionId: sId });
      await sleep(700);
      await handleSendTurn({ text: 'Haan', overrideSessionId: sId });
      await sleep(700);
      await handleSendTurn({ text: 'Nahi, teen sau', overrideSessionId: sId });
      await sleep(700);
      await handleSendTurn({ text: '2', source: 'keypad', overrideSessionId: sId }); // cancel extra entry to keep 6d/3900/500/3400
      await sleep(500);

      setGuidedCaption('3/6 Querying balance: "Kitna baaki hai?" -> 6 din, ₹3,900, adv ₹500, baaki ₹3,400');
      await handleSendTurn({ text: 'Kitna baaki hai?', overrideSessionId: sId });
      await sleep(1000);

      setGuidedCaption('4/6 Generating dated PDF statement with SHA-256 fingerprint...');
      const stmtRes = await fetch(`/api/worker/${pId}/statement?format=json`, { method: 'POST' });
      const stmtMeta = await stmtRes.json();
      setStatementMeta(stmtMeta);
      await sleep(900);

      setGuidedCaption('5/6 Advancing simulated clock & logging 90 workdays in 12 months...');
      // Seed 90+ day history for Pradeep via demo/seed or direct turns? Let's seed with 90-day worker & advance clock
      await fetch('/api/demo/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ today: '2026-11-14', include90DayWorker: true }),
      });
      setUnionRefresh((c) => c + 1);
      await sleep(800);

      setGuidedCaption('6/6 Opening Union Dashboard (90+ Days filter active)...');
      navigate('union');
      setUnionRefresh((c) => c + 1);
      await sleep(600);
    } finally {
      setGuidedRunning(false);
    }
  };

  const ui = languageChosen ? getUiStrings(selectedLang) : getUiStrings('en-IN');

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 flex flex-col">
      {/* Top Navigation */}
      <header className="bg-white border-b border-stone-200 px-4 py-2.5 flex items-center justify-between">
        <div className="font-black text-amber-800 tracking-tight">GAWAH</div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => navigate('worker')}
            className={`px-3 py-1 rounded-xl text-xs font-bold ${
              route === 'worker' ? 'bg-amber-700 text-white' : 'bg-stone-100 text-stone-700'
            }`}
          >
            {ui.workerApp}
          </button>
          <button
            type="button"
            onClick={() => navigate('union')}
            className={`px-3 py-1 rounded-xl text-xs font-bold ${
              route === 'union' ? 'bg-amber-700 text-white' : 'bg-stone-100 text-stone-700'
            }`}
          >
            {ui.unionDash}
          </button>
        </div>
      </header>

      <main className="flex-1 py-4 px-3 space-y-4">
        {route === 'worker' ? (
          <WorkerApp
            languages={languages}
            languageChosen={languageChosen}
            onChooseLanguage={(code) => {
              setSelectedLang(code);
              setLanguageChosen(true);
              setCallState('landing');
            }}
            onResetLanguage={() => {
              setLanguageChosen(false);
              setCallState('landing');
            }}
            sessionId={sessionId}
            workerId={workerId}
            callState={callState}
            onStartMissedCall={(lang) => handleStartSession({ lang, callType: 'missed_call' })}
            reply={reply}
            summary={summary}
            record={record}
            offlineMode={offlineMode}
            queuedCount={queuedCount}
            selectedLang={selectedLang}
            onSendTurn={handleSendTurn}
            onDownloadStatement={handleDownloadStatement}
            statementMeta={statementMeta}
            guidedCaption={guidedCaption}
          />
        ) : (
          <UnionDashboard refreshTrigger={unionRefresh} />
        )}

        <DemoPanel
          today={today}
          offlineMode={offlineMode}
          onToggleOffline={handleToggleOffline}
          onSetClock={handleSetClock}
          onAdvanceClock={handleAdvanceClock}
          onSeed={handleSeed}
          onSimulateCall={(callType) => handleStartSession({ callType, skipRing: callType !== 'missed_call' })}
          onSendTyped={(text) => handleSendTurn({ text, source: 'text' })}
          onRunGuidedStory={handleRunGuidedStory}
          guidedRunning={guidedRunning}
        />
      </main>
    </div>
  );
}
