// Tip Tracker's tables (Nov 25; server/tips.mjs has the rules). Its own module with no imports, so db.mjs can make the
// tables at startup without loading the rest of the app.
// No migration number, like temp_credentials: can't collide with a migration added on another branch.
export function migrateTips(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tip_shifts(id INTEGER PRIMARY KEY, company_id INT NOT NULL, store_id INT, user_id INT NOT NULL,
      day TEXT NOT NULL, part TEXT NOT NULL CHECK(part IN ('lunch','dinner')), position TEXT,
      cash_cents INT NOT NULL DEFAULT 0, card_cents INT NOT NULL DEFAULT 0, tipout_cents INT NOT NULL DEFAULT 0,
      minutes INT, note TEXT, created_at TEXT NOT NULL, updated_at TEXT);
    CREATE INDEX IF NOT EXISTS tip_shifts_user ON tip_shifts(user_id, day);
    CREATE TABLE IF NOT EXISTS tip_owed(id INTEGER PRIMARY KEY, company_id INT NOT NULL, store_id INT, user_id INT NOT NULL,
      shift_id INT, day TEXT NOT NULL, part TEXT, reason TEXT NOT NULL CHECK(reason IN ('cash','card','drawer','other')),
      label TEXT NOT NULL, amount_cents INT NOT NULL, note TEXT, created_at TEXT NOT NULL, updated_at TEXT);
    CREATE INDEX IF NOT EXISTS tip_owed_user ON tip_owed(user_id);
    CREATE INDEX IF NOT EXISTS tip_owed_store ON tip_owed(store_id);
    -- Dec 6 (Tips → Year, server/tipyear.mjs): each person's before / after tip-out choice, averages and What If. Theirs alone.
    CREATE TABLE IF NOT EXISTS tip_prefs(user_id INTEGER PRIMARY KEY, company_id INT NOT NULL, basis TEXT NOT NULL DEFAULT 'before', tip_pct INT NOT NULL DEFAULT 2000,
      guest_cents INT NOT NULL DEFAULT 6000, out_pct INT, out_of TEXT NOT NULL DEFAULT 'tips', plan TEXT, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS tip_payments(id INTEGER PRIMARY KEY, owed_id INT NOT NULL, company_id INT NOT NULL, store_id INT,
      user_id INT NOT NULL, amount_cents INT NOT NULL, paid_on TEXT NOT NULL, by_user INT, by_name TEXT, at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS tip_payments_owed ON tip_payments(owed_id);
  `);
  // Dec 6 (Tommy: "I don't think it should be cash tips / card … it's total tips"): one Total Tips per shift. Every shift
  // logged before gets its cash + card as its total; cash_cents and card_cents stay as they were (nothing is lost) and new
  // shifts leave them at 0.
  const cols = db.prepare('PRAGMA table_info(tip_shifts)').all().map((c) => c.name);
  if (!cols.includes('total_cents')) db.exec('ALTER TABLE tip_shifts ADD COLUMN total_cents INT');
  // Dec 8 (Tips → Year from day one): the usual week someone types before they have 4 weeks of shifts. Empty for everyone else.
  const prefs = db.prepare('PRAGMA table_info(tip_prefs)').all().map((c) => c.name);
  if (!prefs.includes('week_shifts')) db.exec('ALTER TABLE tip_prefs ADD COLUMN week_shifts INT');
  if (!prefs.includes('week_each')) db.exec('ALTER TABLE tip_prefs ADD COLUMN week_each INT');
  db.exec('UPDATE tip_shifts SET total_cents = cash_cents + card_cents WHERE total_cents IS NULL');
}
