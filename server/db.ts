import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'lost_and_found.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      department TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lost_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      lost_date TEXT NOT NULL,
      lost_time TEXT DEFAULT '',
      location TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      ai_analysis_json TEXT DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'open',
      flagged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS found_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      public_description TEXT NOT NULL,
      private_details TEXT NOT NULL DEFAULT '',
      found_date TEXT NOT NULL,
      found_time TEXT DEFAULT '',
      location TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      ai_analysis_json TEXT DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'open',
      flagged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lost_item_id INTEGER NOT NULL,
      found_item_id INTEGER NOT NULL,
      overall_score INTEGER NOT NULL,
      text_score INTEGER NOT NULL DEFAULT 0,
      visual_score INTEGER NOT NULL DEFAULT 0,
      location_score INTEGER NOT NULL DEFAULT 0,
      date_score INTEGER NOT NULL DEFAULT 0,
      category_score INTEGER NOT NULL DEFAULT 0,
      ai_reasoning TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(lost_item_id, found_item_id),
      FOREIGN KEY (lost_item_id) REFERENCES lost_items(id) ON DELETE CASCADE,
      FOREIGN KEY (found_item_id) REFERENCES found_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL UNIQUE,
      claimant_user_id INTEGER NOT NULL,
      questions_json TEXT NOT NULL DEFAULT '[]',
      answers_json TEXT NOT NULL DEFAULT '[]',
      ai_verdict TEXT NOT NULL DEFAULT 'pending',
      ai_confidence INTEGER NOT NULL DEFAULT 0,
      ai_explanation TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending_answers',
      handoff_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (claimant_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      related_match_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (related_match_id) REFERENCES matches(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS agent_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_name TEXT NOT NULL,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedInitialData();
}

function seedInitialData() {
  const existingUsers = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (existingUsers.count > 0) return;

  // Seed two standard campus member accounts (never admin; admin uses env var or first-run claim)
  const insertUser = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, department, phone) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const mayaRes = insertUser.run(
    'Maya Patel',
    'maya.patel@campus.edu',
    hashPassword('CampusDemo2026!'),
    'user',
    'Computer Science',
    '555-0142'
  );
  const mayaId = Number(mayaRes.lastInsertRowid);

  const danielRes = insertUser.run(
    'Daniel Brooks',
    'daniel.brooks@campus.edu',
    hashPassword('CampusDemo2026!'),
    'user',
    'Mechanical Engineering',
    '555-0188'
  );
  const danielId = Number(danielRes.lastInsertRowid);

  const priyaRes = insertUser.run(
    'Priya Nair',
    'priya.nair@campus.edu',
    hashPassword('CampusDemo2026!'),
    'user',
    'Library Services',
    '555-0194'
  );
  const priyaId = Number(priyaRes.lastInsertRowid);

  // Seed Lost Items using our generated high-res photos
  const insertLost = db.prepare(`
    INSERT INTO lost_items (user_id, title, category, description, lost_date, lost_time, location, image_url, ai_analysis_json, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const lostLaptop = insertLost.run(
    mayaId,
    'Silver 13-inch Aluminum Ultrabook',
    'Electronics',
    'Left my silver aluminum laptop on the 2nd floor reading table after my algorithms seminar. Small scuff on the front-right palmrest edge and a dark mountain landscape wallpaper.',
    '2026-12-08',
    '16:30',
    'Main Library, 2nd Floor Quiet Study',
    '/src/assets/images/item_silver_laptop_1796909820815.jpg',
    JSON.stringify({
      normalized_category: 'Electronics',
      primary_colors: ['Silver', 'Black'],
      brand_or_model: '13-inch Aluminum Ultrabook',
      distinctive_features: ['Front-right corner scuff', 'Dark mountain desktop wallpaper'],
      keywords: ['laptop', 'silver', 'aluminum', 'ultrabook', 'library', '2nd floor'],
      search_summary: 'Silver 13-inch aluminum laptop with minor front-right corner scuff lost in Main Library.'
    }),
    'matched'
  );

  const lostWallet = insertLost.run(
    danielId,
    'Cognac Brown Leather Bifold Wallet',
    'Wallets & IDs',
    'Misplaced my brown leather bifold wallet with contrast tan stitching near the student union cafe. Contains my campus transit card, a library punch card, and a folded coffee receipt.',
    '2026-12-09',
    '12:15',
    'Student Union Commons, East Cafe Seating',
    '/src/assets/images/item_leather_wallet_1796909822291.jpg',
    JSON.stringify({
      normalized_category: 'Wallets & IDs',
      primary_colors: ['Cognac Brown', 'Tan'],
      brand_or_model: 'Bifold Leather Wallet',
      distinctive_features: ['Contrast light tan perimeter stitching', 'Worn crease along center fold'],
      keywords: ['wallet', 'leather', 'brown', 'cognac', 'bifold', 'student union'],
      search_summary: 'Cognac brown bifold leather wallet with light perimeter stitching lost near Student Union cafe.'
    }),
    'matched'
  );

  const lostHeadphones = insertLost.run(
    mayaId,
    'Matte Navy Over-Ear Wireless Headphones',
    'Electronics',
    'Matte navy blue noise-canceling headphones with brushed silver metallic hinges. Left them in Lecture Hall B after the afternoon machine learning workshop.',
    '2026-12-09',
    '15:40',
    'Engineering Center, Lecture Hall B',
    '/src/assets/images/item_wireless_headphones_1796909821420.jpg',
    JSON.stringify({
      normalized_category: 'Electronics',
      primary_colors: ['Navy Blue', 'Brushed Silver'],
      brand_or_model: 'Over-Ear Wireless Headphones',
      distinctive_features: ['Matte navy earcups', 'Brushed silver metal yokes and sliders', 'Padded leather headband'],
      keywords: ['headphones', 'wireless', 'navy', 'blue', 'silver', 'lecture hall'],
      search_summary: 'Matte navy wireless over-ear headphones with silver metallic hinges lost in Engineering Center.'
    }),
    'open'
  );

  // Seed Found Items (with private_details kept strictly hidden from public APIs!)
  const insertFound = db.prepare(`
    INSERT INTO found_items (user_id, title, category, public_description, private_details, found_date, found_time, location, image_url, ai_analysis_json, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const foundLaptop = insertFound.run(
    priyaId,
    'Silver Aluminum Laptop Found on Study Desk',
    'Electronics',
    'Found an unattended silver ultrabook laptop on a quiet study table near the east windows. Turned in safely at the Main Library Service Desk.',
    'Front-right aluminum edge has a small visible scuff mark. Lockscreen displays a dark blue desert mountain wallpaper. Desktop has 4 blue folders aligned on the right side and an architecture textbook was beside it.',
    '2026-12-08',
    '17:10',
    'Main Library, 2nd Floor Reading Room',
    '/src/assets/images/item_silver_laptop_1796909820815.jpg',
    JSON.stringify({
      normalized_category: 'Electronics',
      primary_colors: ['Silver', 'Black'],
      brand_or_model: 'Aluminum Ultrabook',
      public_safe_summary: 'Silver aluminum laptop discovered on 2nd floor library table.',
      hidden_identifying_traits: [
        'Small scuff mark on the front-right palmrest edge',
        'Dark mountain desert wallpaper on screen',
        'Four blue desktop folders aligned vertically on the right side'
      ],
      keywords: ['laptop', 'silver', 'ultrabook', 'library', 'reading room']
    }),
    'matched'
  );

  const foundWallet = insertFound.run(
    priyaId,
    'Brown Leather Wallet Turned In at Union Desk',
    'Wallets & IDs',
    'Classic brown bifold leather wallet found underneath a booth near the coffee counter in the Student Union.',
    'Inside contains a Metro Campus Transit Pass (blue card), a loyalty punch card with 6 stamps from Bean & Leaf Cafe, and a crumpled December 9 receipt. No cash inside; initials D.B. lightly embossed inside the bill pocket.',
    '2026-12-09',
    '12:50',
    'Student Union Commons, Coffee Counter',
    '/src/assets/images/item_leather_wallet_1796909822291.jpg',
    JSON.stringify({
      normalized_category: 'Wallets & IDs',
      primary_colors: ['Cognac Brown'],
      brand_or_model: 'Leather Bifold Wallet',
      public_safe_summary: 'Brown stitched leather bifold wallet found in Student Union Commons.',
      hidden_identifying_traits: [
        'Metro Campus Transit Pass inside card slot',
        'Bean & Leaf Cafe punch card with 6 stamps',
        'Initials D.B. embossed inside bill compartment'
      ],
      keywords: ['wallet', 'leather', 'brown', 'bifold', 'student union']
    }),
    'matched'
  );

  const foundBottle = insertFound.run(
    danielId,
    'Cobalt Blue Insulated Steel Water Bottle',
    'Personal Accessories',
    'Found a cobalt blue insulated stainless steel bottle with a black paracord carry loop sitting on the courtyard bench.',
    'Small dent near the bottom rim and a faded robotics club barcode sticker on the base.',
    '2026-12-09',
    '11:20',
    'Science Courtyard, South Concrete Bench',
    '/src/assets/images/item_stainless_bottle_1796909822103.jpg',
    JSON.stringify({
      normalized_category: 'Personal Accessories',
      primary_colors: ['Cobalt Blue', 'Matte Black'],
      brand_or_model: 'Insulated Stainless Bottle',
      public_safe_summary: 'Cobalt blue insulated metal water bottle with black braided handle loop.',
      hidden_identifying_traits: [
        'Small dent along bottom rim',
        'Robotics club barcode sticker underneath the base'
      ],
      keywords: ['water bottle', 'blue', 'insulated', 'stainless', 'courtyard']
    }),
    'open'
  );

  const foundBackpack = insertFound.run(
    priyaId,
    'Slate-Blue Canvas Laptop Backpack',
    'Bags & Books',
    'Structured slate-blue canvas backpack with tan leather zipper pulls left on an outdoor oak bench near the Arts Quad.',
    'Front small pocket holds a TI-84 graphing calculator with a yellow tape label on the back, plus a blue spiral notebook titled Physics 202.',
    '2026-12-07',
    '18:05',
    'Arts Quad, North Oak Bench',
    '/src/assets/images/item_campus_backpack_1796909864956.jpg',
    JSON.stringify({
      normalized_category: 'Bags & Books',
      primary_colors: ['Slate Blue', 'Tan'],
      brand_or_model: 'Canvas Laptop Backpack',
      public_safe_summary: 'Slate-blue canvas backpack with tan leather zipper pulls found near Arts Quad.',
      hidden_identifying_traits: [
        'TI-84 graphing calculator with yellow tape label in front pocket',
        'Blue spiral notebook labeled Physics 202'
      ],
      keywords: ['backpack', 'canvas', 'slate blue', 'leather pulls', 'arts quad']
    }),
    'returned'
  );

  // Seed initial matches computed by Agent 3
  const insertMatch = db.prepare(`
    INSERT INTO matches (lost_item_id, found_item_id, overall_score, text_score, visual_score, location_score, date_score, category_score, ai_reasoning, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const match1 = insertMatch.run(
    Number(lostLaptop.lastInsertRowid),
    Number(foundLaptop.lastInsertRowid),
    94,
    93,
    96,
    95,
    95,
    100,
    'Strong multimodal alignment: both records describe and depict a silver 13-inch aluminum ultrabook in the Main Library 2nd Floor within a 40-minute window. Ownership verification is still required to confirm non-public screen and scuff details.',
    'pending'
  );

  const match2 = insertMatch.run(
    Number(lostWallet.lastInsertRowid),
    Number(foundWallet.lastInsertRowid),
    91,
    89,
    94,
    92,
    95,
    100,
    'High correspondence across visual stitching pattern, cognac leather material, Student Union Commons location, and a 35-minute timestamp gap. Verification questions will confirm unseen contents without exposing them publicly.',
    'pending'
  );

  // Seed notifications from Agent 4
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, type, title, message, related_match_id, is_read)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertNotif.run(
    mayaId,
    'match_found',
    'Potential match identified (94% confidence)',
    'Matching Agent linked your lost "Silver 13-inch Aluminum Ultrabook" with a found submission from Main Library 2nd Floor. Complete ownership verification to arrange pickup.',
    Number(match1.lastInsertRowid),
    0
  );

  insertNotif.run(
    danielId,
    'match_found',
    'Potential match identified (91% confidence)',
    'Matching Agent linked your lost "Cognac Brown Leather Bifold Wallet" with a found submission at Student Union Commons. Complete ownership verification to confirm.',
    Number(match2.lastInsertRowid),
    0
  );

  insertNotif.run(
    priyaId,
    'match_found',
    'Found item matched with a lost report',
    'Your found report "Silver Aluminum Laptop Found on Study Desk" has a 94% candidate match awaiting owner verification.',
    Number(match1.lastInsertRowid),
    0
  );

  // Seed agent activity logs
  const insertLog = db.prepare(`
    INSERT INTO agent_logs (agent_name, action, summary) VALUES (?, ?, ?)
  `);
  insertLog.run('Agent 1 – Lost Item Agent', 'Structured extraction', 'Extracted visual attributes and location cues for Silver 13-inch Aluminum Ultrabook.');
  insertLog.run('Agent 2 – Found Item Agent', 'Privacy redaction', 'Separated 3 hidden identifying traits from public listing for Main Library laptop submission.');
  insertLog.run('Agent 3 – Matching Agent', 'Candidate scoring', 'Scored Lost #1 × Found #1 at 94% overall confidence across image, text, location, and time.');
  insertLog.run('Agent 4 – Verification & Notification Agent', 'Alert dispatch', 'Dispatched match alerts to claimant and finder while holding private details pending Q&A verification.');

  // Suppress unused variable warning for lostHeadphones and foundBottle/foundBackpack
  void lostHeadphones;
  void foundBottle;
  void foundBackpack;
}
