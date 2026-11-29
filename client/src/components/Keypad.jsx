import React, { useState } from 'react';

export default function Keypad({ mode = 'NUMBER', onSubmit, onQuickKey }) {
  const [value, setValue] = useState('');

  const pressDigit = (d) => {
    setValue((prev) => (prev.length < 12 ? prev + d : prev));
  };

  const handleOk = () => {
    if (!value) return;
    onSubmit(value);
    setValue('');
  };

  if (mode === 'KEYPAD_DAY') {
    return (
      <div className="bg-stone-100 rounded-2xl p-3 border border-stone-300 space-y-2">
        <div className="text-xs font-semibold text-stone-600 text-center">
          1 = Full Day · 2 = Half Day · 3 = No Work
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onQuickKey('poora din')}
            className="py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm shadow active:scale-95"
          >
            1 · Full
          </button>
          <button
            type="button"
            onClick={() => onQuickKey('aadha din')}
            className="py-3 rounded-xl bg-amber-600 text-white font-bold text-sm shadow active:scale-95"
          >
            2 · Half
          </button>
          <button
            type="button"
            onClick={() => onQuickKey('kaam nahi')}
            className="py-3 rounded-xl bg-stone-600 text-white font-bold text-sm shadow active:scale-95"
          >
            3 · Off
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-stone-100 rounded-2xl p-3 border border-stone-300">
      <div className="bg-white rounded-xl px-3 py-2 mb-2 text-right font-mono text-xl font-bold text-stone-900 border border-stone-200 min-h-[42px]">
        {value || <span className="text-stone-400 text-sm">Enter digits...</span>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              if (k === '⌫') setValue((v) => v.slice(0, -1));
              else if (k === '✓') handleOk();
              else pressDigit(k);
            }}
            className={`py-3 rounded-xl font-bold text-lg shadow-sm active:scale-95 ${
              k === '✓'
                ? 'bg-emerald-600 text-white'
                : k === '⌫'
                  ? 'bg-stone-300 text-stone-800'
                  : 'bg-white text-stone-900 border border-stone-200'
            }`}
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
}
