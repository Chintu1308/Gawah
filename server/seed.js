import {
  setClock,
  resetAllData,
  createWorker,
  createEngagement,
  insertEntry,
  createOrUpdateReview,
} from './db.js';

export function seedDemoData(db, { today = '2026-11-14', include90DayWorker = true } = {}) {
  resetAllData(db);
  setClock(db, today);

  // Worker 1: Pradeep Behera (Hindi, consented, 6 days Mon-Sat @ Rs 650, Rs 500 advance -> Rs 3,400 balance)
  const pradeep = createWorker(db, {
    name: 'Pradeep Behera',
    phone: '9876543210',
    language: 'hi-IN',
    pin: '1234',
    unionConsent: true,
  });

  const pradeepEng = createEngagement(db, {
    workerId: pradeep.id,
    contractorName: 'Ramesh',
    contractorKey: 'ramesh',
    site: 'Kondapur',
    dailyWage: 650,
    startedAt: '2026-11-09',
  });

  const weekDates = [
    '2026-11-09', // Mon
    '2026-11-10', // Tue
    '2026-11-11', // Wed
    '2026-11-12', // Thu
    '2026-11-13', // Fri
    '2026-11-14', // Sat
  ];

  for (const d of weekDates) {
    insertEntry(db, {
      workerId: pradeep.id,
      engagementId: pradeepEng.id,
      workDate: d,
      kind: 'full',
      amount: 650,
      transcript: 'Aaj poora din kaam kiya',
      confidence: 0.92,
      idempotencyKey: `seed-pradeep-work-${d}`,
    });
  }

  insertEntry(db, {
    workerId: pradeep.id,
    engagementId: pradeepEng.id,
    workDate: '2026-11-11',
    kind: 'advance',
    amount: 300,
    transcript: 'Teen sau rupaye advance liya',
    confidence: 0.89,
    idempotencyKey: 'seed-pradeep-adv-1',
  });

  insertEntry(db, {
    workerId: pradeep.id,
    engagementId: pradeepEng.id,
    workDate: '2026-11-13',
    kind: 'advance',
    amount: 200,
    transcript: 'Do sau advance',
    confidence: 0.9,
    idempotencyKey: 'seed-pradeep-adv-2',
  });

  // Worker 2: Mamata Das (Bengali, consented, 92 workdays -> eligible for 90+ union review filter)
  let mamata = null;
  if (include90DayWorker) {
    mamata = createWorker(db, {
      name: 'Mamata Das',
      phone: '9123456780',
      language: 'bn-IN',
      pin: '4321',
      unionConsent: true,
    });

    const mamataEng = createEngagement(db, {
      workerId: mamata.id,
      contractorName: 'Kiran',
      contractorKey: 'kiran',
      site: 'Whitefield',
      dailyWage: 700,
      startedAt: '2026-07-01',
    });

    const start = new Date('2026-07-01T00:00:00Z');
    for (let i = 0; i < 92; i++) {
      const dt = new Date(start);
      dt.setUTCDate(start.getUTCDate() + i);
      const dateStr = dt.toISOString().slice(0, 10);
      insertEntry(db, {
        workerId: mamata.id,
        engagementId: mamataEng.id,
        workDate: dateStr,
        kind: 'full',
        amount: 700,
        transcript: 'আজ full day',
        confidence: 0.91,
        idempotencyKey: `seed-mamata-work-${dateStr}`,
      });
    }

    createOrUpdateReview(db, {
      workerId: mamata.id,
      status: 'requested',
      workdaysCount: 92,
    });
  }

  // Worker 3: Raju Munda (Odia, NOT consented — must NOT appear in union dashboard)
  const raju = createWorker(db, {
    name: 'Raju Munda',
    phone: '9988776655',
    language: 'or-IN',
    pin: '5678',
    unionConsent: false,
  });

  const rajuEng = createEngagement(db, {
    workerId: raju.id,
    contractorName: 'Suresh',
    contractorKey: 'suresh',
    site: 'Gachibowli',
    dailyWage: 600,
    startedAt: '2026-11-10',
  });

  insertEntry(db, {
    workerId: raju.id,
    engagementId: rajuEng.id,
    workDate: '2026-11-10',
    kind: 'full',
    amount: 600,
    transcript: 'Pura din',
    confidence: 0.85,
    idempotencyKey: 'seed-raju-work-1',
  });

  return { pradeep, mamata, raju, today };
}
