const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || '2004';
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const REDIS_KEY = 'papas_place_league_v1';

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'league.json');

app.use(express.json({ limit: '8mb' }));
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Upload too large for the database (max ~8 MB total). Please link a Google Photos album for large photo sets.' });
  }
  next(err);
});
app.use(express.static(path.join(__dirname, 'public')));

function useUpstash() {
  return Boolean(UPSTASH_URL && UPSTASH_TOKEN);
}

async function readLeagueData() {
  if (useUpstash()) {
    try {
      const res = await fetch(UPSTASH_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${UPSTASH_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(['GET', REDIS_KEY])
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.result) return JSON.parse(json.result);
      }
    } catch (err) {
      console.error('Upstash read error:', err.message);
    }
    return null;
  }

  if (!fs.existsSync(DATA_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (err) {
    return null;
  }
}

async function writeLeagueData(payload) {
  if (useUpstash()) {
    const res = await fetch(UPSTASH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(['SET', REDIS_KEY, JSON.stringify(payload)])
    });
    if (!res.ok) {
      throw new Error(`Upstash write failed with status ${res.status}`);
    }
    return;
  }

  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

app.post('/api/verify-pin', (req, res) => {
  const pin = req.headers['x-admin-pin'] || (req.body && req.body.pin) || '';
  if (pin !== ADMIN_PIN) {
    return res.status(401).json({ ok: false, error: 'Invalid Admin PIN.' });
  }
  res.json({ ok: true });
});

app.get('/api/league', async (req, res) => {
  const data = await readLeagueData();
  if (!data) return res.status(404).json({ error: 'No saved league data yet.' });
  res.json(data);
});

app.post('/api/league', async (req, res) => {
  const pin = req.headers['x-admin-pin'];
  if (pin !== ADMIN_PIN) {
    return res.status(401).json({ error: 'Invalid Admin PIN.' });
  }
  const { poolPlayers, pokerPlayers, recentPokerEvents, schedule, siteSettings, archive, externalLinks, tourneyReports, mediaGallery, championSpotlight } = req.body || {};
  if (!Array.isArray(poolPlayers) || !Array.isArray(pokerPlayers)) {
    return res.status(400).json({ error: 'Invalid league payload.' });
  }
  const saved = {
    poolPlayers,
    poolTeams: Array.isArray(req.body.poolTeams) ? req.body.poolTeams : [],
    pokerPlayers,
    pokerPlayers2027: Array.isArray(req.body.pokerPlayers2027) ? req.body.pokerPlayers2027 : [],
    pokerPlayers2026: Array.isArray(req.body.pokerPlayers2026) ? req.body.pokerPlayers2026 : [],
    pokerPlayers2025: Array.isArray(req.body.pokerPlayers2025) ? req.body.pokerPlayers2025 : [],
    pokerPlayers2024: Array.isArray(req.body.pokerPlayers2024) ? req.body.pokerPlayers2024 : [],
    recentPokerEvents: Array.isArray(recentPokerEvents) ? recentPokerEvents : [],
    schedule: Array.isArray(schedule) ? schedule : [],
    archive: Array.isArray(archive) ? archive : [],
    externalLinks: Array.isArray(externalLinks) ? externalLinks : [],
    tourneyReports: Array.isArray(tourneyReports) ? tourneyReports : [],
    mediaGallery: Array.isArray(mediaGallery) ? mediaGallery : [],
    championSpotlight: championSpotlight && typeof championSpotlight === 'object' ? championSpotlight : { event: '', firstImg: '', firstCaption: '', topImg: '', topCaption: '' },
    hallOfFame: Array.isArray(req.body.hallOfFame) ? req.body.hallOfFame : [],
    siteSettings: siteSettings && typeof siteSettings === 'object' ? siteSettings : {},
    updatedAt: new Date().toISOString()
  };
  try {
    await writeLeagueData(saved);
    res.json({ ok: true, storage: useUpstash() ? 'upstash' : 'local', updatedAt: saved.updatedAt });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save league data.' });
  }
});


const COMMENTS_KEY = 'papas_place_comments_v1';
const COMMENTS_FILE = path.join(DATA_DIR, 'comments.json');

async function readCommentsData() {
  if (useUpstash()) {
    try {
      const res = await fetch(UPSTASH_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${UPSTASH_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(['GET', COMMENTS_KEY])
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.result) {
          const parsed = JSON.parse(json.result);
          return Array.isArray(parsed) ? parsed : [];
        }
      }
    } catch (err) {
      console.error('Upstash comments read error:', err.message);
    }
    return [];
  }
  if (!fs.existsSync(COMMENTS_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(COMMENTS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

async function writeCommentsData(comments) {
  const capped = Array.isArray(comments) ? comments.slice(0, 250) : [];
  if (useUpstash()) {
    const res = await fetch(UPSTASH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(['SET', COMMENTS_KEY, JSON.stringify(capped)])
    });
    if (!res.ok) throw new Error(`Upstash comments write failed with status ${res.status}`);
    return capped;
  }
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = COMMENTS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(capped, null, 2), 'utf8');
  fs.renameSync(tmp, COMMENTS_FILE);
  return capped;
}

app.get('/api/comments', async (req, res) => {
  const comments = await readCommentsData();
  res.json({ comments });
});

app.post('/api/comments', async (req, res) => {
  const body = req.body || {};
  const author = String(body.author || '').trim().slice(0, 40);
  const text = String(body.text || '').trim().slice(0, 500);
  const topic = String(body.topic || 'general').trim().slice(0, 100);
  const label = String(body.label || 'General / Trash Talk').trim().slice(0, 80);
  if (!author || !text) {
    return res.status(400).json({ error: 'Name and message are required.' });
  }
  const entry = {
    id: 'cmt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    topic,
    label,
    author,
    text,
    createdAt: new Date().toISOString()
  };
  try {
    const current = await readCommentsData();
    current.unshift(entry);
    const saved = await writeCommentsData(current);
    res.json({ ok: true, comment: entry, comments: saved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to post comment.' });
  }
});

app.delete('/api/comments/:id', async (req, res) => {
  const pin = req.headers['x-admin-pin'];
  if (pin !== ADMIN_PIN) {
    return res.status(401).json({ error: 'Admin PIN required to delete comments.' });
  }
  const id = String(req.params.id || '');
  try {
    const current = await readCommentsData();
    const filtered = current.filter(c => c && c.id !== id);
    const saved = await writeCommentsData(filtered);
    res.json({ ok: true, comments: saved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete comment.' });
  }
});


app.post('/api/comments/:id/react', async (req, res) => {
  const id = String(req.params.id || '');
  const emoji = String((req.body && req.body.emoji) || '');
  const allowed = ['🔥', '🎱', '👏', '😂'];
  if (!allowed.includes(emoji)) {
    return res.status(400).json({ error: 'Invalid reaction.' });
  }
  try {
    const current = await readCommentsData();
    const target = current.find(c => c && c.id === id);
    if (!target) return res.status(404).json({ error: 'Comment not found.' });
    if (!target.reactions || typeof target.reactions !== 'object') target.reactions = {};
    target.reactions[emoji] = (Number(target.reactions[emoji]) || 0) + 1;
    const saved = await writeCommentsData(current);
    res.json({ ok: true, comment: target, comments: saved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save reaction.' });
  }
});


const MAIN_EVENT_KEY = 'papas_place_main_event_v1';
const MAIN_EVENT_FILE = path.join(DATA_DIR, 'main_event.json');

async function readMainEventSignups() {
  if (useUpstash()) {
    try {
      const res = await fetch(UPSTASH_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${UPSTASH_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(['GET', MAIN_EVENT_KEY])
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.result) {
          const parsed = JSON.parse(json.result);
          return Array.isArray(parsed) ? parsed : [];
        }
      }
    } catch (err) {
      console.error('Upstash main event read error:', err.message);
    }
    return [];
  }
  if (!fs.existsSync(MAIN_EVENT_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(MAIN_EVENT_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

async function writeMainEventSignups(signups) {
  const capped = Array.isArray(signups) ? signups.slice(0, 100) : [];
  if (useUpstash()) {
    const res = await fetch(UPSTASH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(['SET', MAIN_EVENT_KEY, JSON.stringify(capped)])
    });
    if (!res.ok) throw new Error(`Upstash main event write failed with status ${res.status}`);
    return capped;
  }
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = MAIN_EVENT_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(capped, null, 2), 'utf8');
  fs.renameSync(tmp, MAIN_EVENT_FILE);
  return capped;
}

app.get('/api/main-event/signups', async (req, res) => {
  const signups = await readMainEventSignups();
  res.json({ signups });
});

app.post('/api/main-event/signups', async (req, res) => {
  const body = req.body || {};
  const name = String(body.name || '').trim().slice(0, 60);
  const note = String(body.note || '').trim().slice(0, 140);
  if (!name) {
    return res.status(400).json({ error: 'Player name is required.' });
  }
  try {
    const current = await readMainEventSignups();
    if (current.some(s => s && String(s.name || '').trim().toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ error: `${name} is already on the Main Event sign-up sheet.` });
    }
    const entry = {
      id: 'me_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      name,
      note,
      createdAt: new Date().toISOString()
    };
    current.push(entry);
    const saved = await writeMainEventSignups(current);
    res.json({ ok: true, signup: entry, signups: saved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save sign-up.' });
  }
});

app.delete('/api/main-event/signups/:id', async (req, res) => {
  const pin = req.headers['x-admin-pin'];
  if (pin !== ADMIN_PIN) {
    return res.status(401).json({ error: 'Admin PIN required to remove sign-ups.' });
  }
  const id = String(req.params.id || '');
  try {
    const current = await readMainEventSignups();
    const filtered = current.filter(s => s && s.id !== id);
    const saved = await writeMainEventSignups(filtered);
    res.json({ ok: true, signups: saved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to remove sign-up.' });
  }
});

app.listen(PORT, () => {
  console.log(`Papa's Place est. 2004 server running on port ${PORT} (${useUpstash() ? 'Upstash Cloud DB' : 'Local File DB'})`);
});
