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

  // Server-side TTS proxy so all Indian languages speak in real native voices even when OS lacks local voices
  const TTS_LANG_MAP = {
    'en-IN': 'en-IN',
    'hi-IN': 'hi',
    'bn-IN': 'bn',
    'or-IN': 'or',
    'te-IN': 'te',
    'ta-IN': 'ta',
    'ml-IN': 'ml',
    'kn-IN': 'kn',
    'mr-IN': 'mr',
    'gu-IN': 'gu',
    'pa-IN': 'pa',
  };

  // Odia -> Devanagari phonetic mapping so TTS pronounces Odia accurately via Hindi voice
  function odiaToDevanagari(str) {
    const map = {
      'ଅ':'अ','ଆ':'आ','ଇ':'इ','ଈ':'ई','ଉ':'उ','ଊ':'ऊ','ଋ':'ऋ','ଏ':'ए','ଐ':'ऐ','ଓ':'ओ','औ':'औ',
      'ା':'ा','ି':'ि','ୀ':'ी','ୁ':'ु','ূ':'ू','ୃ':'ृ','େ':'े','ୈ':'ै','ୋ':'ो','ୌ':'ौ',
      'ଂ':'ं','ଃ':'ः','ଁ':'ँ','୍':'्',
      'କ':'क','ଖ':'ख','ଗ':'ग','ଘ':'घ','ଙ':'ङ',
      'ଚ':'च','ଛ':'छ','ଜ':'ज','ଝ':'झ','ଞ':'ञ',
      'ଟ':'ट','ଠ':'ठ','ଡ':'ड','ଢ':'ढ','ଣ':'ण',
      'ତ':'त','ଥ':'थ','ଦ':'द','ଧ':'ध','ନ':'न',
      'ପ':'प','ਫ':'फ','ଫ':'फ','ବ':'ब','ଭ':'भ','ମ':'म',
      'ଯ':'य','ୟ':'य','ର':'र','ଲ':'ल','ଳ':'ल','ଵ':'व','ୱ':'व',
      'ଶ':'श','ଷ':'ष','ସ':'स','ହ':'ह','ଡ଼':'ड़','ଢ଼':'ढ़',
      '।':'।','୦':'0','୧':'1','୨':'2','୩':'3','୪':'4','୫':'5','୬':'6','୭':'7','૮':'8','୯':'9',
    };
    return String(str).replace(/./g, (ch) => map[ch] ?? ch);
  }

  router.get('/tts', async (req, res) => {
    const lang = String(req.query.lang || 'en-IN');
    let text = String(req.query.text || '').slice(0, 200).trim();
    if (!text) return res.status(400).json({ error: 'Missing text' });
    let tl = TTS_LANG_MAP[lang] || lang.split('-')[0] || 'en';
    if (lang === 'or-IN' || tl === 'or') {
      text = odiaToDevanagari(text);
      tl = 'hi';
    }
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
    try {
      const upstream = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (!upstream.ok) return res.status(502).json({ error: 'TTS upstream failed' });
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'TTS unavailable' });
    }
  });

  router.post('/transcribe', async (req, res) => {
    const groqKey = process.env.GROQ_API_KEY && process.env.GROQ_API_KEY !== 'your-key-here' ? process.env.GROQ_API_KEY : null;
    const openaiKey = process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'your-key-here' ? process.env.OPENAI_API_KEY : null;

    if (!groqKey && !openaiKey) {
      return res.json({ ok: false, error: 'key not set' });
    }

    const { audioBase64, mimeType = 'audio/webm', language = 'hi-IN' } = req.body || {};
    if (!audioBase64) return res.status(400).json({ ok: false, error: 'Missing audioBase64' });

    const buffer = Buffer.from(audioBase64, 'base64');
    const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : 'webm';
    const langPrefix = String(language).split('-')[0].toLowerCase();

    const callWhisper = async (endpoint, apiKey, model) => {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: mimeType }), `audio.${ext}`);
      form.append('model', model);
      if (langPrefix && langPrefix !== 'or') {
        form.append('language', langPrefix);
      }
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      if (!r.ok) {
        const errText = await r.text();
        throw new Error(`Whisper ${model} failed (${r.status}): ${errText}`);
      }
      return r.json();
    };

    try {
      let data = null;
      let provider = null;
      if (groqKey) {
        try {
          data = await callWhisper('https://api.groq.com/openai/v1/audio/transcriptions', groqKey, 'whisper-large-v3');
          provider = 'groq-whisper-large-v3';
        } catch (err) {
          if (!openaiKey) throw err;
        }
      }
      if (!data && openaiKey) {
        data = await callWhisper('https://api.openai.com/v1/audio/transcriptions', openaiKey, 'whisper-1');
        provider = 'openai-whisper-1';
      }
      res.json({
        ok: true,
        transcript: (data?.text || '').trim(),
        confidence: 0.9,
        provider,
      });
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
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
