import {
  getClock,
  getEngagementsByWorker,
  getLatestEntriesForWorker,
} from './db.js';

function addDays(dateStr, delta) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function getWeekBounds(asOfDate) {
  const d = new Date(`${asOfDate}T00:00:00Z`);
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon, ... 6=Sat
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const startDate = addDays(asOfDate, diffToMon);
  const endDate = addDays(startDate, 6);
  return { startDate, endDate };
}

export function summarizeEntries(entries) {
  let earned = 0;
  let advances = 0;
  let payments = 0;
  let deductions = 0;
  const workDates = new Set();

  for (const e of entries) {
    if (e.kind === 'full' || e.kind === 'half') {
      earned += Number(e.amount || 0);
      workDates.add(e.work_date);
    } else if (e.kind === 'overtime') {
      earned += Number(e.amount || 0);
    } else if (e.kind === 'advance') {
      advances += Number(e.amount || 0);
    } else if (e.kind === 'payment') {
      payments += Number(e.amount || 0);
    } else if (e.kind === 'deduction') {
      deductions += Math.abs(Number(e.amount || 0));
    }
  }

  const balance = earned - advances - payments - deductions;
  return {
    daysWorked: workDates.size,
    earned,
    advances,
    payments,
    deductions,
    balance,
  };
}

export function weekSummary(db, workerId, asOfDate = null) {
  const today = asOfDate || getClock(db);
  const { startDate, endDate } = getWeekBounds(today);
  const latest = getLatestEntriesForWorker(db, workerId).filter(
    (e) => e.work_date >= startDate && e.work_date <= endDate
  );
  const totals = summarizeEntries(latest);
  return {
    startDate,
    endDate,
    asOfDate: today,
    ...totals,
    entries: latest,
  };
}

export function balanceByContractor(db, workerId) {
  const engagements = getEngagementsByWorker(db, workerId);
  const latest = getLatestEntriesForWorker(db, workerId);

  const byEng = engagements.map((eng) => {
    const engEntries = latest.filter((e) => e.engagement_id === eng.id);
    const totals = summarizeEntries(engEntries);
    return {
      engagementId: eng.id,
      contractorName: eng.contractor_name,
      contractorKey: eng.contractor_key,
      site: eng.site,
      dailyWage: eng.daily_wage,
      active: Boolean(eng.active),
      startedAt: eng.started_at,
      endedAt: eng.ended_at,
      ...totals,
    };
  });

  const overall = summarizeEntries(latest);
  return {
    engagements: byEng,
    ...overall,
  };
}

export function rollingWorkdays(db, workerId, asOfDate = null) {
  const end = asOfDate || getClock(db);
  const start = addDays(end, -364);
  const latest = getLatestEntriesForWorker(db, workerId);
  const distinctDates = new Set();
  for (const e of latest) {
    if ((e.kind === 'full' || e.kind === 'half') && e.work_date >= start && e.work_date <= end) {
      distinctDates.add(e.work_date);
    }
  }
  const count = distinctDates.size;
  return {
    count,
    threshold: 90,
    eligibleForReviewPrompt: count >= 90,
    windowStart: start,
    windowEnd: end,
  };
}
