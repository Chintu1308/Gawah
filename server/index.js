import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb } from './db.js';
import { createApiRouter } from './routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.DB_PATH || './data/gawah.db';

export function createApp({ db = null, dbPath = DB_PATH } = {}) {
  const database = db || createDb(dbPath);
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      service: 'gawah',
      dbPath,
      keysConfigured: {
        groq: Boolean(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY !== 'your-key-here'),
        openai: Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'your-key-here'),
        telephony: Boolean(process.env.TELEPHONY_API_KEY && process.env.TELEPHONY_API_KEY !== 'your-key-here'),
      },
    });
  });

  app.use('/api', createApiRouter(database));

  const publicDir = path.resolve(__dirname, '../public');
  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(publicDir, 'index.html'));
    });
  }

  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gawah server listening on http://0.0.0.0:${PORT} (DB: ${DB_PATH})`);
  });
}
