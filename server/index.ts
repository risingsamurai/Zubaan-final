import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { initDb, db } from './db.js';
import { seedData } from './seed.js';
import { apiRouter } from './routes/api.js';
import { shopRouter } from './routes/shop.js';
import { callsRouter } from './routes/calls.js';
import { gallaRouter } from './routes/galla.js';
import { dealRouter } from './routes/deal.js';
import { interpreterRouter } from './routes/interpreter.js';
import { voiceNotesRouter } from './routes/voiceNotes.js';
import { billsRouter } from './routes/bills.js';
import { workersRouter } from './routes/workers.js';
import { recordsRouter } from './routes/records.js';
import { designRouter } from './routes/designLocks.js';
import { panchRouter } from './routes/panch.js';
import { commandRouter } from './routes/command.js';
import { voiceRouter } from './routes/voice.js';
import { attachCallStream } from './phoneCall.js';
import { shareGuard } from './shareGuard.js';
import { warmGemini } from './providers/gemini.js';
import { syncVectors } from './search/meaning.js';
import { learnFromOrders, seedDemoMemory } from './memory.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env or server .env
const rootEnv = path.resolve(__dirname, '../.env');
if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
} else {
  dotenv.config();
}

const app = express();
const PORT = process.env.PORT || 4000;

app.use(shareGuard); // `npm run share`: tunnel requests reach only /c/ and /w/ links and their token APIs
app.use(cors());
app.use('/api/voice-notes', express.json({ limit: '15mb' })); // a 10 MB voice note as base64
app.use('/api/bills/check', express.json({ limit: '12mb' })); // an 8 MB bill photo as base64
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Initialize SQLite database and tables
initDb();

// Ensure default owner exists on fresh start
const existingOwner = db.prepare('SELECT id FROM owners LIMIT 1').get();
if (!existingOwner) {
  db.prepare("INSERT INTO owners (id, name, trade, language, created_at) VALUES (1, 'Ramesh Cloth Store', 'tailor', 'hi-IN', ?)").run(new Date().toISOString());
}

// Seed initial demo data only when explicitly requested via DEMO_SEED_ON_START=true
if (process.env.DEMO_SEED_ON_START === 'true') {
  seedData();
  try { if (!(db.prepare('SELECT 1 FROM owner_memory LIMIT 1').get())) seedDemoMemory(1); } catch { /* migration 011 adds the table */ }
}

// API Routes
app.use('/api', apiRouter);
app.use('/api', shopRouter);
app.use('/api', callsRouter);
app.use('/api', gallaRouter);
app.use('/api', dealRouter);
app.use('/api', designRouter); // Design Lock, Picture Bill, Blindfold note (design writes only propose)
app.use('/api', recordsRouter); // Records: read-only view of the whole shop
app.use('/api', workersRouter); // Worker Wages: piece-rate work, wages by code, worker links
app.use('/api', billsRouter); // Bill Check: read a supplier bill, check it by code
app.use('/api', voiceNotesRouter); // Awaaz Ka Order: voice notes become draft orders
app.use('/api', interpreterRouter); // Do Zubaan, Ek Sauda: the counter interpreter
app.use('/api', panchRouter);
app.use('/api', commandRouter);
app.use('/api', voiceRouter); // ephemeral Gemini Live tokens for the owner's browser voice

// Serve client build from client/dist (works whether running from server/ or server/dist/)
const clientDist = fs.existsSync(path.resolve(process.cwd(), 'client/dist'))
  ? path.resolve(process.cwd(), 'client/dist')
  : fs.existsSync(path.resolve(__dirname, '../../client/dist'))
  ? path.resolve(__dirname, '../../client/dist')
  : path.resolve(__dirname, '../client/dist');

app.use(express.static(clientDist));

app.get('/c/:token', (req, res) => {
  const indexPath = path.join(clientDist, 'index.html');
  res.sendFile(indexPath);
});

// Fallback to client SPA
app.get('*', (req, res) => {
  const indexPath = path.join(clientDist, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(500).json({ error: 'Client index.html not found at ' + indexPath });
  }
});

const server = app.listen(PORT, () => {
  console.log(`Zubaan server running on http://localhost:${PORT}`);
  void warmGemini();
  // meaning search: embed orders that have no vector yet (backfill), then pick up new ones every minute
  void syncVectors(1).catch(() => 0);
  setInterval(() => { void syncVectors(1).catch(() => 0); }, 60_000).unref();
  // memory learned by code from confirmed orders (usual items, habits); never fills a write
  try { learnFromOrders(1); } catch { /* table missing on an old DB: migration 011 adds it */ }
  setInterval(() => { try { learnFromOrders(1); } catch { /* ignore */ } }, 60_000).unref();
});

attachCallStream(server); // provider media streams at /api/calls/stream (Phone Karega)

server.on('error', (err) => {
  console.error(`Failed to start server on port ${PORT}:`, err);
});
