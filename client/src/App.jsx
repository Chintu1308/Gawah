import React, { useEffect, useState } from 'react';

export default function App() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth({ ok: false }));
  }, []);

  return (
    <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
      <div className="w-full max-w-[360px] bg-white rounded-3xl shadow-lg p-6 text-center border border-stone-200">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-amber-600 text-white flex items-center justify-center text-3xl font-bold">
          ग
        </div>
        <h1 className="text-2xl font-bold text-stone-900">Gawah</h1>
        <p className="text-sm text-stone-600 mt-1">
          Voice-first record of days worked, wages &amp; advances
        </p>
        <div className="mt-6 p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-700">
          API Status: {health ? (health.ok ? 'Connected' : 'Error') : 'Checking...'}
        </div>
      </div>
    </div>
  );
}
