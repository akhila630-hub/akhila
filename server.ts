import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  db,
  initDatabase,
  hashPassword,
  verifyPassword,
  hashToken,
  generateSessionToken,
} from './server/db.ts';
import {
  runLostItemAgent,
  runFoundItemAgent,
  runMatchingAgent,
  generateVerificationQuestions,
  evaluateVerificationAnswers,
} from './server/agents.ts';

initDatabase();

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIMES[file.mimetype] || '.jpg';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, and WebP images up to 5 MB are allowed.'));
    }
  },
});

interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'user' | 'admin';
  department: string;
  phone: string;
  created_at: string;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  tokenHash?: string;
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function attachUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  const token = getBearerToken(req);
  if (!token) return next();
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.department, u.phone, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND datetime(s.expires_at) > datetime('now')`
    )
    .get(tokenHash) as AuthUser | undefined;
  if (row) {
    req.user = row;
    req.tokenHash = tokenHash;
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in to access the Admin Dashboard.' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges are required for this action.' });
  }
  next();
}

function formatPublicReporterName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || 'Campus Member';
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function sanitizeFoundAiAnalysis(rawJson: string, includeHidden: boolean) {
  try {
    const parsed = JSON.parse(rawJson || '{}');
    if (includeHidden) return parsed;
    const { hidden_identifying_traits: _hidden, ...safe } = parsed;
    return safe;
  } catch {
    return {};
  }
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function logAgentActivity(agentName: string, action: string, summary: string) {
  db.prepare('INSERT INTO agent_logs (agent_name, action, summary) VALUES (?, ?, ?)').run(
    agentName,
    action,
    summary.slice(0, 320)
  );
}

function createNotification(
  userId: number,
  type: string,
  title: string,
  message: string,
  relatedMatchId?: number
) {
  db.prepare(
    `INSERT INTO notifications (user_id, type, title, message, related_match_id)
     VALUES (?, ?, ?, ?, ?)`
  ).run(userId, type, title, message, relatedMatchId ?? null);
}

function verifyEnvPasscode(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 502,
      message: 'AI service could not authenticate. Check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'AI quota temporarily reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 502,
    message: `AI agent request failed: ${raw.slice(0, 180)}`,
  };
}

async function runCandidateMatchingForLostItem(lostId: number) {
  const lost = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(lostId) as any;
  if (!lost || lost.status === 'returned' || lost.flagged) return [];

  const foundCandidates = db
    .prepare(
      `SELECT f.* FROM found_items f
       WHERE f.status IN ('open', 'matched') AND f.flagged = 0
         AND NOT EXISTS (
           SELECT 1 FROM matches m WHERE m.lost_item_id = ? AND m.found_item_id = f.id
         )
       ORDER BY (CASE WHEN LOWER(f.category) = LOWER(?) THEN 0 ELSE 1 END), f.created_at DESC
       LIMIT 5`
    )
    .all(lostId, lost.category) as any[];

  const createdMatches: any[] = [];
  for (const found of foundCandidates) {
    const score = await runMatchingAgent(lost, found);
    if (score.overall_score >= 45) {
      const res = db
        .prepare(
          `INSERT OR IGNORE INTO matches
           (lost_item_id, found_item_id, overall_score, text_score, visual_score, location_score, date_score, category_score, ai_reasoning, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
        )
        .run(
          lost.id,
          found.id,
          score.overall_score,
          score.text_score,
          score.visual_score,
          score.location_score,
          score.date_score,
          score.category_score,
          score.reasoning
        );

      if (res.changes > 0) {
        const matchId = Number(res.lastInsertRowid);
        db.prepare(`UPDATE lost_items SET status = 'matched' WHERE id = ? AND status = 'open'`).run(lost.id);
        db.prepare(`UPDATE found_items SET status = 'matched' WHERE id = ? AND status = 'open'`).run(found.id);

        logAgentActivity(
          'Agent 3 – Matching Agent',
          'Match scored',
          `Scored Lost #${lost.id} (${lost.title}) vs Found #${found.id} (${found.title}) at ${score.overall_score}% confidence.`
        );

        createNotification(
          lost.user_id,
          'match_found',
          `Potential match identified (${score.overall_score}% confidence)`,
          `Matching Agent linked your lost "${lost.title}" with a found report near ${found.location}. Complete ownership verification to confirm.`,
          matchId
        );
        if (found.user_id !== lost.user_id) {
          createNotification(
            found.user_id,
            'match_found',
            `Found item matched (${score.overall_score}% confidence)`,
            `Your found report "${found.title}" matched a lost item report and is awaiting owner verification.`,
            matchId
          );
        }
        logAgentActivity(
          'Agent 4 – Verification & Notification Agent',
          'Alert dispatched',
          `Notified reporter and finder for Match #${matchId} (${score.overall_score}% confidence).`
        );
        createdMatches.push({ id: matchId, ...score, lost_item_id: lost.id, found_item_id: found.id });
      }
    }
  }
  return createdMatches;
}

async function runCandidateMatchingForFoundItem(foundId: number) {
  const found = db.prepare('SELECT * FROM found_items WHERE id = ?').get(foundId) as any;
  if (!found || found.status === 'returned' || found.flagged) return [];

  const lostCandidates = db
    .prepare(
      `SELECT l.* FROM lost_items l
       WHERE l.status IN ('open', 'matched') AND l.flagged = 0
         AND NOT EXISTS (
           SELECT 1 FROM matches m WHERE m.lost_item_id = l.id AND m.found_item_id = ?
         )
       ORDER BY (CASE WHEN LOWER(l.category) = LOWER(?) THEN 0 ELSE 1 END), l.created_at DESC
       LIMIT 5`
    )
    .all(foundId, found.category) as any[];

  const createdMatches: any[] = [];
  for (const lost of lostCandidates) {
    const score = await runMatchingAgent(lost, found);
    if (score.overall_score >= 45) {
      const res = db
        .prepare(
          `INSERT OR IGNORE INTO matches
           (lost_item_id, found_item_id, overall_score, text_score, visual_score, location_score, date_score, category_score, ai_reasoning, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
        )
        .run(
          lost.id,
          found.id,
          score.overall_score,
          score.text_score,
          score.visual_score,
          score.location_score,
          score.date_score,
          score.category_score,
          score.reasoning
        );

      if (res.changes > 0) {
        const matchId = Number(res.lastInsertRowid);
        db.prepare(`UPDATE lost_items SET status = 'matched' WHERE id = ? AND status = 'open'`).run(lost.id);
        db.prepare(`UPDATE found_items SET status = 'matched' WHERE id = ? AND status = 'open'`).run(found.id);

        logAgentActivity(
          'Agent 3 – Matching Agent',
          'Match scored',
          `Scored Lost #${lost.id} (${lost.title}) vs Found #${found.id} (${found.title}) at ${score.overall_score}% confidence.`
        );

        createNotification(
          lost.user_id,
          'match_found',
          `Potential match identified (${score.overall_score}% confidence)`,
          `Matching Agent linked your lost "${lost.title}" with a newly reported found item near ${found.location}. Complete ownership verification to confirm.`,
          matchId
        );
        if (found.user_id !== lost.user_id) {
          createNotification(
            found.user_id,
            'match_found',
            `Found item matched (${score.overall_score}% confidence)`,
            `Your found report "${found.title}" matched a lost item report and is awaiting owner verification.`,
            matchId
          );
        }
        logAgentActivity(
          'Agent 4 – Verification & Notification Agent',
          'Alert dispatched',
          `Notified reporter and finder for Match #${matchId} (${score.overall_score}% confidence).`
        );
        createdMatches.push({ id: matchId, ...score, lost_item_id: lost.id, found_item_id: found.id });
      }
    }
  }
  return createdMatches;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(attachUser);

  // Serve uploaded images safely with path confinement
  app.get('/api/uploads/:filename', (req, res) => {
    const rawName = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      return res.status(400).json({ error: 'Invalid file name.' });
    }
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Image not found.' });
    }
    res.sendFile(resolved);
  });

  // Upload endpoint (authenticated)
  app.post('/api/uploads', requireAuth, (req: AuthedRequest, res: Response) => {
    upload.single('image')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'Image upload failed.';
        return res.status(400).json({ error: message });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'Please select an image file to upload.' });
      }
      res.status(201).json({
        imageUrl: `/api/uploads/${req.file.filename}`,
        filename: req.file.filename,
      });
    });
  });

  // Public platform overview stats & non-PII agent activity
  app.get('/api/overview', (_req, res) => {
    const lostCount = (db.prepare('SELECT COUNT(*) as c FROM lost_items WHERE flagged = 0').get() as any).c;
    const foundCount = (db.prepare('SELECT COUNT(*) as c FROM found_items WHERE flagged = 0').get() as any).c;
    const matchCount = (db.prepare('SELECT COUNT(*) as c FROM matches').get() as any).c;
    const returnedCount = (
      db.prepare(`SELECT COUNT(*) as c FROM found_items WHERE status = 'returned'`).get() as any
    ).c;
    const recentLogs = db
      .prepare('SELECT id, agent_name, action, summary, created_at FROM agent_logs ORDER BY id DESC LIMIT 12')
      .all();

    res.json({
      stats: {
        lostCount,
        foundCount,
        matchCount,
        returnedCount,
      },
      recentLogs,
    });
  });

  // Auth routes
  app.post('/api/auth/register', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const department = String(req.body?.department || '').trim().slice(0, 80);
    const phone = String(req.body?.phone || '').trim().slice(0, 30);

    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ error: 'Please enter your full name (2–80 characters).' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = hashPassword(password);
    const insertRes = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, role, department, phone)
         VALUES (?, ?, ?, 'user', ?, ?)`
      )
      .run(name, email, passwordHash, department, phone);

    const userId = Number(insertRes.lastInsertRowid);
    const token = generateSessionToken();
    db.prepare(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       VALUES (?, ?, datetime('now', '+7 days'))`
    ).run(hashToken(token), userId);

    const user = db
      .prepare('SELECT id, name, email, role, department, phone, created_at FROM users WHERE id = ?')
      .get(userId);

    res.status(201).json({ user, token });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as any;
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = generateSessionToken();
    db.prepare(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       VALUES (?, ?, datetime('now', '+7 days'))`
    ).run(hashToken(token), userRow.id);

    const { password_hash: _ph, ...safeUser } = userRow;
    res.json({ user: safeUser, token });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.tokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const name = String(req.body?.name || '').trim();
    const department = String(req.body?.department || '').trim().slice(0, 80);
    const phone = String(req.body?.phone || '').trim().slice(0, 30);

    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
    }

    db.prepare('UPDATE users SET name = ?, department = ?, phone = ? WHERE id = ?').run(
      name,
      department,
      phone,
      req.user!.id
    );

    const updated = db
      .prepare('SELECT id, name, email, role, department, phone, created_at FROM users WHERE id = ?')
      .get(req.user!.id);
    res.json({ user: updated });
  });

  app.get('/api/auth/admin-status', (req: AuthedRequest, res: Response) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const claimedRow = db
      .prepare(`SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'`)
      .get() as { value: string } | undefined;

    res.json({
      viaEnv: envPasscode.length > 0,
      configured: envPasscode.length > 0 || Boolean(claimedRow?.value),
      isAdmin: req.user?.role === 'admin',
    });
  });

  // One-time first-run Admin Claim (locks itself once claimed or if ADMIN_PASSCODE env is configured)
  app.post('/api/auth/admin-claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode.length > 0) {
      return res.status(403).json({
        error: 'Admin passcode is managed by the server environment. Sign in with the configured passcode.',
      });
    }

    const passcode = String(req.body?.passcode || '');
    if (passcode.length < 8) {
      return res.status(400).json({ error: 'Choose an admin passcode of at least 8 characters.' });
    }

    const passcodeHash = hashPassword(passcode);
    const insertRes = db
      .prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES ('admin_passcode_hash', ?)`)
      .run(passcodeHash);

    if (insertRes.changes === 0) {
      return res.status(409).json({
        error: 'An admin passcode has already been claimed. Enter it to unlock Admin access.',
      });
    }

    db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(req.user!.id);
    const updated = db
      .prepare('SELECT id, name, email, role, department, phone, created_at FROM users WHERE id = ?')
      .get(req.user!.id);
    res.json({ user: updated });
  });

  app.post('/api/auth/admin-elevate', requireAuth, (req: AuthedRequest, res: Response) => {
    const passcode = String(req.body?.passcode || '');
    if (!passcode) {
      return res.status(400).json({ error: 'Please enter the admin passcode.' });
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    let valid = false;
    if (envPasscode.length > 0) {
      valid = verifyEnvPasscode(passcode, envPasscode);
    } else {
      const claimedRow = db
        .prepare(`SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'`)
        .get() as { value: string } | undefined;
      if (!claimedRow?.value) {
        return res.status(400).json({ error: 'Admin passcode has not been configured yet.' });
      }
      valid = verifyPassword(passcode, claimedRow.value);
    }

    if (!valid) {
      return res.status(403).json({ error: 'Incorrect admin passcode.' });
    }

    db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(req.user!.id);
    const updated = db
      .prepare('SELECT id, name, email, role, department, phone, created_at FROM users WHERE id = ?')
      .get(req.user!.id);
    res.json({ user: updated });
  });

  // Lost Items
  app.get('/api/lost-items', (req: AuthedRequest, res: Response) => {
    const category = String(req.query.category || '').trim();
    const status = String(req.query.status || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();
    const mine = req.query.mine === 'true';

    let sql = `
      SELECT l.id, l.user_id, l.title, l.category, l.description, l.lost_date, l.lost_time,
             l.location, l.image_url, l.ai_analysis_json, l.status, l.created_at,
             u.name AS reporter_name
      FROM lost_items l
      JOIN users u ON u.id = l.user_id
      WHERE l.flagged = 0
    `;
    const params: any[] = [];

    if (mine && req.user) {
      sql += ' AND l.user_id = ?';
      params.push(req.user.id);
    }
    if (category && category !== 'All') {
      sql += ' AND l.category = ?';
      params.push(category);
    }
    if (status && status !== 'all') {
      sql += ' AND l.status = ?';
      params.push(status);
    }
    if (search) {
      sql += ' AND (LOWER(l.title) LIKE ? OR LOWER(l.description) LIKE ? OR LOWER(l.location) LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    sql += ' ORDER BY l.created_at DESC, l.id DESC LIMIT 100';
    const rows = db.prepare(sql).all(...params) as any[];

    const items = rows.map((row) => ({
      id: row.id,
      is_owner: req.user?.id === row.user_id,
      title: row.title,
      category: row.category,
      description: row.description,
      lost_date: row.lost_date,
      lost_time: row.lost_time,
      location: row.location,
      image_url: row.image_url,
      ai_analysis: safeParseJson(row.ai_analysis_json, {}),
      status: row.status,
      reporter_display:
        req.user?.id === row.user_id || req.user?.role === 'admin'
          ? row.reporter_name
          : formatPublicReporterName(row.reporter_name),
      created_at: row.created_at,
    }));

    res.json({ items });
  });

  app.post('/api/lost-items', requireAuth, async (req: AuthedRequest, res: Response) => {
    const title = String(req.body?.title || '').trim();
    const category = String(req.body?.category || '').trim();
    const description = String(req.body?.description || '').trim();
    const lost_date = String(req.body?.lost_date || '').trim();
    const lost_time = String(req.body?.lost_time || '').trim();
    const location = String(req.body?.location || '').trim();
    const image_url = String(req.body?.image_url || '').trim();

    if (title.length < 3 || title.length > 120) {
      return res.status(400).json({ error: 'Item name must be 3–120 characters.' });
    }
    if (!category) {
      return res.status(400).json({ error: 'Please choose an item category.' });
    }
    if (description.length < 10 || description.length > 1500) {
      return res.status(400).json({ error: 'Please provide a clear description (10–1500 characters).' });
    }
    if (!lost_date || !location) {
      return res.status(400).json({ error: 'Lost date and location are required.' });
    }
    if (
      image_url &&
      !image_url.startsWith('/api/uploads/') &&
      !image_url.startsWith('/src/assets/images/')
    ) {
      return res.status(400).json({ error: 'Invalid uploaded image reference.' });
    }

    try {
      // Agent 1 – Lost Item Agent
      const aiAnalysis = await runLostItemAgent({
        title,
        category,
        description,
        location,
        lost_date,
        image_url,
      });

      const insertRes = db
        .prepare(
          `INSERT INTO lost_items
           (user_id, title, category, description, lost_date, lost_time, location, image_url, ai_analysis_json, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`
        )
        .run(
          req.user!.id,
          title,
          category,
          description,
          lost_date,
          lost_time,
          location,
          image_url,
          JSON.stringify(aiAnalysis)
        );

      const lostId = Number(insertRes.lastInsertRowid);
      logAgentActivity(
        'Agent 1 – Lost Item Agent',
        'Report analyzed',
        `Analyzed lost item #${lostId} ("${title}") and extracted ${aiAnalysis.distinctive_features.length} distinctive traits.`
      );

      // Agent 3 & Agent 4 automatic matching pass
      const newMatches = await runCandidateMatchingForLostItem(lostId);

      res.status(201).json({
        item: {
          id: lostId,
          title,
          category,
          description,
          lost_date,
          lost_time,
          location,
          image_url,
          ai_analysis: aiAnalysis,
          status: newMatches.length > 0 ? 'matched' : 'open',
        },
        newMatches,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Found Items (strictly redacts private_details & hidden_identifying_traits publicly!)
  app.get('/api/found-items', (req: AuthedRequest, res: Response) => {
    const category = String(req.query.category || '').trim();
    const status = String(req.query.status || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();
    const mine = req.query.mine === 'true';

    let sql = `
      SELECT f.id, f.user_id, f.title, f.category, f.public_description, f.private_details,
             f.found_date, f.found_time, f.location, f.image_url, f.ai_analysis_json,
             f.status, f.created_at, u.name AS reporter_name
      FROM found_items f
      JOIN users u ON u.id = f.user_id
      WHERE f.flagged = 0
    `;
    const params: any[] = [];

    if (mine && req.user) {
      sql += ' AND f.user_id = ?';
      params.push(req.user.id);
    }
    if (category && category !== 'All') {
      sql += ' AND f.category = ?';
      params.push(category);
    }
    if (status && status !== 'all') {
      sql += ' AND f.status = ?';
      params.push(status);
    }
    if (search) {
      sql +=
        ' AND (LOWER(f.title) LIKE ? OR LOWER(f.public_description) LIKE ? OR LOWER(f.location) LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    sql += ' ORDER BY f.created_at DESC, f.id DESC LIMIT 100';
    const rows = db.prepare(sql).all(...params) as any[];

    const items = rows.map((row) => {
      const canSeePrivate = req.user?.id === row.user_id || req.user?.role === 'admin';
      return {
        id: row.id,
        is_owner: req.user?.id === row.user_id,
        title: row.title,
        category: row.category,
        public_description: row.public_description,
        private_details: canSeePrivate ? row.private_details : undefined,
        has_hidden_verification_traits: Boolean(row.private_details && row.private_details.trim().length > 0),
        found_date: row.found_date,
        found_time: row.found_time,
        location: row.location,
        image_url: row.image_url,
        ai_analysis: sanitizeFoundAiAnalysis(row.ai_analysis_json, canSeePrivate),
        status: row.status,
        reporter_display: canSeePrivate ? row.reporter_name : formatPublicReporterName(row.reporter_name),
        created_at: row.created_at,
      };
    });

    res.json({ items });
  });

  app.post('/api/found-items', requireAuth, async (req: AuthedRequest, res: Response) => {
    const title = String(req.body?.title || '').trim();
    const category = String(req.body?.category || '').trim();
    const public_description = String(req.body?.public_description || '').trim();
    const private_details = String(req.body?.private_details || '').trim();
    const found_date = String(req.body?.found_date || '').trim();
    const found_time = String(req.body?.found_time || '').trim();
    const location = String(req.body?.location || '').trim();
    const image_url = String(req.body?.image_url || '').trim();

    if (title.length < 3 || title.length > 120) {
      return res.status(400).json({ error: 'Item title must be 3–120 characters.' });
    }
    if (!category) {
      return res.status(400).json({ error: 'Please select an item category.' });
    }
    if (public_description.length < 10 || public_description.length > 1200) {
      return res.status(400).json({ error: 'Please provide a general public description (10–1200 characters).' });
    }
    if (private_details.length < 8 || private_details.length > 1500) {
      return res.status(400).json({
        error: 'Please enter at least one private identifying detail (kept hidden for ownership verification).',
      });
    }
    if (!found_date || !location) {
      return res.status(400).json({ error: 'Found date and location are required.' });
    }
    if (
      image_url &&
      !image_url.startsWith('/api/uploads/') &&
      !image_url.startsWith('/src/assets/images/')
    ) {
      return res.status(400).json({ error: 'Invalid uploaded image reference.' });
    }

    try {
      // Agent 2 – Found Item Agent
      const aiAnalysis = await runFoundItemAgent({
        title,
        category,
        public_description,
        private_details,
        location,
        found_date,
        image_url,
      });

      const insertRes = db
        .prepare(
          `INSERT INTO found_items
           (user_id, title, category, public_description, private_details, found_date, found_time, location, image_url, ai_analysis_json, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`
        )
        .run(
          req.user!.id,
          title,
          category,
          public_description,
          private_details,
          found_date,
          found_time,
          location,
          image_url,
          JSON.stringify(aiAnalysis)
        );

      const foundId = Number(insertRes.lastInsertRowid);
      logAgentActivity(
        'Agent 2 – Found Item Agent',
        'Privacy redaction & analysis',
        `Analyzed found item #${foundId} ("${title}") and locked ${aiAnalysis.hidden_identifying_traits.length} private traits for verification.`
      );

      // Agent 3 & Agent 4 automatic matching pass
      const newMatches = await runCandidateMatchingForFoundItem(foundId);

      res.status(201).json({
        item: {
          id: foundId,
          title,
          category,
          public_description,
          found_date,
          found_time,
          location,
          image_url,
          ai_analysis: aiAnalysis,
          status: newMatches.length > 0 ? 'matched' : 'open',
        },
        newMatches,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Match Results
  app.get('/api/matches', (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT m.*,
                l.user_id AS lost_user_id, l.title AS lost_title, l.category AS lost_category,
                l.description AS lost_description, l.lost_date, l.lost_time, l.location AS lost_location,
                l.image_url AS lost_image_url, l.status AS lost_status,
                lu.name AS lost_reporter_name, lu.email AS lost_reporter_email, lu.phone AS lost_reporter_phone,
                f.user_id AS found_user_id, f.title AS found_title, f.category AS found_category,
                f.public_description AS found_public_description, f.found_date, f.found_time,
                f.location AS found_location, f.image_url AS found_image_url, f.status AS found_status,
                fu.name AS found_reporter_name, fu.email AS found_reporter_email, fu.phone AS found_reporter_phone,
                v.id AS verif_id, v.questions_json, v.answers_json, v.ai_verdict, v.ai_confidence,
                v.ai_explanation, v.status AS verif_status, v.handoff_note
         FROM matches m
         JOIN lost_items l ON l.id = m.lost_item_id
         JOIN users lu ON lu.id = l.user_id
         JOIN found_items f ON f.id = m.found_item_id
         JOIN users fu ON fu.id = f.user_id
         LEFT JOIN verifications v ON v.match_id = m.id
         WHERE l.flagged = 0 AND f.flagged = 0
         ORDER BY m.overall_score DESC, m.created_at DESC
         LIMIT 100`
      )
      .all() as any[];

    const matches = rows.map((r) => {
      const isLostOwner = req.user?.id === r.lost_user_id;
      const isFoundReporter = req.user?.id === r.found_user_id;
      const isAdmin = req.user?.role === 'admin';
      const isVerified = r.status === 'verified' || r.status === 'returned';
      const canViewHandoff = isVerified && (isLostOwner || isFoundReporter || isAdmin);

      return {
        id: r.id,
        overall_score: r.overall_score,
        text_score: r.text_score,
        visual_score: r.visual_score,
        location_score: r.location_score,
        date_score: r.date_score,
        category_score: r.category_score,
        ai_reasoning: r.ai_reasoning,
        status: r.status,
        created_at: r.created_at,
        can_verify: Boolean(isLostOwner && r.status !== 'returned'),
        can_confirm_return: Boolean(
          r.status === 'verified' && (isLostOwner || isFoundReporter || isAdmin)
        ),
        is_involved: Boolean(isLostOwner || isFoundReporter),
        lost_item: {
          id: r.lost_item_id,
          title: r.lost_title,
          category: r.lost_category,
          description: r.lost_description,
          lost_date: r.lost_date,
          lost_time: r.lost_time,
          location: r.lost_location,
          image_url: r.lost_image_url,
          status: r.lost_status,
          reporter_display:
            isLostOwner || isAdmin ? r.lost_reporter_name : formatPublicReporterName(r.lost_reporter_name),
        },
        found_item: {
          id: r.found_item_id,
          title: r.found_title,
          category: r.found_category,
          public_description: r.found_public_description,
          found_date: r.found_date,
          found_time: r.found_time,
          location: r.found_location,
          image_url: r.found_image_url,
          status: r.found_status,
          reporter_display:
            isFoundReporter || isAdmin
              ? r.found_reporter_name
              : formatPublicReporterName(r.found_reporter_name),
        },
        verification:
          r.verif_id && (isLostOwner || isFoundReporter || isAdmin)
            ? {
                id: r.verif_id,
                questions: safeParseJson(r.questions_json, []),
                answers: isLostOwner || isAdmin ? safeParseJson(r.answers_json, []) : [],
                ai_verdict: r.ai_verdict,
                ai_confidence: r.ai_confidence,
                ai_explanation: r.ai_explanation,
                status: r.verif_status,
                handoff_note: r.handoff_note,
              }
            : null,
        handoff_contact: canViewHandoff
          ? {
              finder_name: r.found_reporter_name,
              finder_email: r.found_reporter_email,
              finder_phone: r.found_reporter_phone || 'Not provided',
              owner_name: r.lost_reporter_name,
              owner_email: r.lost_reporter_email,
              owner_phone: r.lost_reporter_phone || 'Not provided',
              pickup_location: r.found_location,
            }
          : null,
      };
    });

    res.json({ matches });
  });

  // On-demand AI Matching sweep (Agent 3)
  app.post('/api/matches/run', requireAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      const pairs = db
        .prepare(
          `SELECT l.id AS lost_id, f.id AS found_id
           FROM lost_items l
           JOIN found_items f ON f.status IN ('open', 'matched') AND f.flagged = 0
           WHERE l.status IN ('open', 'matched') AND l.flagged = 0
             AND NOT EXISTS (
               SELECT 1 FROM matches m WHERE m.lost_item_id = l.id AND m.found_item_id = f.id
             )
           ORDER BY (CASE WHEN LOWER(l.category) = LOWER(f.category) THEN 0 ELSE 1 END), l.created_at DESC
           LIMIT 6`
        )
        .all() as Array<{ lost_id: number; found_id: number }>;

      let evaluated = 0;
      let created = 0;

      for (const pair of pairs) {
        const lost = db.prepare('SELECT * FROM lost_items WHERE id = ?').get(pair.lost_id) as any;
        const found = db.prepare('SELECT * FROM found_items WHERE id = ?').get(pair.found_id) as any;
        if (!lost || !found) continue;

        evaluated += 1;
        const score = await runMatchingAgent(lost, found);
        if (score.overall_score >= 45) {
          const insertRes = db
            .prepare(
              `INSERT OR IGNORE INTO matches
               (lost_item_id, found_item_id, overall_score, text_score, visual_score, location_score, date_score, category_score, ai_reasoning, status)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
            )
            .run(
              lost.id,
              found.id,
              score.overall_score,
              score.text_score,
              score.visual_score,
              score.location_score,
              score.date_score,
              score.category_score,
              score.reasoning
            );

          if (insertRes.changes > 0) {
            created += 1;
            const matchId = Number(insertRes.lastInsertRowid);
            db.prepare(`UPDATE lost_items SET status = 'matched' WHERE id = ? AND status = 'open'`).run(lost.id);
            db.prepare(`UPDATE found_items SET status = 'matched' WHERE id = ? AND status = 'open'`).run(found.id);

            createNotification(
              lost.user_id,
              'match_found',
              `Potential match identified (${score.overall_score}% confidence)`,
              `Matching Agent paired "${lost.title}" with a found report from ${found.location}. Start ownership verification to confirm.`,
              matchId
            );
            if (found.user_id !== lost.user_id) {
              createNotification(
                found.user_id,
                'match_found',
                `Found item matched (${score.overall_score}% confidence)`,
                `Your found report "${found.title}" has a new candidate match awaiting owner verification.`,
                matchId
              );
            }
            logAgentActivity(
              'Agent 3 – Matching Agent',
              'Batch scan match',
              `Paired Lost #${lost.id} with Found #${found.id} at ${score.overall_score}% confidence.`
            );
          }
        }
      }

      res.json({ evaluated, created });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Agent 4A – Start Ownership Verification (generates 3 secret-backed questions)
  app.post('/api/matches/:id/verify/start', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = Number(req.params.id);
    if (!Number.isInteger(matchId)) {
      return res.status(400).json({ error: 'Invalid match ID.' });
    }

    const row = db
      .prepare(
        `SELECT m.*, l.user_id AS lost_user_id, l.title AS lost_title, l.description AS lost_description,
                f.title AS found_title, f.public_description AS found_public_description,
                f.private_details AS found_private_details, f.ai_analysis_json AS found_ai_analysis_json
         FROM matches m
         JOIN lost_items l ON l.id = m.lost_item_id
         JOIN found_items f ON f.id = m.found_item_id
         WHERE m.id = ?`
      )
      .get(matchId) as any;

    if (!row) {
      return res.status(404).json({ error: 'Match not found.' });
    }
    if (row.lost_user_id !== req.user!.id) {
      return res.status(403).json({
        error: 'Only the person who filed this lost-item report can complete ownership verification.',
      });
    }

    const existing = db.prepare('SELECT * FROM verifications WHERE match_id = ?').get(matchId) as any;
    if (existing && existing.questions_json && existing.questions_json !== '[]') {
      return res.json({
        verification: {
          id: existing.id,
          questions: safeParseJson(existing.questions_json, []),
          answers: safeParseJson(existing.answers_json, []),
          ai_verdict: existing.ai_verdict,
          ai_confidence: existing.ai_confidence,
          ai_explanation: existing.ai_explanation,
          status: existing.status,
        },
      });
    }

    try {
      const questions = await generateVerificationQuestions({
        lostTitle: row.lost_title,
        lostDescription: row.lost_description,
        foundTitle: row.found_title,
        foundPublicDescription: row.found_public_description,
        foundPrivateDetails: row.found_private_details,
        foundAiAnalysisJson: row.found_ai_analysis_json,
      });

      const insertRes = db
        .prepare(
          `INSERT INTO verifications (match_id, claimant_user_id, questions_json, status)
           VALUES (?, ?, ?, 'pending_answers')
           ON CONFLICT(match_id) DO UPDATE SET questions_json = excluded.questions_json, updated_at = datetime('now')`
        )
        .run(matchId, req.user!.id, JSON.stringify(questions));

      db.prepare(`UPDATE matches SET status = 'verifying' WHERE id = ? AND status = 'pending'`).run(matchId);

      logAgentActivity(
        'Agent 4 – Verification & Notification Agent',
        'Challenge generated',
        `Generated ${questions.length} privacy-safe ownership verification questions for Match #${matchId}.`
      );

      res.json({
        verification: {
          id: Number(insertRes.lastInsertRowid) || existing?.id,
          questions,
          answers: [],
          ai_verdict: 'pending',
          ai_confidence: 0,
          ai_explanation: '',
          status: 'pending_answers',
        },
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Agent 4B – Submit Ownership Verification Answers
  app.post('/api/matches/:id/verify/submit', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = Number(req.params.id);
    const answers = Array.isArray(req.body?.answers) ? req.body.answers.map((a: unknown) => String(a || '').trim()) : [];

    if (!Number.isInteger(matchId)) {
      return res.status(400).json({ error: 'Invalid match ID.' });
    }
    if (answers.length === 0 || answers.some((a: string) => a.length < 2)) {
      return res.status(400).json({ error: 'Please answer every verification question thoroughly.' });
    }

    const row = db
      .prepare(
        `SELECT m.*, l.user_id AS lost_user_id, l.title AS lost_title,
                f.user_id AS found_user_id, f.title AS found_title,
                f.public_description AS found_public_description,
                f.private_details AS found_private_details,
                f.ai_analysis_json AS found_ai_analysis_json,
                f.location AS found_location,
                fu.name AS found_reporter_name, fu.email AS found_reporter_email, fu.phone AS found_reporter_phone,
                lu.name AS lost_reporter_name, lu.email AS lost_reporter_email, lu.phone AS lost_reporter_phone
         FROM matches m
         JOIN lost_items l ON l.id = m.lost_item_id
         JOIN users lu ON lu.id = l.user_id
         JOIN found_items f ON f.id = m.found_item_id
         JOIN users fu ON fu.id = f.user_id
         WHERE m.id = ?`
      )
      .get(matchId) as any;

    if (!row) return res.status(404).json({ error: 'Match not found.' });
    if (row.lost_user_id !== req.user!.id) {
      return res.status(403).json({ error: 'Only the lost-item reporter can submit verification answers.' });
    }

    const verif = db.prepare('SELECT * FROM verifications WHERE match_id = ?').get(matchId) as any;
    if (!verif) {
      return res.status(400).json({ error: 'Start verification first to receive your questions.' });
    }

    const questions = safeParseJson<Array<{ id: string; question: string; hint: string }>>(verif.questions_json, []);
    const qaPairs = questions.map((q, idx) => ({
      question: q.question,
      answer: answers[idx] || '',
    }));

    try {
      const evaluation = await evaluateVerificationAnswers({
        foundTitle: row.found_title,
        foundPublicDescription: row.found_public_description,
        foundPrivateDetails: row.found_private_details,
        foundAiAnalysisJson: row.found_ai_analysis_json,
        qaPairs,
      });

      const verifStatus = evaluation.approved ? 'approved' : 'denied';
      const matchStatus = evaluation.approved ? 'verified' : 'rejected';

      db.prepare(
        `UPDATE verifications
         SET answers_json = ?, ai_verdict = ?, ai_confidence = ?, ai_explanation = ?, status = ?, updated_at = datetime('now')
         WHERE match_id = ?`
      ).run(
        JSON.stringify(answers),
        verifStatus,
        evaluation.confidence,
        evaluation.explanation,
        verifStatus,
        matchId
      );

      db.prepare('UPDATE matches SET status = ? WHERE id = ?').run(matchStatus, matchId);

      logAgentActivity(
        'Agent 4 – Verification & Notification Agent',
        evaluation.approved ? 'Ownership verified' : 'Claim denied',
        `Evaluated Match #${matchId} verification: ${verifStatus.toUpperCase()} (${evaluation.confidence}% confidence).`
      );

      if (evaluation.approved) {
        createNotification(
          row.lost_user_id,
          'verification_approved',
          'Ownership verified — Ready for pickup',
          `Your ownership of "${row.lost_title}" was confirmed (${evaluation.confidence}% confidence). Open AI Match Results to view handoff details.`,
          matchId
        );
        if (row.found_user_id !== row.lost_user_id) {
          createNotification(
            row.found_user_id,
            'verification_approved',
            'Owner verified for your found item',
            `Ownership of "${row.found_title}" has been verified. Open AI Match Results to coordinate safe return with the owner.`,
            matchId
          );
        }
      } else {
        createNotification(
          row.lost_user_id,
          'verification_denied',
          'Ownership verification could not be confirmed',
          `Your answers for "${row.lost_title}" did not sufficiently match the hidden item record. You may review the details or await other matches.`,
          matchId
        );
      }

      res.json({
        verification: {
          id: verif.id,
          questions,
          answers,
          ai_verdict: verifStatus,
          ai_confidence: evaluation.confidence,
          ai_explanation: evaluation.explanation,
          status: verifStatus,
        },
        handoff_contact: evaluation.approved
          ? {
              finder_name: row.found_reporter_name,
              finder_email: row.found_reporter_email,
              finder_phone: row.found_reporter_phone || 'Not provided',
              owner_name: row.lost_reporter_name,
              owner_email: row.lost_reporter_email,
              owner_phone: row.lost_reporter_phone || 'Not provided',
              pickup_location: row.found_location,
            }
          : null,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Confirm Item Return / Handoff Complete
  app.post('/api/matches/:id/confirm-return', requireAuth, (req: AuthedRequest, res: Response) => {
    const matchId = Number(req.params.id);
    const handoffNote = String(req.body?.handoff_note || 'Item returned and confirmed in person.').trim().slice(0, 300);

    const row = db
      .prepare(
        `SELECT m.*, l.user_id AS lost_user_id, l.title AS lost_title,
                f.user_id AS found_user_id, f.title AS found_title
         FROM matches m
         JOIN lost_items l ON l.id = m.lost_item_id
         JOIN found_items f ON f.id = m.found_item_id
         WHERE m.id = ?`
      )
      .get(matchId) as any;

    if (!row) return res.status(404).json({ error: 'Match not found.' });
    const allowed =
      req.user!.id === row.lost_user_id ||
      req.user!.id === row.found_user_id ||
      req.user!.role === 'admin';
    if (!allowed) {
      return res.status(403).json({ error: 'You are not authorized to confirm this return.' });
    }
    if (row.status !== 'verified' && req.user!.role !== 'admin') {
      return res.status(400).json({ error: 'Ownership must be verified before confirming return.' });
    }

    db.prepare(`UPDATE matches SET status = 'returned' WHERE id = ?`).run(matchId);
    db.prepare(`UPDATE lost_items SET status = 'returned' WHERE id = ?`).run(row.lost_item_id);
    db.prepare(`UPDATE found_items SET status = 'returned' WHERE id = ?`).run(row.found_item_id);
    db.prepare(
      `UPDATE verifications SET status = 'handoff_confirmed', handoff_note = ?, updated_at = datetime('now') WHERE match_id = ?`
    ).run(handoffNote, matchId);

    createNotification(
      row.lost_user_id,
      'item_returned',
      'Recovery completed',
      `"${row.lost_title}" has been marked as returned. Note: ${handoffNote}`,
      matchId
    );
    if (row.found_user_id !== row.lost_user_id) {
      createNotification(
        row.found_user_id,
        'item_returned',
        'Item return recorded',
        `Thank you for helping return "${row.found_title}". Case #${matchId} is now closed.`,
        matchId
      );
    }

    logAgentActivity(
      'Agent 4 – Verification & Notification Agent',
      'Return completed',
      `Closed Match #${matchId} ("${row.lost_title}") after verified handoff confirmation.`
    );

    res.json({ ok: true });
  });

  // Notifications (strictly user-scoped)
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const notifications = db
      .prepare(
        `SELECT id, type, title, message, related_match_id, is_read, created_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 50`
      )
      .all(req.user!.id);
    res.json({ notifications });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.user!.id);
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // Admin Dashboard API (strictly requireAdmin)
  app.get('/api/admin/dashboard', requireAdmin, (_req: AuthedRequest, res: Response) => {
    const lostItems = db
      .prepare(
        `SELECT l.*, u.name AS reporter_name, u.email AS reporter_email
         FROM lost_items l JOIN users u ON u.id = l.user_id
         ORDER BY l.created_at DESC LIMIT 100`
      )
      .all();

    const foundItems = db
      .prepare(
        `SELECT f.*, u.name AS reporter_name, u.email AS reporter_email
         FROM found_items f JOIN users u ON u.id = f.user_id
         ORDER BY f.created_at DESC LIMIT 100`
      )
      .all();

    const matches = db
      .prepare(
        `SELECT m.*, l.title AS lost_title, f.title AS found_title,
                v.status AS verification_status, v.ai_confidence
         FROM matches m
         JOIN lost_items l ON l.id = m.lost_item_id
         JOIN found_items f ON f.id = m.found_item_id
         LEFT JOIN verifications v ON v.match_id = m.id
         ORDER BY m.created_at DESC LIMIT 100`
      )
      .all();

    const users = db
      .prepare('SELECT id, name, email, role, department, created_at FROM users ORDER BY created_at DESC LIMIT 100')
      .all();

    const agentLogs = db
      .prepare('SELECT id, agent_name, action, summary, created_at FROM agent_logs ORDER BY id DESC LIMIT 30')
      .all();

    res.json({ lostItems, foundItems, matches, users, agentLogs });
  });

  app.patch('/api/admin/items/:type/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const type = req.params.type;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || (type !== 'lost' && type !== 'found')) {
      return res.status(400).json({ error: 'Invalid report type or ID.' });
    }

    const table = type === 'lost' ? 'lost_items' : 'found_items';
    if (typeof req.body?.flagged === 'boolean') {
      db.prepare(`UPDATE ${table} SET flagged = ? WHERE id = ?`).run(req.body.flagged ? 1 : 0, id);
    }
    if (typeof req.body?.status === 'string') {
      const allowedStatuses = ['open', 'matched', 'returned', 'flagged'];
      if (!allowedStatuses.includes(req.body.status)) {
        return res.status(400).json({ error: 'Invalid status value.' });
      }
      db.prepare(`UPDATE ${table} SET status = ? WHERE id = ?`).run(req.body.status, id);
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/items/:type/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const type = req.params.type;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || (type !== 'lost' && type !== 'found')) {
      return res.status(400).json({ error: 'Invalid report type or ID.' });
    }
    const table = type === 'lost' ? 'lost_items' : 'found_items';
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    res.json({ ok: true });
  });

  app.patch('/api/admin/matches/:id', requireAdmin, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const status = String(req.body?.status || '');
    const allowed = ['pending', 'verifying', 'verified', 'rejected', 'returned'];
    if (!Number.isInteger(id) || !allowed.includes(status)) {
      return res.status(400).json({ error: 'Invalid match update request.' });
    }
    const match = db.prepare('SELECT lost_item_id, found_item_id FROM matches WHERE id = ?').get(id) as any;
    if (!match) return res.status(404).json({ error: 'Match not found.' });

    db.prepare('UPDATE matches SET status = ? WHERE id = ?').run(status, id);
    if (status === 'returned') {
      db.prepare(`UPDATE lost_items SET status = 'returned' WHERE id = ?`).run(match.lost_item_id);
      db.prepare(`UPDATE found_items SET status = 'returned' WHERE id = ?`).run(match.found_item_id);
    }
    res.json({ ok: true });
  });

  // Frontend serving: Vite dev middleware in development, dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`The Lost & Found Detective server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
