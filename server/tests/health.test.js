import { describe, it, expect } from 'vitest';
import { createApp } from '../index.js';
import { createDb } from '../db.js';
import { callApp } from './helpers.js';

describe('GET /api/health', () => {
  it('returns ok: true without env keys', async () => {
    const app = createApp({ db: createDb(':memory:') });
    const res = await callApp(app, { method: 'GET', url: '/api/health' });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe('gawah');
    expect(res.body.keysConfigured.openai).toBe(false);
    expect(res.body.keysConfigured.telephony).toBe(false);
  });
});
