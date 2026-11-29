import { describe, it, expect, beforeEach } from 'vitest';
import { createApp } from '../index.js';
import { createDb } from '../db.js';
import { callApp } from './helpers.js';

describe('API integration: seed, statement SHA-256, union dashboard', () => {
  let app;

  beforeEach(() => {
    app = createApp({ db: createDb(':memory:') });
  });

  it('seeds demo data, generates statement with SHA-256, and filters union workers', async () => {
    const seedRes = await callApp(app, {
      method: 'POST',
      url: '/api/demo/seed',
      body: { today: '2026-11-14', include90DayWorker: true },
    });
    expect(seedRes.status).toBe(200);
    const { pradeepId, mamataId } = seedRes.body;

    // Statement JSON & PDF
    const stmtJson = await callApp(app, {
      method: 'POST',
      url: `/api/worker/${pradeepId}/statement?format=json`,
    });
    expect(stmtJson.status).toBe(200);
    expect(stmtJson.body.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(stmtJson.body.data.totals.earned).toBe(3900);
    expect(stmtJson.body.data.totals.advances).toBe(500);
    expect(stmtJson.body.data.totals.balance).toBe(3400);

    // Union dashboard: only consented workers (Pradeep & Mamata, NOT Raju)
    const unionAll = await callApp(app, { method: 'GET', url: '/api/union/workers' });
    expect(unionAll.body.workers.length).toBe(2);

    // 90+ filter
    const union90 = await callApp(app, { method: 'GET', url: '/api/union/workers?filter=90plus' });
    expect(union90.body.workers.length).toBe(1);
    expect(union90.body.workers[0].id).toBe(mamataId);

    // Review action
    const revRes = await callApp(app, {
      method: 'POST',
      url: `/api/union/workers/${mamataId}/review`,
      body: { status: 'reviewed', note: 'Verified 92 days' },
    });
    expect(revRes.status).toBe(200);
    expect(revRes.body.review.status).toBe('reviewed');
  });
});
