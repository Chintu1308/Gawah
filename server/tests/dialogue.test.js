import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, setClock, getWorkerByPhone, getLatestEntriesForWorker, getAllEntriesForWorker } from '../db.js';
import { seedDemoData } from '../seed.js';
import { startSession, handleTurn } from '../dialogue/engine.js';
import { STATES } from '../dialogue/states.js';

describe('Dialogue engine', () => {
  let db;

  beforeEach(() => {
    db = createDb(':memory:');
    setClock(db, '2026-11-11');
  });

  it('registers a new worker step-by-step and saves only after PIN', () => {
    const s = 'reg-1';
    let r = startSession(db, { sessionId: s, language: 'hi-IN' });
    expect(r.state).toBe(STATES.REGISTER_NAME);

    r = handleTurn(db, { sessionId: s, text: 'Pradeep Behera' });
    expect(r.state).toBe(STATES.REGISTER_CONTRACTOR);

    r = handleTurn(db, { sessionId: s, text: 'Ramesh thekedar, Kondapur wali site' });
    expect(r.state).toBe(STATES.REGISTER_WAGE);

    r = handleTurn(db, { sessionId: s, text: 'Saade chhe sau' });
    expect(r.state).toBe(STATES.REGISTER_PHONE);

    r = handleTurn(db, { sessionId: s, text: '9876543210' });
    expect(r.state).toBe(STATES.REGISTER_CONFIRM);
    expect(r.subtitleEn).toContain('650');

    // Not saved yet!
    expect(getWorkerByPhone(db, '9876543210')).toBeNull();

    r = handleTurn(db, { sessionId: s, text: 'Haan' });
    expect(r.state).toBe(STATES.CONSENT);

    r = handleTurn(db, { sessionId: s, text: 'Yes' });
    expect(r.state).toBe(STATES.PIN);
    expect(getWorkerByPhone(db, '9876543210')).toBeNull();

    r = handleTurn(db, { sessionId: s, text: '1234', source: 'keypad' });
    expect(r.state).toBe(STATES.IDLE);
    const worker = getWorkerByPhone(db, '9876543210');
    expect(worker).not.toBeNull();
    expect(worker.name).toBe('Pradeep Behera');
    expect(worker.union_consent).toBe(1);
  });

  it('handles low confidence (<0.45) and opens keypad after 2 failures', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-15', include90DayWorker: false });
    const s = 'err-conf';
    startSession(db, { sessionId: s, workerId: pradeep.id, callType: 'evening' });

    let r = handleTurn(db, { sessionId: s, text: 'mumble', confidence: 0.3, source: 'voice' });
    expect(r.openKeypad).toBe(false);
    expect(r.subtitleEn).toContain('Could not hear clearly');

    r = handleTurn(db, { sessionId: s, text: 'mumble', confidence: 0.2, source: 'voice' });
    expect(r.openKeypad).toBe(true);
    expect(r.state).toBe(STATES.FAILED_HEARING);
  });

  it('rejects spoken YES with confidence < 0.6 and asks for 1/2 keypad', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-15', include90DayWorker: false });
    const s = 'err-yes';
    startSession(db, { sessionId: s, workerId: pradeep.id, callType: 'evening' });

    let r = handleTurn(db, { sessionId: s, text: 'Aaj poora din', confidence: 0.9, source: 'voice' });
    expect(r.state).toBe(STATES.ENTRY_CONFIRM);

    r = handleTurn(db, { sessionId: s, text: 'Haan', confidence: 0.5, source: 'voice' });
    expect(r.subtitleEn).toContain('Press 1 for Yes');
    // Still not saved!
    expect(getLatestEntriesForWorker(db, pradeep.id).some((e) => e.work_date === '2026-11-15')).toBe(false);

    // Keypad 1 confirms
    r = handleTurn(db, { sessionId: s, text: '1', confidence: 1.0, source: 'keypad' });
    expect(r.state).toBe(STATES.IDLE);
    expect(getLatestEntriesForWorker(db, pradeep.id).some((e) => e.work_date === '2026-11-15')).toBe(true);
  });

  it('asks advance vs payment for "Teen sau liya" without keyword', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-15', include90DayWorker: false });
    const s = 'err-ambig';
    startSession(db, { sessionId: s, workerId: pradeep.id });

    let r = handleTurn(db, { sessionId: s, text: 'Teen sau liya' });
    expect(r.state).toBe(STATES.QUERY);
    expect(r.subtitleEn).toContain('advance or a payment');

    r = handleTurn(db, { sessionId: s, text: 'advance' });
    expect(r.state).toBe(STATES.ENTRY_CONFIRM);
    expect(r.card.advance).toBe(300);
  });

  it('resolves number alternatives ("do sau" vs "dus sau")', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-15', include90DayWorker: false });
    const s = 'err-alt';
    startSession(db, { sessionId: s, workerId: pradeep.id });

    let r = handleTurn(db, {
      sessionId: s,
      text: 'do sau advance',
      alternatives: ['do sau advance', 'dus sau advance'],
    });
    expect(r.state).toBe(STATES.QUERY);
    expect(r.subtitleEn).toContain('200');
    expect(r.subtitleEn).toContain('1000');

    r = handleTurn(db, { sessionId: s, text: 'do sau' });
    expect(r.state).toBe(STATES.ENTRY_CONFIRM);
    expect(r.card.advance).toBe(200);
  });

  it('requires second yes for advance > 3x daily wage and allows correction to 300', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-15', include90DayWorker: false });
    const s = 'err-high-adv';
    startSession(db, { sessionId: s, workerId: pradeep.id });

    let r = handleTurn(db, { sessionId: s, text: 'tees sau advance' });
    expect(r.state).toBe(STATES.ENTRY_CONFIRM);
    expect(r.card.advance).toBe(3000);

    r = handleTurn(db, { sessionId: s, text: 'Haan' });
    expect(r.state).toBe(STATES.QUERY);
    expect(r.subtitleEn).toContain('higher than usual');

    r = handleTurn(db, { sessionId: s, text: 'Nahi, teen sau' });
    expect(r.state).toBe(STATES.ENTRY_CONFIRM);
    expect(r.card.advance).toBe(300);
  });

  it('refuses future dates for work entry', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-15', include90DayWorker: false });
    const s = 'err-future';
    startSession(db, { sessionId: s, workerId: pradeep.id });
    const r = handleTurn(db, { sessionId: s, text: 'tomorrow full day' });
    expect(r.subtitleEn).toContain('future date');
  });

  it('saves correction as version 2 while keeping version 1 in history', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-11', include90DayWorker: false });
    const s = 'corr-1';
    startSession(db, { sessionId: s, workerId: pradeep.id });

    let r = handleTurn(db, { sessionId: s, text: 'Kal wala galat hai, kal aadha din tha' });
    expect(r.state).toBe(STATES.CORRECTION_CONFIRM);
    expect(r.subtitleEn).toContain('325');

    r = handleTurn(db, { sessionId: s, text: 'Haan' });
    expect(r.state).toBe(STATES.IDLE);

    const allTue = getAllEntriesForWorker(db, pradeep.id).filter(
      (e) => e.work_date === '2026-11-10' && (e.kind === 'full' || e.kind === 'half')
    );
    expect(allTue.length).toBe(2);
    expect(allTue.some((e) => e.version === 1 && e.kind === 'full')).toBe(true);
    expect(allTue.some((e) => e.version === 2 && e.kind === 'half')).toBe(true);
  });

  it('preserves unconfirmed draft on dropped call and offers it on next call', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-15', include90DayWorker: false });
    startSession(db, { sessionId: 'drop-1', workerId: pradeep.id });
    handleTurn(db, { sessionId: 'drop-1', text: 'Aaj poora din' });

    const r = startSession(db, { sessionId: 'drop-2', workerId: pradeep.id });
    expect(r.state).toBe(STATES.QUERY);
    expect(r.subtitleEn).toContain('unsaved entry');
  });
});
