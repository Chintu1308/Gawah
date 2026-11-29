import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import {
  getClock,
  getWorkerById,
  getLatestEntriesForWorker,
  saveStatement,
} from './db.js';
import { balanceByContractor, rollingWorkdays } from './ledger.js';

function canonicalize(obj) {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return `[${obj.map(canonicalize).join(',')}]`;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(',')}}`;
}

export function buildStatementPayload(db, workerId) {
  const worker = getWorkerById(db, workerId);
  if (!worker) throw new Error('Worker not found');

  const asOfDate = getClock(db);
  const balances = balanceByContractor(db, workerId);
  const entries = getLatestEntriesForWorker(db, workerId)
    .slice()
    .sort((a, b) => a.work_date.localeCompare(b.work_date) || a.id - b.id)
    .map((e) => ({
      id: e.id,
      date: e.work_date,
      contractor: e.contractor_name,
      site: e.site,
      kind: e.kind,
      amount: e.amount,
      hours: e.hours,
      version: e.version,
    }));
  const rolling = rollingWorkdays(db, workerId, asOfDate);

  const data = {
    worker: {
      id: worker.id,
      name: worker.name,
      phone: worker.phone,
      language: worker.language,
    },
    asOfDate,
    rolling90DayCount: rolling.count,
    contractors: balances.engagements,
    totals: {
      daysWorked: balances.daysWorked,
      earned: balances.earned,
      advances: balances.advances,
      payments: balances.payments,
      deductions: balances.deductions,
      balance: balances.balance,
    },
    entries,
  };

  const canonicalJson = canonicalize(data);
  const sha256 = crypto.createHash('sha256').update(canonicalJson).digest('hex');
  return { data, canonicalJson, sha256, asOfDate };
}

export function generateStatementPdf(db, workerId) {
  const { data, canonicalJson, sha256, asOfDate } = buildStatementPayload(db, workerId);
  const saved = saveStatement(db, {
    workerId,
    asOfDate,
    sha256,
    canonicalJson,
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => {
      resolve({
        buffer: Buffer.concat(chunks),
        sha256,
        statementId: saved.id,
        asOfDate,
        data,
      });
    });
    doc.on('error', reject);

    doc.fontSize(18).text('GAWAH — WORKER WAGE & WORKDAY STATEMENT', { align: 'left' });
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor('#444444').text(`Statement Date: ${asOfDate}   |   Statement ID: #${saved.id}`);
    doc.moveDown(0.8);

    doc.fillColor('#000000').fontSize(12).text(`Worker: ${data.worker.name}`);
    doc.fontSize(10).text(`Phone: ${data.worker.phone}   |   Rolling 365-Day Workdays: ${data.rolling90DayCount}`);
    doc.moveDown(0.8);

    doc.fontSize(12).text('Contractors & Sites', { underline: true });
    doc.moveDown(0.3);
    for (const c of data.contractors) {
      doc
        .fontSize(10)
        .text(
          `• ${c.contractorName} (${c.site}) — Daily Wage: Rs ${c.dailyWage} | Days: ${c.daysWorked} | Earned: Rs ${c.earned} | Advances: Rs ${c.advances} | Payments: Rs ${c.payments} | Balance: Rs ${c.balance}`
        );
    }
    doc.moveDown(0.8);

    doc.fontSize(12).text('Summary Totals', { underline: true });
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .text(
        `Total Days: ${data.totals.daysWorked}   |   Earned: Rs ${data.totals.earned}   |   Advances: Rs ${data.totals.advances}   |   Payments: Rs ${data.totals.payments}   |   Balance Due: Rs ${data.totals.balance}`
      );
    doc.moveDown(0.8);

    doc.fontSize(12).text('Daily Register (Latest Confirmed Versions)', { underline: true });
    doc.moveDown(0.3);
    for (const e of data.entries.slice(-40)) {
      doc
        .fontSize(9)
        .text(`${e.date}  |  ${e.contractor} (${e.site})  |  ${e.kind.toUpperCase()}  |  Rs ${e.amount}  (v${e.version})`);
    }

    doc.moveDown(1.2);
    doc.fontSize(8).fillColor('#333333').text(`SHA-256 Fingerprint: ${sha256}`);
    doc.moveDown(0.4);
    doc.fontSize(9).fillColor('#991b1b').text('This is a worker-kept record, not proof of eligibility.');

    doc.end();
  });
}
