const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const dataDir = path.join(__dirname, "..", "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "antifraud.db");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function initDB() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS districts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS officers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      district_id TEXT NOT NULL,
      status TEXT DEFAULT 'online',
      created_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (district_id) REFERENCES districts(id)
    );

    CREATE TABLE IF NOT EXISTS clues (
      id TEXT PRIMARY KEY,
      clue_no TEXT UNIQUE NOT NULL,
      source_type TEXT NOT NULL,
      source_channel TEXT,
      urgency_level TEXT NOT NULL,
      title TEXT NOT NULL,
      victim_name TEXT,
      victim_phone TEXT,
      victim_idcard TEXT,
      victim_address TEXT,
      district_id TEXT,
      risk_amount REAL DEFAULT 0,
      content TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      assigned_officer_id TEXT,
      assigned_at TEXT,
      deadline_at TEXT,
      escalated INTEGER DEFAULT 0,
      escalated_at TEXT,
      escalated_to TEXT,
      escalated_officer_id TEXT,
      first_processing_at TEXT,
      disposal_result TEXT,
      disposal_remark TEXT,
      disposed_at TEXT,
      is_timely INTEGER DEFAULT 1,
      merged_into_id TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      updated_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (district_id) REFERENCES districts(id),
      FOREIGN KEY (assigned_officer_id) REFERENCES officers(id),
      FOREIGN KEY (escalated_officer_id) REFERENCES officers(id),
      FOREIGN KEY (merged_into_id) REFERENCES clues(id)
    );

    CREATE TABLE IF NOT EXISTS clue_merges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      primary_clue_id TEXT NOT NULL,
      merged_clue_id TEXT NOT NULL UNIQUE,
      merged_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (primary_clue_id) REFERENCES clues(id),
      FOREIGN KEY (merged_clue_id) REFERENCES clues(id)
    );

    CREATE TABLE IF NOT EXISTS clue_status_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clue_id TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      operator TEXT,
      remark TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (clue_id) REFERENCES clues(id)
    );

    CREATE TABLE IF NOT EXISTS freeze_orders (
      id TEXT PRIMARY KEY,
      clue_id TEXT NOT NULL UNIQUE,
      freeze_no TEXT UNIQUE NOT NULL,
      involved_accounts TEXT,
      freeze_amount REAL DEFAULT 0,
      recovered_amount REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'freezing',
      applicant TEXT,
      approver TEXT,
      remark TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      updated_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (clue_id) REFERENCES clues(id)
    );

    CREATE TABLE IF NOT EXISTS disposal_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clue_id TEXT NOT NULL,
      officer_id TEXT,
      method TEXT,
      result TEXT,
      remark TEXT,
      contact_time TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (clue_id) REFERENCES clues(id),
      FOREIGN KEY (officer_id) REFERENCES officers(id)
    );

    CREATE TABLE IF NOT EXISTS freeze_items (
      id TEXT PRIMARY KEY,
      freeze_order_id TEXT NOT NULL,
      account_no TEXT NOT NULL,
      account_name TEXT,
      bank_name TEXT,
      freeze_amount REAL NOT NULL DEFAULT 0,
      returned_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'apply_frozen',
      applicant TEXT,
      approver TEXT,
      freeze_at TEXT,
      close_at TEXT,
      remark TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      updated_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (freeze_order_id) REFERENCES freeze_orders(id)
    );

    CREATE TABLE IF NOT EXISTS freeze_returns (
      id TEXT PRIMARY KEY,
      freeze_item_id TEXT NOT NULL,
      return_amount REAL NOT NULL,
      return_to_name TEXT,
      return_to_account TEXT,
      return_to_bank TEXT,
      remark TEXT,
      operator TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (freeze_item_id) REFERENCES freeze_items(id)
    );

    CREATE TABLE IF NOT EXISTS freeze_item_status_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      freeze_item_id TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      operator TEXT,
      remark TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (freeze_item_id) REFERENCES freeze_items(id)
    );

    CREATE INDEX IF NOT EXISTS idx_clues_status ON clues(status);
    CREATE INDEX IF NOT EXISTS idx_clues_district ON clues(district_id);
    CREATE INDEX IF NOT EXISTS idx_clues_urgency ON clues(urgency_level);
    CREATE INDEX IF NOT EXISTS idx_clues_deadline ON clues(deadline_at);
    CREATE INDEX IF NOT EXISTS idx_clues_victim_phone ON clues(victim_phone);
    CREATE INDEX IF NOT EXISTS idx_clues_victim_idcard ON clues(victim_idcard);
    CREATE INDEX IF NOT EXISTS idx_clues_created_at ON clues(created_at);
    CREATE INDEX IF NOT EXISTS idx_clues_merged_into ON clues(merged_into_id);
    CREATE INDEX IF NOT EXISTS idx_clue_logs_clue ON clue_status_logs(clue_id);
    CREATE INDEX IF NOT EXISTS idx_freeze_items_order ON freeze_items(freeze_order_id);
    CREATE INDEX IF NOT EXISTS idx_freeze_returns_item ON freeze_returns(freeze_item_id);
    CREATE INDEX IF NOT EXISTS idx_freeze_item_logs_item ON freeze_item_status_logs(freeze_item_id);
    CREATE INDEX IF NOT EXISTS idx_clue_merges_primary ON clue_merges(primary_clue_id);
  `);
}

module.exports = { db, initDB };
