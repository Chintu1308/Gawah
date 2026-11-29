import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATES } from './states.js';
import { parseUtterance, extractNumbers, normaliseContractorKey, normaliseText } from '../parser/index.js';
import {
  getClock,
  getWorkerById,
  getWorkerByPhone,
  createWorker,
  createEngagement,
  getActiveEngagement,
  findEngagementByContractorKey,
  insertEntry,
  getLatestEntryForDateAndKind,
  saveDraft,
  getDraft,
  getLatestUnconfirmedDraftForWorker,
  deleteDraft,
  createOrUpdateReview,
} from '../db.js';
import { weekSummary, balanceByContractor, rollingWorkdays } from '../ledger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LANGUAGES = JSON.parse(fs.readFileSync(path.join(__dirname, '../languages.json'), 'utf8'));

export function getLanguagesRegistry() {
  return LANGUAGES;
}

function formatTemplate(tpl, vars = {}) {
  return String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''));
}

function reply(langCode, key, vars = {}, extra = {}) {
  const lang = LANGUAGES[langCode] && !LANGUAGES[langCode].stub ? LANGUAGES[langCode] : LANGUAGES['hi-IN'];
  const en = LANGUAGES['en-IN'];
  const show = formatTemplate(lang.strings[key] || en.strings[key] || key, vars);
  const subtitleEn = formatTemplate(en.strings[key] || show, vars);
  return {
    say: show,
    show,
    subtitleEn,
    expects: extra.expects || 'VOICE_OR_TEXT',
    card: extra.card || null,
    openKeypad: Boolean(extra.openKeypad),
    ttsRate: extra.ttsRate || null,
    repeatLast: Boolean(extra.repeatLast),
    state: extra.state,
    workerId: extra.workerId ?? null,
    action: extra.action || null,
  };
}

function dayKindLabel(kind) {
  if (kind === 'full') return 'full day';
  if (kind === 'half') return 'half day';
  if (kind === 'none') return 'no work';
  if (kind === 'overtime') return 'overtime';
  return kind || 'work';
}

function formatDateLabel(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function startSession(db, { sessionId, workerId = null, language = null, callType = 'missed_call' }) {
  const today = getClock(db);
  const explicitLang = language && LANGUAGES[language] && !LANGUAGES[language].stub ? language : null;
  const lang = explicitLang || 'hi-IN';

  if (!workerId) {
    const payload = { language: lang, reg: {}, failedHearings: 0, lastReply: null };
    saveDraft(db, { sessionId, workerId: null, state: STATES.REGISTER_NAME, payload });
    const res = reply(lang, 'reg_name', {}, { state: STATES.REGISTER_NAME, expects: 'TEXT' });
    payload.lastReply = res;
    saveDraft(db, { sessionId, workerId: null, state: STATES.REGISTER_NAME, payload });
    return res;
  }

  const worker = getWorkerById(db, workerId);
  if (!worker) {
    return startSession(db, { sessionId, workerId: null, language: lang, callType });
  }

  const workerLang = explicitLang || worker.language || lang;

  // Check if there is an unconfirmed draft from a dropped call
  const oldDraft = getLatestUnconfirmedDraftForWorker(db, worker.id);
  if (
    oldDraft &&
    oldDraft.session_id !== sessionId &&
    (oldDraft.state === STATES.ENTRY_CONFIRM || oldDraft.state === STATES.CORRECTION_CONFIRM) &&
    oldDraft.payload?.pending
  ) {
    const p = oldDraft.payload.pending;
    const summary = `${p.date || today}: ${p.dayKind || p.moneyKind || 'entry'} Rs ${p.wageAmount || p.moneyAmount || 0}`;
    const payload = {
      language: workerLang,
      workerId: worker.id,
      failedHearings: 0,
      pending: p,
      queryType: 'RESUME_DRAFT',
      oldDraftSessionId: oldDraft.session_id,
    };
    saveDraft(db, { sessionId, workerId: worker.id, state: STATES.QUERY, payload });
    const res = reply(workerLang, 'draft_resume', { summary }, {
      state: STATES.QUERY,
      workerId: worker.id,
      expects: 'YES_NO',
    });
    payload.lastReply = res;
    saveDraft(db, { sessionId, workerId: worker.id, state: STATES.QUERY, payload });
    return res;
  }

  let res;
  if (callType === 'sunday') {
    const week = weekSummary(db, worker.id, today);
    res = reply(
      workerLang,
      'sunday_summary',
      {
        days: week.daysWorked,
        earned: week.earned,
        advances: week.advances,
        balance: week.balance,
      },
      { state: STATES.IDLE, workerId: worker.id, expects: 'VOICE_OR_TEXT' }
    );
  } else if (callType === 'evening') {
    res = reply(workerLang, 'evening_prompt', {}, { state: STATES.IDLE, workerId: worker.id, expects: 'VOICE_OR_TEXT' });
  } else {
    res = reply(workerLang, 'idle_greeting', { name: worker.name }, { state: STATES.IDLE, workerId: worker.id, expects: 'VOICE_OR_TEXT' });
  }

  saveDraft(db, {
    sessionId,
    workerId: worker.id,
    state: STATES.IDLE,
    payload: { language: workerLang, workerId: worker.id, failedHearings: 0, lastReply: res },
  });
  return res;
}

export function handleTurn(
  db,
  { sessionId, text = '', alternatives = [], confidence = 1.0, source = 'voice', idempotencyKey = null }
) {
  const draft = getDraft(db, sessionId);
  if (!draft) {
    return startSession(db, { sessionId });
  }

  const today = getClock(db);
  const payload = draft.payload || {};
  const lang = payload.language || 'hi-IN';
  const workerId = draft.worker_id || payload.workerId || null;
  const state = draft.state;

  const parsed = parseUtterance({
    text,
    alternatives,
    today,
    expected: state === STATES.REGISTER_WAGE ? 'WAGE' : state === STATES.PIN ? 'PIN' : state === STATES.REGISTER_PHONE ? 'PHONE' : null,
  });

  // Handle global Repeat / Slower commands
  if (parsed.intent === 'REPEAT' && payload.lastReply) {
    return { ...payload.lastReply, repeatLast: true };
  }
  if (parsed.intent === 'SLOWER' && payload.lastReply) {
    return { ...payload.lastReply, ttsRate: 0.7 };
  }

  // Confidence gate (< 0.45) for voice input
  if (source === 'voice' && confidence < 0.45) {
    const fails = (payload.failedHearings || 0) + 1;
    payload.failedHearings = fails;
    if (fails >= 2) {
      saveDraft(db, { sessionId, workerId, state, payload });
      return reply(lang, 'open_keypad', {}, {
        state: STATES.FAILED_HEARING,
        workerId,
        expects: 'KEYPAD_DAY',
        openKeypad: true,
      });
    }
    saveDraft(db, { sessionId, workerId, state, payload });
    return reply(lang, 'low_confidence', {}, {
      state,
      workerId,
      expects: 'VOICE_OR_TEXT',
    });
  }

  // Spoken YES with confidence < 0.6 is NOT accepted
  if (source === 'voice' && parsed.intent === 'CONFIRM_YES' && confidence < 0.6) {
    return reply(lang, 'low_confidence_yes', {}, {
      state,
      workerId,
      expects: 'KEYPAD_YES_NO',
      openKeypad: true,
    });
  }

  // Reset failedHearings on clear input
  payload.failedHearings = 0;

  // --- REGISTRATION FLOW ---
  if (state === STATES.REGISTER_NAME) {
    payload.reg = payload.reg || {};
    payload.reg.name = text.trim();
    const nextState = payload.editingFromConfirm ? STATES.REGISTER_CONFIRM : STATES.REGISTER_CONTRACTOR;
    payload.editingFromConfirm = false;
    const res =
      nextState === STATES.REGISTER_CONFIRM
        ? buildRegisterConfirmReply(lang, payload.reg)
        : reply(lang, 'reg_contractor', {}, { state: nextState, expects: 'TEXT' });
    payload.lastReply = res;
    saveDraft(db, { sessionId, workerId: null, state: nextState, payload });
    return res;
  }

  if (state === STATES.REGISTER_CONTRACTOR) {
    payload.reg = payload.reg || {};
    const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
    const rawContractor = (parts[0] || text).replace(/\b(thekedar|contractor)\b/gi, '').trim();
    const rawSite = (parts[1] || 'Main Site').replace(/\b(site|wali)\b/gi, '').trim();
    payload.reg.contractorName = rawContractor || 'Contractor';
    payload.reg.contractorKey = normaliseContractorKey(payload.reg.contractorName) || 'contractor';
    payload.reg.site = rawSite || 'Main Site';

    const nextState = payload.editingFromConfirm ? STATES.REGISTER_CONFIRM : STATES.REGISTER_WAGE;
    payload.editingFromConfirm = false;
    const res =
      nextState === STATES.REGISTER_CONFIRM
        ? buildRegisterConfirmReply(lang, payload.reg)
        : reply(lang, 'reg_wage', {}, { state: nextState, expects: 'NUMBER' });
    payload.lastReply = res;
    saveDraft(db, { sessionId, workerId: null, state: nextState, payload });
    return res;
  }

  if (state === STATES.REGISTER_WAGE) {
    const nums = extractNumbers(text);
    const wage = nums.length > 0 ? nums[0] : Number(String(text).replace(/\D/g, ''));
    if (!wage || wage <= 0) {
      return reply(lang, 'reg_wage', {}, { state: STATES.REGISTER_WAGE, expects: 'NUMBER' });
    }
    payload.reg.dailyWage = wage;
    const nextState = payload.editingFromConfirm ? STATES.REGISTER_CONFIRM : STATES.REGISTER_PHONE;
    payload.editingFromConfirm = false;
    const res =
      nextState === STATES.REGISTER_CONFIRM
        ? buildRegisterConfirmReply(lang, payload.reg)
        : reply(lang, 'reg_phone', {}, { state: nextState, expects: 'KEYPAD_PHONE' });
    payload.lastReply = res;
    saveDraft(db, { sessionId, workerId: null, state: nextState, payload });
    return res;
  }

  if (state === STATES.REGISTER_PHONE) {
    const digits = String(text).replace(/\D/g, '').slice(-10);
    if (digits.length < 10) {
      return reply(lang, 'reg_phone', {}, { state: STATES.REGISTER_PHONE, expects: 'KEYPAD_PHONE', openKeypad: true });
    }
    payload.reg.phone = digits;
    const res = buildRegisterConfirmReply(lang, payload.reg);
    payload.lastReply = res;
    saveDraft(db, { sessionId, workerId: null, state: STATES.REGISTER_CONFIRM, payload });
    return res;
  }

  if (state === STATES.REGISTER_CONFIRM) {
    if (parsed.intent === 'CONFIRM_YES') {
      const res = reply(lang, 'reg_consent', {}, { state: STATES.CONSENT, expects: 'YES_NO' });
      payload.lastReply = res;
      saveDraft(db, { sessionId, workerId: null, state: STATES.CONSENT, payload });
      return res;
    }
    if (parsed.intent === 'CONFIRM_NO') {
      const res = reply(lang, 'reg_edit_which', {}, { state: STATES.REGISTER_EDIT_FIELD, expects: 'TEXT' });
      payload.lastReply = res;
      saveDraft(db, { sessionId, workerId: null, state: STATES.REGISTER_EDIT_FIELD, payload });
      return res;
    }
    return buildRegisterConfirmReply(lang, payload.reg);
  }

  if (state === STATES.REGISTER_EDIT_FIELD) {
    const norm = normaliseText(text);
    payload.editingFromConfirm = true;
    let nextState = STATES.REGISTER_NAME;
    let key = 'reg_name';
    if (/\b(thekedar|contractor|site)\b/.test(norm)) {
      nextState = STATES.REGISTER_CONTRACTOR;
      key = 'reg_contractor';
    } else if (/\b(mazdoori|wage|rate|paisa)\b/.test(norm)) {
      nextState = STATES.REGISTER_WAGE;
      key = 'reg_wage';
    } else if (/\b(phone|mobile|number)\b/.test(norm)) {
      nextState = STATES.REGISTER_PHONE;
      key = 'reg_phone';
    }
    const res = reply(lang, key, {}, { state: nextState, expects: 'TEXT' });
    payload.lastReply = res;
    saveDraft(db, { sessionId, workerId: null, state: nextState, payload });
    return res;
  }

  if (state === STATES.CONSENT) {
    if (parsed.intent === 'CONFIRM_YES') {
      payload.reg.unionConsent = true;
    } else if (parsed.intent === 'CONFIRM_NO') {
      payload.reg.unionConsent = false;
    } else {
      return reply(lang, 'reg_consent', {}, { state: STATES.CONSENT, expects: 'YES_NO' });
    }
    const res = reply(lang, 'reg_pin', {}, { state: STATES.PIN, expects: 'KEYPAD_PIN', openKeypad: true });
    payload.lastReply = res;
    saveDraft(db, { sessionId, workerId: null, state: STATES.PIN, payload });
    return res;
  }

  if (state === STATES.PIN) {
    const pin = String(text).replace(/\D/g, '').slice(0, 4);
    if (pin.length !== 4) {
      return reply(lang, 'reg_pin', {}, { state: STATES.PIN, expects: 'KEYPAD_PIN', openKeypad: true });
    }
    // Save worker & engagement ONLY NOW!
    const existing = getWorkerByPhone(db, payload.reg.phone);
    const worker =
      existing ||
      createWorker(db, {
        name: payload.reg.name,
        phone: payload.reg.phone,
        language: lang,
        pin,
        unionConsent: payload.reg.unionConsent,
      });

    if (!getActiveEngagement(db, worker.id)) {
      createEngagement(db, {
        workerId: worker.id,
        contractorName: payload.reg.contractorName,
        contractorKey: payload.reg.contractorKey,
        site: payload.reg.site,
        dailyWage: payload.reg.dailyWage,
        startedAt: today,
      });
    }

    const res = reply(lang, 'reg_done', { name: worker.name }, {
      state: STATES.IDLE,
      workerId: worker.id,
      expects: 'VOICE_OR_TEXT',
    });
    saveDraft(db, {
      sessionId,
      workerId: worker.id,
      state: STATES.IDLE,
      payload: { language: lang, workerId: worker.id, failedHearings: 0, lastReply: res },
    });
    return res;
  }

  // Ensure worker exists for post-registration states
  const worker = workerId ? getWorkerById(db, workerId) : null;
  if (!worker) {
    return startSession(db, { sessionId, workerId: null, language: lang });
  }
  const activeEng = getActiveEngagement(db, worker.id);

  // --- ENTRY_CONFIRM ---
  if (state === STATES.ENTRY_CONFIRM) {
    const p = payload.pending;

    // Allow inline modification during read-back ("Nahi, aadha din" or "Nahi, teen sau")
    if (parsed.intent === 'CORRECTION' || (parsed.intent === 'LOG_WORK_OR_MONEY' && (parsed.slots.dayKind || parsed.slots.amount))) {
      if (parsed.slots.dayKind) {
        p.dayKind = parsed.slots.dayKind;
        p.wageAmount =
          p.dayKind === 'full' ? activeEng.daily_wage : p.dayKind === 'half' ? Math.round(activeEng.daily_wage / 2) : 0;
      }
      if (parsed.slots.amount !== null && parsed.slots.amount !== undefined) {
        p.moneyAmount = parsed.slots.amount;
        if (parsed.slots.moneyKind) p.moneyKind = parsed.slots.moneyKind;
      }
      const res = buildEntryConfirmReply(lang, activeEng, p);
      payload.lastReply = res;
      saveDraft(db, { sessionId, workerId: worker.id, state: STATES.ENTRY_CONFIRM, payload });
      return res;
    }

    if (parsed.intent === 'CONFIRM_NO') {
      deleteDraft(db, sessionId);
      const res = reply(lang, 'evening_prompt', {}, { state: STATES.IDLE, workerId: worker.id });
      saveDraft(db, {
        sessionId,
        workerId: worker.id,
        state: STATES.IDLE,
        payload: { language: lang, workerId: worker.id, lastReply: res },
      });
      return res;
    }

    if (parsed.intent === 'CONFIRM_YES') {
      // Check if advance > 3x daily wage and needs second yes!
      if (p.moneyKind === 'advance' && p.moneyAmount > 3 * activeEng.daily_wage && !p.highAdvanceConfirmed) {
        p.highAdvanceConfirmed = true;
        payload.queryType = 'HIGH_ADVANCE_CONFIRM';
        const res = reply(lang, 'high_advance_confirm', { amount: p.moneyAmount }, {
          state: STATES.QUERY,
          workerId: worker.id,
          expects: 'YES_NO',
          card: buildEntryCard(activeEng, p),
        });
        payload.lastReply = res;
        saveDraft(db, { sessionId, workerId: worker.id, state: STATES.QUERY, payload });
        return res;
      }

      return commitPendingEntry(db, { sessionId, worker, activeEng, p, lang, today, idempotencyKey });
    }

    return buildEntryConfirmReply(lang, activeEng, p);
  }

  // --- CORRECTION_CONFIRM ---
  if (state === STATES.CORRECTION_CONFIRM) {
    const c = payload.pendingCorrection;
    if (parsed.intent === 'CONFIRM_YES') {
      const baseKey = idempotencyKey || `${sessionId}-${c.date}-${c.newKind}-${Date.now()}`;
      insertEntry(db, {
        workerId: worker.id,
        engagementId: c.engagementId,
        workDate: c.date,
        kind: c.newKind,
        amount: c.newAmount,
        version: c.oldVersion + 1,
        supersedesId: c.oldId,
        transcript: c.transcript,
        confidence: c.confidence,
        idempotencyKey: baseKey,
      });
      const res = reply(lang, 'correction_saved', {}, {
        state: STATES.IDLE,
        workerId: worker.id,
      });
      saveDraft(db, {
        sessionId,
        workerId: worker.id,
        state: STATES.IDLE,
        payload: { language: lang, workerId: worker.id, lastReply: res },
      });
      return res;
    }
    if (parsed.intent === 'CONFIRM_NO') {
      const res = reply(lang, 'idle_greeting', { name: worker.name }, { state: STATES.IDLE, workerId: worker.id });
      saveDraft(db, {
        sessionId,
        workerId: worker.id,
        state: STATES.IDLE,
        payload: { language: lang, workerId: worker.id, lastReply: res },
      });
      return res;
    }
  }

  // --- QUERY SUB-STATES ---
  if (state === STATES.QUERY) {
    const qType = payload.queryType;

    if (qType === 'HIGH_ADVANCE_CONFIRM') {
      const p = payload.pending;
      if (parsed.intent === 'CONFIRM_YES') {
        return commitPendingEntry(db, { sessionId, worker, activeEng, p, lang, today, idempotencyKey });
      }
      // Worker says "Nahi, teen sau" -> update amount & re-confirm!
      if (parsed.slots?.amount) {
        p.moneyAmount = parsed.slots.amount;
        p.highAdvanceConfirmed = false;
        const res = buildEntryConfirmReply(lang, activeEng, p);
        payload.lastReply = res;
        saveDraft(db, { sessionId, workerId: worker.id, state: STATES.ENTRY_CONFIRM, payload });
        return res;
      }
      if (parsed.intent === 'CONFIRM_NO') {
        const res = reply(lang, 'evening_prompt', {}, { state: STATES.IDLE, workerId: worker.id });
        saveDraft(db, {
          sessionId,
          workerId: worker.id,
          state: STATES.IDLE,
          payload: { language: lang, workerId: worker.id, lastReply: res },
        });
        return res;
      }
    }

    if (qType === 'AMOUNT_KIND') {
      const norm = normaliseText(text);
      const p = payload.pending;
      if (/\b(advance|peshgi|udhaar|1)\b/.test(norm)) {
        p.moneyKind = 'advance';
      } else if (/\b(bhugtaan|bhugtan|payment|mila|2)\b/.test(norm)) {
        p.moneyKind = 'payment';
      } else {
        return reply(lang, 'ask_advance_or_payment', { amount: p.moneyAmount }, { state: STATES.QUERY, workerId: worker.id });
      }
      const res = buildEntryConfirmReply(lang, activeEng, p);
      payload.lastReply = res;
      saveDraft(db, { sessionId, workerId: worker.id, state: STATES.ENTRY_CONFIRM, payload });
      return res;
    }

    if (qType === 'NUMBER_CHOICE') {
      const nums = extractNumbers(text);
      const p = payload.pending;
      if (nums.length > 0 && payload.options.includes(nums[0])) {
        p.moneyAmount = nums[0];
        if (!p.moneyKind) p.moneyKind = 'advance';
        const res = buildEntryConfirmReply(lang, activeEng, p);
        payload.lastReply = res;
        saveDraft(db, { sessionId, workerId: worker.id, state: STATES.ENTRY_CONFIRM, payload });
        return res;
      }
      return reply(
        lang,
        'ask_number_choice',
        { opt1: payload.options[0], opt2: payload.options[1] },
        { state: STATES.QUERY, workerId: worker.id }
      );
    }

    if (qType === 'NEW_ENGAGEMENT_CONFIRM') {
      if (parsed.intent === 'CONFIRM_YES') {
        const ne = payload.pendingNewEng;
        createEngagement(db, {
          workerId: worker.id,
          contractorName: ne.contractorName,
          contractorKey: ne.contractorKey,
          site: ne.site || 'Site',
          dailyWage: ne.dailyWage,
          startedAt: ne.startDate,
        });
        const res = reply(lang, 'new_eng_saved', { contractor: ne.contractorName }, {
          state: STATES.IDLE,
          workerId: worker.id,
        });
        saveDraft(db, {
          sessionId,
          workerId: worker.id,
          state: STATES.IDLE,
          payload: { language: lang, workerId: worker.id, lastReply: res },
        });
        return res;
      }
      const res = reply(lang, 'idle_greeting', { name: worker.name }, { state: STATES.IDLE, workerId: worker.id });
      saveDraft(db, {
        sessionId,
        workerId: worker.id,
        state: STATES.IDLE,
        payload: { language: lang, workerId: worker.id, lastReply: res },
      });
      return res;
    }

    if (qType === 'NINETY_DAY_REVIEW') {
      if (parsed.intent === 'CONFIRM_YES') {
        const roll = rollingWorkdays(db, worker.id, today);
        createOrUpdateReview(db, {
          workerId: worker.id,
          status: 'requested',
          workdaysCount: roll.count,
        });
        const res = reply(lang, 'ninety_day_sent', {}, {
          state: STATES.IDLE,
          workerId: worker.id,
          action: 'REVIEW_REQUESTED',
        });
        saveDraft(db, {
          sessionId,
          workerId: worker.id,
          state: STATES.IDLE,
          payload: { language: lang, workerId: worker.id, lastReply: res },
        });
        return res;
      }
    }

    if (qType === 'RESUME_DRAFT') {
      if (parsed.intent === 'CONFIRM_YES') {
        const p = payload.pending;
        if (payload.oldDraftSessionId) deleteDraft(db, payload.oldDraftSessionId);
        return commitPendingEntry(db, { sessionId, worker, activeEng, p, lang, today, idempotencyKey });
      }
      if (payload.oldDraftSessionId) deleteDraft(db, payload.oldDraftSessionId);
      const res = reply(lang, 'evening_prompt', {}, { state: STATES.IDLE, workerId: worker.id });
      saveDraft(db, {
        sessionId,
        workerId: worker.id,
        state: STATES.IDLE,
        payload: { language: lang, workerId: worker.id, lastReply: res },
      });
      return res;
    }
  }

  // --- IDLE STATE ---
  // 1. Refuse future date on work/money entry
  if (parsed.intent === 'LOG_WORK_OR_MONEY' && parsed.slots.isFutureDate) {
    return reply(lang, 'future_date_refused', {}, { state: STATES.IDLE, workerId: worker.id });
  }

  // 2. Statement request
  if (parsed.intent === 'STATEMENT') {
    const roll = rollingWorkdays(db, worker.id, today);
    const bal = balanceByContractor(db, worker.id);
    if (roll.eligibleForReviewPrompt) {
      payload.queryType = 'NINETY_DAY_REVIEW';
      const res = reply(lang, 'ninety_day_prompt', {}, {
        state: STATES.QUERY,
        workerId: worker.id,
        expects: 'YES_NO',
        action: 'GENERATE_STATEMENT',
      });
      saveDraft(db, { sessionId, workerId: worker.id, state: STATES.QUERY, payload });
      return res;
    }
    const res = reply(
      lang,
      'statement_ready',
      { days: bal.daysWorked, balance: bal.balance },
      { state: STATES.IDLE, workerId: worker.id, action: 'GENERATE_STATEMENT' }
    );
    saveDraft(db, {
      sessionId,
      workerId: worker.id,
      state: STATES.IDLE,
      payload: { language: lang, workerId: worker.id, lastReply: res },
    });
    return res;
  }

  // 3. New engagement ("Kal se Suresh thekedar, Gachibowli, saat sau roz")
  if (parsed.intent === 'NEW_ENGAGEMENT') {
    const ne = parsed.slots;
    payload.queryType = 'NEW_ENGAGEMENT_CONFIRM';
    payload.pendingNewEng = ne;
    const res = reply(
      lang,
      'new_eng_confirm',
      { contractor: ne.contractorName || 'New Contractor', site: ne.site || 'Site', wage: ne.dailyWage || activeEng?.daily_wage || 650 },
      { state: STATES.QUERY, workerId: worker.id, expects: 'YES_NO' }
    );
    saveDraft(db, { sessionId, workerId: worker.id, state: STATES.QUERY, payload });
    return res;
  }

  // 4. Balance / days query
  if (parsed.intent === 'QUERY_BALANCE') {
    const bal = balanceByContractor(db, worker.id);
    let target = bal;
    let startDate = activeEng?.started_at || today;
    if (parsed.slots.queryTargetContractor) {
      const eng = findEngagementByContractorKey(db, worker.id, parsed.slots.queryTargetContractor);
      if (eng) {
        const found = bal.engagements.find((e) => e.engagementId === eng.id);
        if (found) {
          target = found;
          startDate = eng.started_at;
        }
      }
    }
    const res = reply(
      lang,
      'query_summary',
      {
        startDate: formatDateLabel(startDate),
        days: target.daysWorked,
        earned: target.earned,
        advances: target.advances,
        payments: target.payments,
        balance: target.balance,
      },
      { state: STATES.IDLE, workerId: worker.id }
    );
    saveDraft(db, {
      sessionId,
      workerId: worker.id,
      state: STATES.IDLE,
      payload: { language: lang, workerId: worker.id, lastReply: res },
    });
    return res;
  }

  // 5. Correction ("Kal wala galat hai, kal aadha din tha")
  if (parsed.intent === 'CORRECTION') {
    const targetDate = parsed.slots.date || today;
    const existing = getLatestEntryForDateAndKind(db, worker.id, targetDate, ['full', 'half', 'none']);
    if (existing) {
      const newKind = parsed.slots.dayKind || 'half';
      const newAmount =
        newKind === 'full' ? activeEng.daily_wage : newKind === 'half' ? Math.round(activeEng.daily_wage / 2) : 0;
      payload.pendingCorrection = {
        engagementId: existing.engagement_id,
        date: targetDate,
        oldId: existing.id,
        oldVersion: existing.version,
        oldKind: existing.kind,
        oldAmount: existing.amount,
        newKind,
        newAmount,
        transcript: text,
        confidence,
      };
      const res = reply(
        lang,
        'correction_confirm',
        {
          dateLabel: formatDateLabel(targetDate),
          oldLabel: dayKindLabel(existing.kind),
          oldAmount: existing.amount,
          newLabel: dayKindLabel(newKind),
          newAmount,
        },
        { state: STATES.CORRECTION_CONFIRM, workerId: worker.id, expects: 'YES_NO' }
      );
      payload.lastReply = res;
      saveDraft(db, { sessionId, workerId: worker.id, state: STATES.CORRECTION_CONFIRM, payload });
      return res;
    }
  }

  // 6. Log work / money
  if (parsed.intent === 'LOG_WORK_OR_MONEY') {
    const s = parsed.slots;
    const wageAmount =
      s.dayKind === 'full'
        ? activeEng.daily_wage
        : s.dayKind === 'half'
          ? Math.round(activeEng.daily_wage / 2)
          : s.overtimeHours > 0
            ? Math.round((activeEng.daily_wage / 8) * s.overtimeHours)
            : 0;

    const pending = {
      date: s.date || today,
      dayKind: s.dayKind,
      overtimeHours: s.overtimeHours || 0,
      wageAmount,
      moneyKind: s.moneyKind,
      moneyAmount: s.amount || 0,
      transcript: text,
      confidence,
    };
    payload.pending = pending;

    // Check ambiguities
    const numAmb = parsed.ambiguities.find((a) => a.type === 'NUMBER_ALTERNATIVES');
    if (numAmb) {
      payload.queryType = 'NUMBER_CHOICE';
      payload.options = numAmb.options;
      const res = reply(
        lang,
        'ask_number_choice',
        { opt1: numAmb.options[0], opt2: numAmb.options[1] },
        { state: STATES.QUERY, workerId: worker.id }
      );
      saveDraft(db, { sessionId, workerId: worker.id, state: STATES.QUERY, payload });
      return res;
    }

    const kindAmb = parsed.ambiguities.find((a) => a.type === 'AMOUNT_KIND_AMBIGUOUS');
    if (kindAmb) {
      payload.queryType = 'AMOUNT_KIND';
      const res = reply(lang, 'ask_advance_or_payment', { amount: kindAmb.amount }, { state: STATES.QUERY, workerId: worker.id });
      saveDraft(db, { sessionId, workerId: worker.id, state: STATES.QUERY, payload });
      return res;
    }

    const res = buildEntryConfirmReply(lang, activeEng, pending);
    payload.lastReply = res;
    saveDraft(db, { sessionId, workerId: worker.id, state: STATES.ENTRY_CONFIRM, payload });
    return res;
  }

  // Fallback
  const res = reply(lang, 'idle_greeting', { name: worker.name }, { state: STATES.IDLE, workerId: worker.id });
  return res;
}

function buildRegisterConfirmReply(lang, reg) {
  return reply(
    lang,
    'reg_confirm',
    {
      name: reg.name,
      contractor: reg.contractorName,
      site: reg.site,
      wage: reg.dailyWage,
      phone: reg.phone,
    },
    { state: STATES.REGISTER_CONFIRM, expects: 'YES_NO' }
  );
}

function buildEntryCard(eng, p) {
  return {
    date: p.date,
    dateLabel: formatDateLabel(p.date),
    site: eng.site,
    contractor: eng.contractor_name,
    dayKind: p.dayKind || (p.overtimeHours ? 'overtime' : null),
    wage: p.wageAmount || 0,
    advance: p.moneyKind === 'advance' ? p.moneyAmount : 0,
    payment: p.moneyKind === 'payment' ? p.moneyAmount : 0,
  };
}

function buildEntryConfirmReply(lang, eng, p) {
  const card = buildEntryCard(eng, p);
  return reply(
    lang,
    'entry_confirm',
    {
      dateLabel: card.dateLabel,
      site: eng.site,
      dayLabel: dayKindLabel(card.dayKind),
      wage: card.wage,
      advance: card.advance,
    },
    { state: STATES.ENTRY_CONFIRM, expects: 'YES_NO', card }
  );
}

function commitPendingEntry(db, { sessionId, worker, activeEng, p, lang, today, idempotencyKey }) {
  const baseKey = idempotencyKey || `${sessionId}-${p.date}-${Date.now()}`;
  if (p.dayKind) {
    insertEntry(db, {
      workerId: worker.id,
      engagementId: activeEng.id,
      workDate: p.date,
      kind: p.dayKind,
      amount: p.wageAmount,
      transcript: p.transcript,
      confidence: p.confidence,
      idempotencyKey: `${baseKey}-work`,
    });
  } else if (p.overtimeHours > 0) {
    insertEntry(db, {
      workerId: worker.id,
      engagementId: activeEng.id,
      workDate: p.date,
      kind: 'overtime',
      amount: p.wageAmount,
      hours: p.overtimeHours,
      transcript: p.transcript,
      confidence: p.confidence,
      idempotencyKey: `${baseKey}-ot`,
    });
  }

  if (p.moneyKind && p.moneyAmount > 0) {
    insertEntry(db, {
      workerId: worker.id,
      engagementId: activeEng.id,
      workDate: p.date,
      kind: p.moneyKind,
      amount: p.moneyAmount,
      transcript: p.transcript,
      confidence: p.confidence,
      idempotencyKey: `${baseKey}-money`,
    });
  }

  const week = weekSummary(db, worker.id, today);
  const roll = rollingWorkdays(db, worker.id, today);

  if (roll.eligibleForReviewPrompt) {
    const res = reply(lang, 'ninety_day_prompt', {}, {
      state: STATES.QUERY,
      workerId: worker.id,
      expects: 'YES_NO',
    });
    saveDraft(db, {
      sessionId,
      workerId: worker.id,
      state: STATES.QUERY,
      payload: { language: lang, workerId: worker.id, queryType: 'NINETY_DAY_REVIEW', lastReply: res },
    });
    return res;
  }

  const res = reply(
    lang,
    'entry_saved',
    { days: week.daysWorked, earned: week.earned },
    { state: STATES.IDLE, workerId: worker.id, card: buildEntryCard(activeEng, p) }
  );
  saveDraft(db, {
    sessionId,
    workerId: worker.id,
    state: STATES.IDLE,
    payload: { language: lang, workerId: worker.id, lastReply: res },
  });
  return res;
}
