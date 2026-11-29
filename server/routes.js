import express from 'express';
import { z } from 'zod';
import {
  getClock,
  setClock,
  advanceClock,
  getWorkerById,
  listWorkers,
  getAllEntriesForWorker,
  getEngagementsByWorker,
  getStatementsForWorker,
  getLatestReviewForWorker,
  createOrUpdateReview,
} from './db.js';
import { weekSummary, balanceByContractor, rollingWorkdays } from './ledger.js';
import { startSession, handleTurn, getLanguagesRegistry } from './dialogue/engine.js';
import { generateStatementPdf } from './statement.js';
import { seedDemoData } from './seed.js';

export function createApiRouter(db) {
  const router = express.Router();

  router.get('/languages', (req, res) => {
    res.json(getLanguagesRegistry());
  });

  router.get('/workers', (req, res) => {
    const workers = listWorkers(db, { consentedOnly: false }).map((w) => ({
      id: w.id,
      name: w.name,
      phone: w.phone,
      language: w.language,
      unionConsent: Boolean(w.union_consent),
    }));
    res.json({ workers, today: getClock(db) });
  });

  const sessionSchema = z.object({
    sessionId: z.string().min(1),
    workerId: z.number().int().positive().nullable().optional(),
    language: z.string().optional(),
    callType: z.enum(['missed_call', 'evening', 'sunday']).optional(),
  });

  router.post('/session', (req, res) => {
    const parsed = sessionSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const reply = startSession(db, parsed.data);
    res.json({ ...reply, today: getClock(db) });
  });

  const turnSchema = z.object({
    sessionId: z.string().min(1),
    text: z.string().default(''),
    alternatives: z.array(z.string()).optional(),
    confidence: z.number().min(0).max(1).optional(),
    source: z.enum(['voice', 'text', 'keypad']).optional(),
    idempotencyKey: z.string().optional(),
  });

  router.post('/turn', (req, res) => {
    const parsed = turnSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const reply = handleTurn(db, parsed.data);
    res.json({ ...reply, today: getClock(db) });
  });

  router.get('/worker/:id/summary', (req, res) => {
    const workerId = Number(req.params.id);
    const worker = getWorkerById(db, workerId);
    if (!worker) return res.status(404).json({ error: 'Worker not found' });

    const today = getClock(db);
    const week = weekSummary(db, workerId, today);
    const balances = balanceByContractor(db, workerId);
    const rolling = rollingWorkdays(db, workerId, today);
    const review = getLatestReviewForWorker(db, workerId);
    const statements = getStatementsForWorker(db, workerId);

    res.json({
      worker: {
        id: worker.id,
        name: worker.name,
        phone: worker.phone,
        language: worker.language,
        unionConsent: Boolean(worker.union_consent),
      },
      today,
      week,
      balances,
      rolling,
      review,
      latestStatement: statements[0] || null,
    });
  });

  router.get('/worker/:id/record', (req, res) => {
    const workerId = Number(req.params.id);
    const worker = getWorkerById(db, workerId);
    if (!worker) return res.status(404).json({ error: 'Worker not found' });

    const engagements = getEngagementsByWorker(db, workerId);
    const entries = getAllEntriesForWorker(db, workerId);
    res.json({ worker: { id: worker.id, name: worker.name, phone: worker.phone }, engagements, entries });
  });

  router.post('/worker/:id/statement', async (req, res) => {
    const workerId = Number(req.params.id);
    const worker = getWorkerById(db, workerId);
    if (!worker) return res.status(404).json({ error: 'Worker not found' });

    const result = await generateStatementPdf(db, workerId);
    if (req.query.format === 'json') {
      return res.json({
        statementId: result.statementId,
        sha256: result.sha256,
        asOfDate: result.asOfDate,
        data: result.data,
      });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="gawah-statement-${workerId}-${result.asOfDate}.pdf"`);
    res.setHeader('X-Statement-SHA256', result.sha256);
    res.send(result.buffer);
  });

  // Union Dashboard endpoints (consented workers ONLY)
  router.get('/union/workers', (req, res) => {
    const q = String(req.query.q || '').toLowerCase().trim();
    const filter = String(req.query.filter || 'all');
    const today = getClock(db);

    const consented = listWorkers(db, { consentedOnly: true }).map((w) => {
      const balances = balanceByContractor(db, w.id);
      const rolling = rollingWorkdays(db, w.id, today);
      const review = getLatestReviewForWorker(db, w.id);
      return {
        id: w.id,
        name: w.name,
        phone: w.phone,
        language: w.language,
        daysWorked: balances.daysWorked,
        rollingDays: rolling.count,
        eligible90: rolling.eligibleForReviewPrompt,
        balance: balances.balance,
        engagements: balances.engagements,
        reviewStatus: review ? review.status : null,
        reviewNote: review ? review.note : null,
      };
    });

    let filtered = consented;
    if (q) {
      filtered = filtered.filter(
        (w) =>
          w.name.toLowerCase().includes(q) ||
          w.phone.includes(q) ||
          w.engagements.some(
            (e) => e.contractorName.toLowerCase().includes(q) || e.site.toLowerCase().includes(q)
          )
      );
    }
    if (filter === 'reviews') {
      filtered = filtered.filter((w) => w.reviewStatus === 'requested');
    } else if (filter === '90plus') {
      filtered = filtered.filter((w) => w.rollingDays >= 90);
    }

    res.json({ workers: filtered, today });
  });

  router.get('/union/workers/:id', (req, res) => {
    const workerId = Number(req.params.id);
    const worker = getWorkerById(db, workerId);
    if (!worker || !worker.union_consent) {
      return res.status(404).json({ error: 'Consented worker not found' });
    }
    const today = getClock(db);
    const balances = balanceByContractor(db, workerId);
    const rolling = rollingWorkdays(db, workerId, today);
    const entries = getAllEntriesForWorker(db, workerId);
    const review = getLatestReviewForWorker(db, workerId);
    const statements = getStatementsForWorker(db, workerId);
    res.json({
      worker: {
        id: worker.id,
        name: worker.name,
        phone: worker.phone,
        language: worker.language,
        unionConsent: true,
      },
      today,
      balances,
      rolling,
      entries,
      review,
      latestStatement: statements[0] || null,
    });
  });

  const reviewSchema = z.object({
    status: z.enum(['requested', 'reviewed', 'needs_info']),
    note: z.string().optional(),
  });

  router.post('/union/workers/:id/review', (req, res) => {
    const workerId = Number(req.params.id);
    const worker = getWorkerById(db, workerId);
    if (!worker || !worker.union_consent) {
      return res.status(404).json({ error: 'Consented worker not found' });
    }
    const parsed = reviewSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const rolling = rollingWorkdays(db, workerId, getClock(db));
    const review = createOrUpdateReview(db, {
      workerId,
      status: parsed.data.status,
      note: parsed.data.note || null,
      workdaysCount: rolling.count,
    });
    res.json({ review });
  });

  // Demo Panel endpoints
  router.get('/demo/clock', (req, res) => {
    res.json({ today: getClock(db) });
  });

  const clockSchema = z.object({
    today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    advanceDays: z.number().int().optional(),
  });

  router.post('/demo/clock', (req, res) => {
    const parsed = clockSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    let next = getClock(db);
    if (parsed.data.today) next = setClock(db, parsed.data.today);
    else if (parsed.data.advanceDays) next = advanceClock(db, parsed.data.advanceDays);
    res.json({ today: next });
  });

  router.post('/demo/seed', (req, res) => {
    const seeded = seedDemoData(db, {
      today: req.body?.today || '2026-11-14',
      include90DayWorker: req.body?.include90DayWorker ?? true,
    });
    res.json({
      ok: true,
      today: seeded.today,
      pradeepId: seeded.pradeep.id,
      mamataId: seeded.mamata?.id || null,
    });
  });

  return router;
}
