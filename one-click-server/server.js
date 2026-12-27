require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const path = require('path');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');

const app = express();
app.use(cors());
app.use(express.json());

// רישום פונט עברי מתוך הריפו (תיקיית fonts שבתוך one-click-server)
GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'hebrew-regular.ttf'), 'He');
GlobalFonts.registerFromPath(path.join(__dirname, 'fonts', 'hebrew-bold.ttf'), 'HeBold');

const cardCache = new Map();

const PORT = process.env.PORT || 3000;
const CORRECT_CODE = '0257';

const MONGO_URI = process.env.MONGO_URI;
// ===== מנהלת =====
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;

if (!ADMIN_PASSWORD || !ADMIN_TOKEN) {
  console.warn('⚠️ ADMIN_PASSWORD או ADMIN_TOKEN חסרים במשתני הסביבה');
}

// מודל הזמנה ב-Mongo
const inviteSchema = new mongoose.Schema({
  code: String,
  recipientLabel: String,
  durationSeconds: Number,
  createdAt: { type: Date, default: Date.now },
});
const Invite = mongoose.model('Invite', inviteSchema);

// בדיקת טוקן מנהלת
function requireAdmin(req, res, next) {
  if (req.headers.authorization === `Bearer ${ADMIN_TOKEN}`) return next();
  res.status(401).json({ error: 'unauthorized' });
}

const scoreSchema = new mongoose.Schema({
  playerName: String,
  success: Boolean,
  solveSeconds: Number,
  filesLostPercent: Number,
  wrongAttempts: Number,
  hintsUsed: { type: Number, default: 0 },
});
const Score = mongoose.model('Score', scoreSchema);

async function seedIfEmpty() {
  const count = await Score.countDocuments();
  if (count === 0) {
    await Score.insertMany([
      { playerName: 'דנה',  success: true,  solveSeconds: 23, filesLostPercent: 0.15, wrongAttempts: 0 },
      { playerName: 'מיכל', success: true,  solveSeconds: 31, filesLostPercent: 0.25, wrongAttempts: 1 },
      { playerName: 'רות',  success: false, solveSeconds: 59, filesLostPercent: 1.0,  wrongAttempts: 3 },
    ]);
    console.log('🌱 Seeded initial scores');
  }
}

mongoose.connect(MONGO_URI)
  .then(() => {
    console.log('✅ Connected to MongoDB');
    return seedIfEmpty();
  })
  .catch((err) => console.error('❌ MongoDB error:', err.message));

const INVITES = {
  abc123: {
    id: 'abc123',
    coordinatorName: 'רכזת הפרקטיקום',
    messageText: 'לאור שינויים במועדים, יש לעבור על הקובץ עוד היום.',
    recipientLabel: 'חברה 1',
    durationSeconds: 59,
    createdAt: new Date().toISOString(),
    opened: false,
  },
};

function toScore(s) {
  return {
    id: s._id,
    playerName: s.playerName,
    success: s.success,
    solveSeconds: s.solveSeconds,
    filesLostPercent: s.filesLostPercent,
    wrongAttempts: s.wrongAttempts,
    hintsUsed: s.hintsUsed,
  };
}

function compareScores(a, b) {
  if (a.success !== b.success) return a.success ? -1 : 1;
  if (a.solveSeconds !== b.solveSeconds) return a.solveSeconds - b.solveSeconds;
  return a.filesLostPercent - b.filesLostPercent;
}

// ===== יצירת תמונת כרטיס הקובץ המצורף (לגוף המייל) =====
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCard(name, size) {
  const W = 300, H = 340, s = 2; // s = פי כמה להגדיל לחדות
  const canvas = createCanvas(W * s, H * s);
  const ctx = canvas.getContext('2d');
  ctx.scale(s, s);
  ctx.textAlign = 'center';

  const pad = 14, cx = W / 2;
  // כרטיס לבן עם פינות מעוגלות
  roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 20);
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = '#eceef1'; ctx.stroke();

  // אייקון דף
  const ix = cx - 23, iy = 46, iw = 46, ih = 56, corner = 12;
  ctx.beginPath();
  ctx.moveTo(ix, iy); ctx.lineTo(ix + iw - corner, iy);
  ctx.lineTo(ix + iw, iy + corner); ctx.lineTo(ix + iw, iy + ih);
  ctx.lineTo(ix, iy + ih); ctx.closePath();
  ctx.fillStyle = '#f3f4f6'; ctx.fill();
  ctx.strokeStyle = '#c7ccd4'; ctx.lineWidth = 2; ctx.stroke();
  // פינה מקופלת
  ctx.beginPath();
  ctx.moveTo(ix + iw - corner, iy);
  ctx.lineTo(ix + iw - corner, iy + corner);
  ctx.lineTo(ix + iw, iy + corner);
  ctx.stroke();
  // שורות באייקון
  ctx.strokeStyle = '#d4d8de';
  for (let i = 0; i < 3; i++) {
    const y = iy + 22 + i * 9;
    ctx.beginPath();
    ctx.moveTo(ix + 9, y);
    ctx.lineTo(ix + iw - 9 - (i === 2 ? 10 : 0), y);
    ctx.stroke();
  }

  // תג PDF אדום (חופף לתחתית האייקון)
  const bw = 54, bh = 24, by = iy + ih - 14;
  roundRect(ctx, cx - bw / 2, by, bw, bh, 7);
  ctx.fillStyle = '#e5342c'; ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '700 13px HeBold';
  ctx.fillText('PDF', cx, by + 16);

  // שם הקובץ
  ctx.fillStyle = '#1f2937'; ctx.font = '700 19px HeBold';
  ctx.fillText(name, cx, 168);
  // גודל
  ctx.fillStyle = '#9aa1ac'; ctx.font = '400 14px He';
  ctx.fillText(size, cx, 192);

  // כפתור כחול
  const btnW = 180, btnH = 48, btnY = 224;
  roundRect(ctx, cx - btnW / 2, btnY, btnW, btnH, 24);
  ctx.fillStyle = '#1f4fd6'; ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '700 16px HeBold';
  ctx.fillText('לחצו לפתיחה', cx, btnY + 31);

  return canvas.toBuffer('image/png');
}

// כל ההזמנות שנוצרו (מוגן) – בשביל לוח הניהול
app.get('/api/invites', requireAdmin, async (req, res) => {
  const invites = await Invite.find().sort({ createdAt: -1 });
  res.json(
    invites.map((inv) => ({
      id: inv.code,
      recipientLabel: inv.recipientLabel,
      durationSeconds: inv.durationSeconds,
      createdAt: inv.createdAt,
    })),
  );
});
app.get('/api/invites/:id', async (req, res) => {
  if (INVITES[req.params.id]) return res.json(INVITES[req.params.id]);

  const found = await Invite.findOne({ code: req.params.id });
  if (found) {
    return res.json({
      id: found.code,
      coordinatorName: 'רכזת הפרקטיקום',
      messageText: 'לאור שינויים במועדים, יש לעבור על הקובץ עוד היום.',
      recipientLabel: found.recipientLabel || 'חברה',
      durationSeconds: found.durationSeconds || 59,
      createdAt: found.createdAt,
      opened: false,
    });
  }
  res.status(404).json({ error: 'not found' });
});

// תמונת כרטיס הקובץ לפי שם — לשימוש בגוף המייל
app.get('/api/card', (req, res) => {
  const name = (req.query.name || 'מסמך').toString().slice(0, 40);
  const size = (req.query.size || '277 KB').toString().slice(0, 20);
  const key = `${name}|${size}`;

  let png = cardCache.get(key);
  if (!png) {
    png = drawCard(name, size);
    cardCache.set(key, png);
  }

  res.set('Content-Type', 'image/png');
  res.set('Cache-Control', 'public, max-age=86400');
  res.send(png);
});

app.get('/api/scores', async (req, res) => {
  const scores = await Score.find();
  const top = scores.map(toScore).sort(compareScores).slice(0, 10);
  res.json(top);
});

app.post('/api/scores', async (req, res) => {
  const { playerName, success, solveSeconds, filesLostPercent, wrongAttempts } = req.body;
  const created = await Score.create({ playerName, success, solveSeconds, filesLostPercent, wrongAttempts });
  res.status(201).json(toScore(created));
});

app.post('/api/verify', (req, res) => {
  const { code } = req.body;
  res.json({ success: code === CORRECT_CODE });
});
// התחברות מנהלת
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) return res.json({ token: ADMIN_TOKEN });
  res.status(401).json({ error: 'wrong password' });
});

// יצירת הזמנה חדשה (מוגן!)
app.post('/api/invites', requireAdmin, async (req, res) => {
  const { recipientLabel, durationSeconds } = req.body;
  const code = Math.random().toString(36).substring(2, 8);
  const invite = await Invite.create({ code, recipientLabel, durationSeconds });
  res.status(201).json({
    id: invite.code,
    recipientLabel: invite.recipientLabel,
    durationSeconds: invite.durationSeconds,
  });
});

const AGENT_URL = process.env.AGENT_URL || 'http://localhost:8000';

app.post('/api/agent/chat', async (req, res) => {
  try {
    const { message } = req.body;
    const response = await fetch(`${AGENT_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
    const data = await response.json();
    res.json(data);
  } catch (err) {
    console.error('Agent error:', err.message);
    res.status(500).json({ error: 'agent error' });
  }
});
app.get('/api/stats', async (req, res) => {
  const scores = await Score.find();
  const total = scores.length;
  const successful = scores.filter((s) => s.success).length;
  const failed = total - successful;
  const games = scores.map((s) => ({
    playerName: s.playerName,
    success: s.success,
    solveSeconds: s.solveSeconds,
  }));
  res.json({ total, successful, failed, games });
});

app.listen(PORT, () => {
  console.log(`✅ Server running at http://localhost:${PORT}`);
});