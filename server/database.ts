import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Create data directory if it doesn't exist  
const dataDir = path.join(__dirname, 'data');
import('fs/promises').then(fs => 
  fs.mkdir(dataDir, { recursive: true }).catch(() => {
    // Directory might already exist
  })
);

const DB_PATH = path.join(dataDir, 'moneymaxxer.db');
const db = new Database(DB_PATH);

// Enable foreign keys
db.pragma('foreign_keys = ON');

// Initialize database schema
export function initializeDatabase() {
  // Users table for authentication
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      monzo_user_id TEXT UNIQUE,
      access_token TEXT,
      refresh_token TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Manual spend entries
  db.exec(`
    CREATE TABLE IF NOT EXISTS manual_entries (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      amount REAL NOT NULL,
      card TEXT NOT NULL,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // Credit debt tracking
  db.exec(`
    CREATE TABLE IF NOT EXISTS credit_debt (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      amex_platinum REAL DEFAULT 0,
      amex_ba REAL DEFAULT 0,
      monzo_flex REAL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // Main account balance tracking
  db.exec(`
    CREATE TABLE IF NOT EXISTS account_balance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      main_account_balance REAL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // Salary increases planning
  db.exec(`
    CREATE TABLE IF NOT EXISTS salary_increases (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      new_salary REAL NOT NULL,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  console.log('Database initialized successfully');
}

// User management
export const userQueries = {
  findOrCreateByMonzoUserId: db.prepare(`
    INSERT OR IGNORE INTO users (monzo_user_id) VALUES (?)
  `),
  
  findByMonzoUserId: db.prepare(`
    SELECT * FROM users WHERE monzo_user_id = ?
  `),
  
  updateTokens: db.prepare(`
    UPDATE users 
    SET access_token = ?, refresh_token = ?, updated_at = CURRENT_TIMESTAMP 
    WHERE monzo_user_id = ?
  `),
};

// Manual entries
export const manualEntryQueries = {
  getAllForUser: db.prepare(`
    SELECT * FROM manual_entries WHERE user_id = ? ORDER BY date DESC
  `),
  
  insert: db.prepare(`
    INSERT INTO manual_entries (id, user_id, date, amount, card, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `),
  
  update: db.prepare(`
    UPDATE manual_entries 
    SET date = ?, amount = ?, card = ?, description = ?
    WHERE id = ? AND user_id = ?
  `),
  
  delete: db.prepare(`
    DELETE FROM manual_entries WHERE id = ? AND user_id = ?
  `),
  
  deleteAllForUser: db.prepare(`
    DELETE FROM manual_entries WHERE user_id = ?
  `),
  
  insertBulk: db.prepare(`
    INSERT OR REPLACE INTO manual_entries (id, user_id, date, amount, card, description)
    VALUES (?, ?, ?, ?, ?, ?)
  `),
};

// Credit debt
export const creditDebtQueries = {
  getForUser: db.prepare(`
    SELECT * FROM credit_debt WHERE user_id = ?
  `),
  
  insertOrUpdate: db.prepare(`
    INSERT OR REPLACE INTO credit_debt (user_id, amex_platinum, amex_ba, monzo_flex, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  `),
};

// Account balance
export const accountBalanceQueries = {
  getForUser: db.prepare(`
    SELECT * FROM account_balance WHERE user_id = ?
  `),
  
  insertOrUpdate: db.prepare(`
    INSERT OR REPLACE INTO account_balance (user_id, main_account_balance, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
  `),
};

// Salary increases
export const salaryIncreaseQueries = {
  getAllForUser: db.prepare(`
    SELECT * FROM salary_increases WHERE user_id = ? ORDER BY date ASC
  `),
  
  insert: db.prepare(`
    INSERT INTO salary_increases (id, user_id, date, new_salary, description)
    VALUES (?, ?, ?, ?, ?)
  `),
  
  delete: db.prepare(`
    DELETE FROM salary_increases WHERE id = ? AND user_id = ?
  `),
  
  deleteAllForUser: db.prepare(`
    DELETE FROM salary_increases WHERE user_id = ?
  `),
  
  insertBulk: db.prepare(`
    INSERT OR REPLACE INTO salary_increases (id, user_id, date, new_salary, description)
    VALUES (?, ?, ?, ?, ?)
  `),
};

export default db;