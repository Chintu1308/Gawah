import { describe, it, expect, beforeEach } from 'vitest';
import { createDb, createEngagement, insertEntry, getLatestEntriesForWorker } from '../db.js';
import { seedDemoData } from '../seed.js';
import { weekSummary, balanceByContractor, rollingWorkdays } from '../ledger.js';

describe('Ledger calculations', () => {
  let db;

  beforeEach(() => {
    db = createDb(':memory:');
  });

  it('computes required case: 6 days at Rs 650 = Rs 3,900; advance Rs 500; balance Rs 3,400', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-14', include90DayWorker: false });
    const week = weekSummary(db, pradeep.id, '2026-11-14');
    expect(week.daysWorked).toBe(6);
    expect(week.earned).toBe(3900);
    expect(week.advances).toBe(500);
    expect(week.balance).toBe(3400);

    const byC = balanceByContractor(db, pradeep.id);
    expect(byC.earned).toBe(3900);
    expect(byC.advances).toBe(500);
    expect(byC.balance).toBe(3400);
  });

  it('uses only latest version after a correction', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-14', include90DayWorker: false });
    const latestBefore = getLatestEntriesForWorker(db, pradeep.id);
    const tueEntry = latestBefore.find((e) => e.work_date === '2026-11-10' && e.kind === 'full');

    // Correct Tuesday from full (650) to half (325)
    insertEntry(db, {
      workerId: pradeep.id,
      engagementId: tueEntry.engagement_id,
      workDate: '2026-11-10',
      kind: 'half',
      amount: 325,
      version: tueEntry.version + 1,
      supersedesId: tueEntry.id,
      transcript: 'Kal aadha din tha',
      confidence: 0.9,
      idempotencyKey: 'corr-tue-v2',
    });

    const week = weekSummary(db, pradeep.id, '2026-11-14');
    expect(week.daysWorked).toBe(6);
    expect(week.earned).toBe(3900 - 325);
    expect(week.balance).toBe(3400 - 325);
  });

  it('keeps balances separate across contractors', () => {
    const { pradeep } = seedDemoData(db, { today: '2026-11-14', include90DayWorker: false });
    const sureshEng = createEngagement(db, {
      workerId: pradeep.id,
      contractorName: 'Suresh',
      contractorKey: 'suresh',
      site: 'Gachibowli',
      dailyWage: 700,
      startedAt: '2026-11-15',
    });
    insertEntry(db, {
      workerId: pradeep.id,
      engagementId: sureshEng.id,
      workDate: '2026-11-15',
      kind: 'full',
      amount: 700,
      idempotencyKey: 'suresh-day-1',
    });

    const byC = balanceByContractor(db, pradeep.id);
    expect(byC.engagements.length).toBe(2);
    const ramesh = byC.engagements.find((e) => e.contractorKey === 'ramesh');
    const suresh = byC.engagements.find((e) => e.contractorKey === 'suresh');
    expect(ramesh.balance).toBe(3400);
    expect(suresh.balance).toBe(700);
  });

  it('detects 90 distinct workdays in rolling 365 days', () => {
    const { pradeep, mamata } = seedDemoData(db, { today: '2026-11-14', include90DayWorker: true });
    expect(rollingWorkdays(db, pradeep.id, '2026-11-14').eligibleForReviewPrompt).toBe(false);
    const mamataRoll = rollingWorkdays(db, mamata.id, '2026-11-14');
    expect(mamataRoll.count).toBe(92);
    expect(mamataRoll.eligibleForReviewPrompt).toBe(true);
  });
});
