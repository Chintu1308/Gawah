import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Play, CalendarPlus, WifiOff, Send, PhoneCall, Sparkles } from 'lucide-react';

export default function DemoPanel({
  today,
  offlineMode,
  onToggleOffline,
  onSetClock,
  onAdvanceClock,
  onSeed,
  onSimulateCall,
  onSendTyped,
  onRunGuidedStory,
  guidedRunning,
}) {
  const [open, setOpen] = useState(true);
  const [dateInput, setDateInput] = useState(today || '2026-11-14');
  const [typed, setTyped] = useState('');

  const handleTypedSubmit = (e) => {
    e.preventDefault();
    if (!typed.trim()) return;
    onSendTyped(typed.trim());
    setTyped('');
  };

  return (
    <div className="w-full max-w-md mx-auto bg-stone-900 text-stone-100 rounded-2xl shadow-lg border border-stone-700 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold uppercase tracking-wider bg-stone-800 hover:bg-stone-700"
      >
        <span>Demo &amp; Simulation Controls · Today: {today}</span>
        {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {open && (
        <div className="p-3.5 space-y-3 text-xs">
          {/* Guided Story CTA */}
          <button
            type="button"
            disabled={guidedRunning}
            onClick={onRunGuidedStory}
            className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            {guidedRunning ? 'Running Guided Story...' : 'Run Guided Story (Full Acceptance)'}
          </button>

          {/* Typed input bypass */}
          <form onSubmit={handleTypedSubmit} className="flex gap-1.5">
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Type utterance (bypasses mic)..."
              className="flex-1 px-3 py-1.5 rounded-xl bg-stone-800 border border-stone-600 text-stone-100 placeholder-stone-400 text-xs focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center gap-1"
            >
              <Send className="w-3.5 h-3.5" /> Send
            </button>
          </form>

          {/* Clock + Offline */}
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="date"
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
              className="px-2 py-1 rounded-lg bg-stone-800 border border-stone-600 text-xs"
            />
            <button
              type="button"
              onClick={() => onSetClock(dateInput)}
              className="px-2.5 py-1 rounded-lg bg-stone-700 hover:bg-stone-600 font-semibold"
            >
              Set Date
            </button>
            <button
              type="button"
              onClick={() => onAdvanceClock(1)}
              className="px-2.5 py-1 rounded-lg bg-stone-700 hover:bg-stone-600 font-semibold flex items-center gap-1"
            >
              <CalendarPlus className="w-3.5 h-3.5" /> +1 Day
            </button>
            <button
              type="button"
              onClick={onToggleOffline}
              className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1 ml-auto ${
                offlineMode ? 'bg-rose-600 text-white' : 'bg-stone-700 text-stone-200'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" /> {offlineMode ? 'Offline ON' : 'Online'}
            </button>
          </div>

          {/* Call Simulations + Seed */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onSimulateCall('missed_call')}
              className="py-1.5 px-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 flex items-center justify-center gap-1"
            >
              <PhoneCall className="w-3.5 h-3.5 text-emerald-400" /> Missed Call
            </button>
            <button
              type="button"
              onClick={() => onSimulateCall('evening')}
              className="py-1.5 px-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 flex items-center justify-center gap-1"
            >
              <Play className="w-3.5 h-3.5 text-amber-400" /> 7 PM Evening Call
            </button>
            <button
              type="button"
              onClick={() => onSimulateCall('sunday')}
              className="py-1.5 px-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 flex items-center justify-center gap-1"
            >
              <Play className="w-3.5 h-3.5 text-sky-400" /> Sunday Summary
            </button>
            <button
              type="button"
              onClick={onSeed}
              className="py-1.5 px-2 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 font-semibold text-amber-300"
            >
              Seed Demo Data
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
