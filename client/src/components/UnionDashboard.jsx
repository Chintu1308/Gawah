import React, { useEffect, useState } from 'react';
import { Search, FileText, CheckCircle2, AlertCircle, Users } from 'lucide-react';

export default function UnionDashboard({ refreshTrigger }) {
  const [workers, setWorkers] = useState([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'reviews' | '90plus'
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [note, setNote] = useState('');

  const loadList = async () => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (filter !== 'all') params.set('filter', filter);
    const res = await fetch(`/api/union/workers?${params.toString()}`);
    const data = await res.json();
    setWorkers(data.workers || []);
  };

  const loadDetail = async (id) => {
    setSelectedId(id);
    const res = await fetch(`/api/union/workers/${id}`);
    if (res.ok) {
      const data = await res.json();
      setDetail(data);
    }
  };

  useEffect(() => {
    loadList();
  }, [query, filter, refreshTrigger]);

  const handleReviewAction = async (status) => {
    if (!selectedId) return;
    await fetch(`/api/union/workers/${selectedId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note }),
    });
    setNote('');
    await loadList();
    await loadDetail(selectedId);
  };

  const handleDownloadPdf = async (id) => {
    const res = await fetch(`/api/worker/${id}/statement`, { method: 'POST' });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gawah-statement-${id}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-5xl mx-auto p-4 space-y-4">
      <div className="bg-white rounded-2xl shadow border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-amber-700 text-white flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-stone-900">Union Representative Dashboard</h2>
            <p className="text-xs text-stone-500">Only workers who granted consent appear here.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, phone, site..."
              className="pl-9 pr-3 py-1.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          {[
            { id: 'all', label: 'All Consented' },
            { id: 'reviews', label: 'Review Requests' },
            { id: '90plus', label: '90+ Days' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                filter === f.id
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl shadow border border-stone-200 p-3 space-y-2 md:col-span-1">
          <div className="text-xs font-bold uppercase text-stone-500 px-1">
            Workers ({workers.length})
          </div>
          {workers.length === 0 ? (
            <div className="text-sm text-stone-500 py-8 text-center">No matching consented workers.</div>
          ) : (
            workers.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => loadDetail(w.id)}
                className={`w-full text-left p-3 rounded-xl border transition ${
                  selectedId === w.id
                    ? 'border-amber-600 bg-amber-50'
                    : 'border-stone-200 bg-stone-50 hover:bg-stone-100'
                }`}
              >
                <div className="flex justify-between items-start">
                  <div className="font-bold text-sm text-stone-900">{w.name}</div>
                  {w.rollingDays >= 90 && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      {w.rollingDays}d (90+)
                    </span>
                  )}
                </div>
                <div className="text-xs text-stone-500 mt-0.5">{w.phone}</div>
                <div className="flex justify-between text-xs mt-1.5 font-semibold">
                  <span className="text-stone-700">Balance: ₹{w.balance}</span>
                  {w.reviewStatus && (
                    <span className="text-amber-700 uppercase text-[10px]">{w.reviewStatus}</span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="bg-white rounded-2xl shadow border border-stone-200 p-4 md:col-span-2">
          {!detail ? (
            <div className="text-sm text-stone-500 py-16 text-center">
              Select a worker from the list to inspect balances, versioned register, and review status.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
                <div>
                  <h3 className="text-lg font-bold text-stone-900">{detail.worker.name}</h3>
                  <div className="text-xs text-stone-500">
                    Phone: {detail.worker.phone} · Rolling 365d Workdays: {detail.rolling.count} · Status:{' '}
                    <span className="font-bold uppercase text-amber-700">
                      {detail.review?.status || 'none'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(detail.worker.id)}
                  className="px-3 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <FileText className="w-4 h-4" /> Statement PDF
                </button>
              </div>

              <div>
                <div className="text-xs font-bold uppercase text-stone-500 mb-2">Balance by Contractor</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {detail.balances.engagements.map((eng) => (
                    <div key={eng.engagementId} className="p-3 rounded-xl border border-stone-200 bg-stone-50 text-xs">
                      <div className="font-bold text-stone-900">
                        {eng.contractorName} · {eng.site}
                      </div>
                      <div className="text-stone-600 mt-1">
                        Days: {eng.daysWorked} · Earned: ₹{eng.earned} · Adv: ₹{eng.advances} · Balance:{' '}
                        <span className="font-bold text-emerald-700">₹{eng.balance}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-stone-50 rounded-xl p-3 border border-stone-200 space-y-2">
                <div className="text-xs font-bold text-stone-700">Union Review Action</div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional note..."
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl border border-stone-300 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleReviewAction('reviewed')}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Reviewed
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReviewAction('needs_info')}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold flex items-center gap-1"
                  >
                    <AlertCircle className="w-3.5 h-3.5" /> Needs information
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-bold uppercase text-stone-500 mb-2">
                  Full Register (All Versions &amp; Transcripts)
                </div>
                <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                  {detail.entries.map((e) => (
                    <div
                      key={e.id}
                      className="p-2.5 rounded-xl border border-stone-200 text-xs flex flex-wrap justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold text-stone-900">
                          {e.work_date} · {e.kind.toUpperCase()} (v{e.version})
                        </span>
                        <span className="text-stone-500 ml-2">
                          {e.contractor_name} ({e.site})
                        </span>
                        {e.transcript && (
                          <div className="text-[11px] italic text-stone-600 mt-0.5">
                            “{e.transcript}” (conf: {e.confidence ?? '-'})
                          </div>
                        )}
                      </div>
                      <div className="font-bold text-stone-900">₹{e.amount}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
