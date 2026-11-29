import { describe, it, expect, beforeEach } from 'vitest';
import {
  createDb,
  getClock,
  setClock,
  advanceClock,
  verifyPin,
  insertEntry,
  getLatestEntriesForWorker,
  listWorkers,
} from '../db.js';
import { seedDemoData } from '../seed.js';

describe('db.js, app_clock, and seed', () => {
  let db;

  beforeEach(() => {
    db = createDb(':memory:');
  });

  it('initializes app_clock and supports setClock and advanceClock', () => {
    setClock(db, '2026-11-11');
    expect(getClock(db)).toBe('2026-11-11');
    expect(advanceClock(db, 1)).toBe('2026-11-12');
    expect(advanceClock(db, 5)).toBe('2026-11-17');
  });

  it('hashes and verifies PIN with scrypt', () => {
    const { pradeep } = seedDemoData(db);
    expect(verifyPin('1234', pradeep.pin_hash)).toBe(true);
    expect(verifyPin('9999', pradeep.pin_hash)).toBe(false);
  });

  it('enforces idempotency_key on entries', () => {
    const { pradeep } = seedDemoData(db);
    const before = getLatestEntriesForWorker(db, pradeep.id).length;
    insertEntry(db, {
      workerId: pradeep.id,
      engagementId: 1,
      workDate: '2026-11-14',
      kind: 'full',
      amount: 650,
      idempotencyKey: 'seed-pradeep-work-2026-11-14',
    });
    const after = getLatestEntriesForWorker(db, pradeep.id).length;
    expect(after).toBe(before);
  });

  it('filters consented workers for union dashboard', () => {
    seedDemoData(db);
    const all = listWorkers(db, { consentedOnly: false });
    const consented = listWorkers(db, { consentedOnly: true });
    expect(all.length).toBe(3);
    expect(consented.length).toBe(2);
    expect(consented.some((w) => w.name === 'Raju Munda')).toBe(false);
  });
});
