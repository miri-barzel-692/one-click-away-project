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
  const W = 320, H = 360, s = 2; // s = פי כמה להגדיל לחדות
  const canvas = createCanvas(W * s, H * s);
  const ctx = canvas.getContext('2d');
  ctx.scale(s, s);
  ctx.textAlign = 'center';

  const m = 22, cx = W / 2; // m = שוליים פנימיים לצל
  // כרטיס לבן עם צל רך
  ctx.save();
  ctx.shadowColor = 'rgba(23,35,70,0.14)';
  ctx.shadowBlur = 34; ctx.shadowOffsetY = 12;
  roundRect(ctx, m, m, W - m * 2, H - m * 2, 26);
  ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.restore();

  // אייקון דף
  const ix = cx - 26, iy = 60, iw = 52, ih = 62, corner = 14;
  ctx.beginPath();
  ctx.moveTo(ix, iy); ctx.lineTo(ix + iw - corner, iy);
  ctx.lineTo(ix + iw, iy + corner); ctx.lineTo(ix + iw, iy + ih);
  ctx.lineTo(ix, iy + ih); ctx.closePath();
  ctx.fillStyle = '#f7f8fa'; ctx.fill();
  ctx.strokeStyle = '#cfd4db'; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
  // פינה מקופלת
  ctx.beginPath();
  ctx.moveTo(ix + iw - corner, iy);
  ctx.lineTo(ix + iw - corner, iy + corner);
  ctx.lineTo(ix + iw, iy + corner);
  ctx.stroke();
  // שורות באייקון
  ctx.strokeStyle = '#d9dde3'; ctx.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) {
    const y = iy + 26 + i * 10;
    ctx.beginPath();
    ctx.moveTo(ix + 11, y);
    ctx.lineTo(ix + iw - 11 - (i === 2 ? 12 : 0), y);
    ctx.stroke();
  }

  // תג PDF אדום עם זוהר רך (חופף לתחתית האייקון)
  const bw = 60, bh = 27, bx = cx - bw / 2, by = iy + ih - 16;
  ctx.save();
  ctx.shadowColor = 'rgba(229,52,44,0.45)';
  ctx.shadowBlur = 14; ctx.shadowOffsetY = 5;
  roundRect(ctx, bx, by, bw, bh, 8);
  ctx.fillStyle = '#e5342c'; ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffffff'; ctx.font = '700 14px HeBold';
  ctx.fillText('PDF', cx, by + 18);

  // שם הקובץ + גודל
  ctx.fillStyle = '#1f2937'; ctx.font = '700 21px HeBold';
  ctx.fillText(name, cx, 190);
  ctx.fillStyle = '#9aa1ac'; ctx.font = '400 15px He';
  ctx.fillText(size, cx, 216);

  // כפתור כחול עם צל
  const btnW = 196, btnH = 52, btnX = cx - btnW / 2, btnY = 246;
  ctx.save();
  ctx.shadowColor = 'rgba(31,79,214,0.38)';
  ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
  roundRect(ctx, btnX, btnY, btnW, btnH, 26);
  ctx.fillStyle = '#1f4fd6'; ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ffffff'; ctx.font = '700 17px HeBold';
  ctx.fillText('לחצו לפתיחה', cx, btnY + 33);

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