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
    pokerPlayers,
    recentPokerEvents: Array.isArray(recentPokerEvents) ? recentPokerEvents : [],
    schedule: Array.isArray(schedule) ? schedule : [],
    archive: Array.isArray(archive) ? archive : [],
    externalLinks: Array.isArray(externalLinks) ? externalLinks : [],
    tourneyReports: Array.isArray(tourneyReports) ? tourneyReports : [],
    mediaGallery: Array.isArray(mediaGallery) ? mediaGallery : [],
    championSpotlight: championSpotlight && typeof championSpotlight === 'object' ? championSpotlight : { event: '', firstImg: '', firstCaption: '', topImg: '', topCaption: '' },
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

app.listen(PORT, () => {
  console.log(`Papa's Place est. 2004 server running on port ${PORT} (${useUpstash() ? 'Upstash Cloud DB' : 'Local File DB'})`);
});
