import express from 'express';
import cookieSession from 'cookie-session';
import path from 'path';
import dotenv from 'dotenv';
import fetch from 'node-fetch';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';

dotenv.config();

// Database setup
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.join(__dirname, 'data');
const DB_PATH = path.join(dataDir, 'moneymaxxer.db');

// Create data directory
import('fs/promises').then(fs => 
  fs.mkdir(dataDir, { recursive: true }).catch(() => {
    console.log('Data directory already exists or created');
  })
);

const db = new Database(DB_PATH);
db.pragma('foreign_keys = ON');

// Initialize database schema
function initializeDatabase() {
  console.log('Initializing database...');
  
  // Users table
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

  // Manual entries
  db.exec(`
    CREATE TABLE IF NOT EXISTS manual_entries (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      amount REAL NOT NULL,
      card TEXT NOT NULL,
      description TEXT,
      category TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);
  
  // Add category column to existing tables (migration)
  try {
    db.exec(`ALTER TABLE manual_entries ADD COLUMN category TEXT`);
    console.log('✅ Added category column to manual_entries table');
  } catch (err) {
    // Column already exists, ignore error
    console.log('✅ Category column already exists in manual_entries table');
    console.log('Migration error (expected if column exists):', err);
  }
  
  // Verify the schema
  try {
    const schemaCheck = db.prepare(`PRAGMA table_info(manual_entries)`).all();
    console.log('📋 manual_entries table schema:');
    schemaCheck.forEach((col: any) => {
      console.log(`  - ${col.name}: ${col.type} ${col.notnull ? 'NOT NULL' : 'NULL'} ${col.dflt_value ? `DEFAULT ${col.dflt_value}` : ''}`);
    });
    
    const hasCategoryColumn = schemaCheck.some((col: any) => col.name === 'category');
    console.log(`🔍 Category column exists: ${hasCategoryColumn ? '✅ YES' : '❌ NO'}`);
  } catch (err) {
    console.error('Failed to check table schema:', err);
  }

  // Credit debt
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

  // Account balance
  db.exec(`
    CREATE TABLE IF NOT EXISTS account_balance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      main_account_balance REAL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // Salary increases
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

// Initialize database first
initializeDatabase();

// Database queries (prepared after tables are created)
const userQueries = {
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

const manualEntryQueries = {
  getAllForUser: db.prepare(`
    SELECT * FROM manual_entries WHERE user_id = ? ORDER BY date DESC
  `),
  
  insert: db.prepare(`
    INSERT INTO manual_entries (id, user_id, date, amount, card, description, category)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `),
  
  delete: db.prepare(`
    DELETE FROM manual_entries WHERE id = ? AND user_id = ?
  `),
  
  deleteAllForUser: db.prepare(`
    DELETE FROM manual_entries WHERE user_id = ?
  `),
  
  insertBulk: db.prepare(`
    INSERT OR REPLACE INTO manual_entries (id, user_id, date, amount, card, description, category)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `),
};

const creditDebtQueries = {
  getForUser: db.prepare(`
    SELECT * FROM credit_debt WHERE user_id = ?
  `),
  
  insertOrUpdate: db.prepare(`
    INSERT OR REPLACE INTO credit_debt (user_id, amex_platinum, amex_ba, monzo_flex, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  `),
};

const accountBalanceQueries = {
  getForUser: db.prepare(`
    SELECT * FROM account_balance WHERE user_id = ?
  `),
  
  insertOrUpdate: db.prepare(`
    INSERT OR REPLACE INTO account_balance (user_id, main_account_balance, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
  `),
};

const salaryIncreaseQueries = {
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

console.log('Environment check:');
console.log('process.env.MONZO_CLIENT_ID:', process.env.MONZO_CLIENT_ID);
console.log('process.env.MONZO_CLIENT_SECRET:', process.env.MONZO_CLIENT_SECRET?.substring(0, 20) + '...');

// Force the new non-confidential client for testing
const CLIENT_ID = 'oauth2client_0000AxN1xfwtfQi3EwsCBu';
const CLIENT_SECRET = 'mnzpub.ftYZe02S34F4m8ZVmUEAsgxFz0cQG+bM60T4HkP9P0cHI9bkoYeUH5k7MXhS3/iKEVWvAaAicbbJ1JevtEBkKQ==';
const PORT = process.env.PORT ? Number(process.env.PORT) : 5175;
const HOST = process.env.HOST || '0.0.0.0';

if (!process.env.MONZO_CLIENT_ID || !process.env.MONZO_CLIENT_SECRET) {
  console.warn('MONZO_CLIENT_ID or MONZO_CLIENT_SECRET not set in environment — using local dev fallback values (not for production).');
}

console.log('Using CLIENT_ID:', CLIENT_ID);
console.log('Using CLIENT_SECRET:', CLIENT_SECRET.substring(0, 20) + '...');

async function main() {
  const app = express();

  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  // Debug middleware to log all API requests
  app.use('/api', (req, res, next) => {
    console.log(`API Request: ${req.method} ${req.path}`);
    console.log(`Full URL: ${req.originalUrl}`);
    console.log(`Route matched: /api${req.path}`);
    
    // Special logging for PUT requests
    if (req.method === 'PUT') {
      console.log(`🚨 PUT REQUEST DETECTED: ${req.path}`);
      console.log(`🚨 PUT Body:`, req.body);
      console.log(`🚨 PUT Headers:`, req.headers);
    }
    
    next();
  });

  app.use(cookieSession({
    name: 'session',
    keys: [process.env.SESSION_KEY || 'devkey'],
    maxAge: 24 * 60 * 60 * 1000,
    httpOnly: true,
    secure: false, // Set to true in production with HTTPS
    sameSite: 'lax'
  }));

  const REDIRECT_URI = process.env.REDIRECT_URI || `http://localhost:${PORT}/api/oauth/callback`;

  // Server-side OAuth routes: start and callback. These perform a secure code->token
  // exchange on the server (so the client_secret is not exposed to the browser).

  app.get('/api/oauth/start', (req, res) => {
    // Generate a random state and store it in the session to validate on callback
    const state = Math.random().toString(36).substring(2);
    console.log('OAuth start - generating state:', state);
    
    if (req.session) {
      (req.session as any).oauth_state = state;
      console.log('OAuth start - state stored in session:', (req.session as any).oauth_state);
    } else {
      console.error('OAuth start - no session available');
    }

    const params = new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      response_type: 'code',
      scope: 'accounts:read transactions:read balance:read pots:read pots:write webhooks:read webhooks:write offline_access',
      state,
    });

    console.log('OAuth start - redirecting to:', `https://auth.monzo.com/?${params.toString()}`);
    // Redirect the browser to Monzo's authorization endpoint
    res.redirect(`https://auth.monzo.com/?${params.toString()}`);
  });

  app.get('/api/oauth/callback', async (req, res) => {
    console.log('OAuth callback received:', req.query);
    console.log('OAuth callback - session exists:', !!req.session);
    console.log('OAuth callback - session data:', req.session);
    
    const { code, state, error, error_description } = req.query as { code?: string; state?: string; error?: string; error_description?: string };

    if (error) {
      console.error('OAuth error in callback:', error, error_description);
      return res.redirect(`/?error=${error}&error_description=${encodeURIComponent(error_description || 'Unknown error')}`);
    }

    if (!code || !state) {
      console.error('Missing code or state in callback:', { code: !!code, state: !!state });
      return res.redirect('/?error=oauth_error&error_description=' + encodeURIComponent('Missing code or state'));
    }

    const storedState = req.session ? (req.session as any).oauth_state : null;
    console.log('State validation:', { received: state, stored: storedState });
    
    // For development, let's be more lenient with state validation temporarily
    const isDev = process.env.NODE_ENV !== 'production';
    if (!storedState || storedState !== state) {
      if (isDev) {
        console.warn('State mismatch in dev mode - proceeding anyway');
      } else {
        // Best-effort cleanup
        if (req.session) {
          delete (req.session as any).oauth_state;
        }
        console.error('State mismatch in OAuth callback');
        return res.redirect('/?error=oauth_error&error_description=' + encodeURIComponent('Invalid state parameter'));
      }
    }

    // Exchange the authorization code for tokens on the server
    try {
      console.log('Exchanging authorization code for token...');
      console.log('Using client_id:', CLIENT_ID);
      console.log('Using redirect_uri:', REDIRECT_URI);
      
      const tokenResp = await fetch('https://api.monzo.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          redirect_uri: REDIRECT_URI,
          code,
        }).toString(),
      });

      console.log('Token exchange response status:', tokenResp.status);
      if (!tokenResp.ok) {
        const err = await tokenResp.text().catch(() => 'unknown error');
        console.error('Token exchange failed:', tokenResp.status, err);
        return res.status(502).send('Failed to exchange code for token');
      }

      const tokenData: any = await tokenResp.json();
      console.log('Token exchange successful, received token with scopes:', tokenData.scope);

      // Store tokens in session (demo-only; consider persistent storage for production)
      if (req.session) {
        (req.session as any).access_token = tokenData.access_token;
        if (tokenData.refresh_token) (req.session as any).refresh_token = tokenData.refresh_token;
        delete (req.session as any).oauth_state;
      }

      // Redirect back to the frontend app; the SPA can call /api/auth/status to learn auth state
      return res.redirect('/?auth=success');
    } catch (err) {
      console.error('Error during token exchange:', err);
      return res.status(500).send('Internal server error during token exchange');
    }
  });

  app.get('/api/auth/status', (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    console.log('Auth status check - has token:', !!accessToken, accessToken ? `(${accessToken.substring(0, 20)}...)` : '');
    res.json({ authenticated: !!accessToken });
  });

  // Debug endpoint to check token scopes
  app.get('/api/auth/debug', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.json({ error: 'No token' });
    }

    try {
      // Try to call the Monzo whoami endpoint to see token info
      const resp = await fetch('https://api.monzo.com/ping/whoami', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await resp.json();
      console.log('Token debug info:', data);
      res.json(data);
    } catch (err) {
      console.error('Error checking token:', err);
      res.status(500).json({ error: 'Failed to check token' });
    }
  });

  // Helper function to get current user ID
  async function getCurrentUserId(accessToken: string): Promise<number | null> {
    if (!accessToken) {
      console.log('No access token provided to getCurrentUserId');
      return null;
    }

    console.log('Getting user ID for token:', accessToken.substring(0, 20) + '...');
    
    try {
      // Set a timeout for the Monzo API call
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

      // Get user info from Monzo API
      const resp = await fetch('https://api.monzo.com/ping/whoami', {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      console.log('Monzo whoami response status:', resp.status);
      
      if (!resp.ok) {
        const errorText = await resp.text();
        console.warn('Failed to get user info from Monzo:', resp.status, errorText);
        return null;
      }
      
      const data: any = await resp.json();
      console.log('Monzo whoami response:', data);
      
      const monzoUserId = data.user_id;
      
      if (!monzoUserId) {
        console.warn('No user_id in Monzo response');
        return null;
      }
      
      console.log('Found Monzo user ID:', monzoUserId);
      
      // Find or create user in our database
      userQueries.findOrCreateByMonzoUserId.run(monzoUserId);
      const user = userQueries.findByMonzoUserId.get(monzoUserId) as any;
      
      if (user) {
        console.log('Found/created database user with ID:', user.id);
        // Update tokens
        userQueries.updateTokens.run(accessToken, null, monzoUserId);
        return user.id;
      }
      
      console.warn('Failed to find/create user in database');
      return null;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        console.error('Monzo API request timed out');
      } else {
        console.error('Error getting current user ID:', err);
      }
      return null;
    }
  }

  // Returns current authenticated state and, if authenticated, a small slice of Monzo account data
  app.get('/api/auth/user', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.json({ authenticated: false });
    }

    try {
      const resp = await fetch('https://api.monzo.com/accounts', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => 'unknown');
        console.warn('Failed to fetch accounts from Monzo:', errText);
        return res.status(502).json({ authenticated: true, accounts: null });
      }
  const data: any = await resp.json();
  // return accounts (small payload)
  return res.json({ authenticated: true, accounts: data.accounts || [] });
    } catch (err) {
      console.error('Error proxying Monzo accounts:', err);
      return res.status(500).json({ authenticated: true, accounts: null });
    }
  });

  app.get('/api/auth/logout', (req, res) => {
    console.log('User logged out, clearing session');
    req.session = null as any;
    res.json({ ok: true });
  });

  // Temporary session sharing for mobile access
  const mobileTokens = new Map<string, { accessToken: string, expires: number }>();

  // Generate a temporary token for mobile access
  app.post('/api/auth/mobile-token', (req, res) => {
    console.log('Mobile token request received');
    
    const accessToken = req.session ? (req.session as any).access_token : null;
    console.log('Has access token:', !!accessToken);
    
    if (!accessToken) {
      console.log('No access token, returning 401');
      return res.status(401).json({ error: 'Not authenticated' });
    }

    // Generate a random token that expires in 5 minutes
    const mobileToken = Math.random().toString(36).substring(2) + Math.random().toString(36).substring(2);
    const expires = Date.now() + 5 * 60 * 1000; // 5 minutes

    mobileTokens.set(mobileToken, { accessToken, expires });
    
    console.log('Generated mobile token:', mobileToken, 'expires at:', new Date(expires));
    res.json({ mobileToken, expires });
  });

  // Use mobile token to authenticate mobile session
  app.post('/api/auth/mobile-login', (req, res) => {
    const { mobileToken } = req.body;
    if (!mobileToken) {
      return res.status(400).json({ error: 'Missing mobile token' });
    }

    const tokenData = mobileTokens.get(mobileToken);
    if (!tokenData) {
      return res.status(401).json({ error: 'Invalid mobile token' });
    }

    if (Date.now() > tokenData.expires) {
      mobileTokens.delete(mobileToken);
      return res.status(401).json({ error: 'Mobile token expired' });
    }

    // Set the session with the access token
    if (req.session) {
      (req.session as any).access_token = tokenData.accessToken;
      console.log('Mobile session authenticated with token:', mobileToken);
    }

    // Clean up the used token
    mobileTokens.delete(mobileToken);

    res.json({ success: true });
  });

  // Allow setting a personal access token via POST
  app.post('/api/auth/token', (req, res) => {
    const { access_token } = req.body;
    if (!access_token) {
      return res.status(400).json({ error: 'Missing access_token' });
    }

    // Store the personal access token in session like OAuth tokens
    if (req.session) {
      (req.session as any).access_token = access_token;
      console.log('Personal access token stored in session');
    }

    res.json({ success: true });
  });

  // Simple health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Proxy Monzo API endpoints through the backend
  app.get('/api/accounts', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    console.log('Accounts request - has token:', !!accessToken);
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      console.log('Making request to Monzo accounts API...');
      const resp = await fetch('https://api.monzo.com/accounts', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      console.log('Monzo accounts response status:', resp.status);
      if (!resp.ok) {
        const errText = await resp.text().catch(() => 'unknown');
        console.error('Monzo accounts API error:', errText);
        return res.status(502).json({ error: 'Failed to fetch accounts', details: errText });
      }
      const data = await resp.json();
      console.log('Accounts data received:', data.accounts?.length || 0, 'accounts');
      res.json(data);
    } catch (err) {
      console.error('Error proxying accounts:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.get('/api/transactions', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const queryString = new URLSearchParams(req.query as any).toString();
      const resp = await fetch(`https://api.monzo.com/transactions?${queryString}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => 'unknown');
        console.warn('Failed to fetch transactions from Monzo:', errText);
        return res.status(502).json({ error: 'Failed to fetch transactions' });
      }
      const data = await resp.json();
      res.json(data);
    } catch (err) {
      console.error('Error proxying transactions:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.get('/api/pots', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const queryString = new URLSearchParams(req.query as any).toString();
      const url = queryString ? `https://api.monzo.com/pots?${queryString}` : 'https://api.monzo.com/pots';
      const resp = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => 'unknown');
        console.warn('Failed to fetch pots from Monzo:', errText);
        return res.status(502).json({ error: 'Failed to fetch pots' });
      }
      const data = await resp.json();
      res.json(data);
    } catch (err) {
      console.error('Error proxying pots:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Update/rename a pot
  app.patch('/api/pots/:potId', async (req, res) => {
    console.log('PATCH /api/pots/:potId endpoint hit!');
    console.log('Request params:', req.params);
    console.log('Request body:', req.body);
    
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      console.log('No access token found in session');
      return res.status(401).json({ error: 'Not authenticated' });
    }

    const { potId } = req.params;
    const { name } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Missing pot name' });
    }

    try {
      console.log(`Updating pot ${potId} with new name: ${name}`);
      const resp = await fetch(`https://api.monzo.com/pots/${potId}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          name: name,
        }).toString(),
      });

      console.log('Pot update response status:', resp.status);
      if (!resp.ok) {
        const errText = await resp.text().catch(() => 'unknown');
        console.error('Failed to update pot:', errText);
        return res.status(502).json({ error: 'Failed to update pot', details: errText });
      }

      const data = await resp.json();
      console.log('Pot update successful');
      res.json(data);
    } catch (err) {
      console.error('Error updating pot:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // User Data API Endpoints
  
  // Manual Entries
  app.get('/api/user-data/manual-entries', async (req, res) => {
    console.log('GET /api/user-data/manual-entries - checking authentication...');
    
    const accessToken = req.session ? (req.session as any).access_token : null;
    console.log('Has session:', !!req.session);
    console.log('Has access token:', !!accessToken);
    
    if (!accessToken) {
      console.log('No access token found, returning 401');
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      console.log('Getting user ID...');
      const userId = await getCurrentUserId(accessToken);
      console.log('Got user ID:', userId);
      
      if (!userId) {
        console.log('Failed to get user ID, returning 401');
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      console.log('Fetching manual entries for user:', userId);
      const entries = manualEntryQueries.getAllForUser.all(userId);
      console.log('Found', entries.length, 'manual entries');
      
      res.json(entries);
    } catch (err) {
      console.error('Error fetching manual entries:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/api/user-data/manual-entries', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const { id, date, amount, card, description, category } = req.body;
      manualEntryQueries.insert.run(id, userId, date, amount, card, description || '', category || 'general');
      res.json({ success: true });
    } catch (err) {
      console.error('Error saving manual entry:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/api/user-data/manual-entries/bulk', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const { entries } = req.body;
      if (!Array.isArray(entries)) {
        return res.status(400).json({ error: 'Invalid entries format' });
      }

      // Clear existing entries
      manualEntryQueries.deleteAllForUser.run(userId);

      // Insert new entries
      for (const entry of entries) {
        manualEntryQueries.insertBulk.run(
          entry.id, 
          userId, 
          entry.date, 
          entry.amount, 
          entry.card, 
          entry.description || '',
          entry.category || 'general'
        );
      }

      res.json({ success: true, count: entries.length });
    } catch (err) {
      console.error('Error bulk saving manual entries:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Test endpoint to verify PUT requests work
  app.put('/api/test-put', (req, res) => {
    console.log('🧪 TEST PUT endpoint hit:', JSON.stringify(req.body));
    res.json({ message: 'PUT test successful', body: req.body });
  });

  app.put('/api/user-data/manual-entries/:id', async (req, res) => {
    console.log(`🔄 PUT /api/user-data/manual-entries/${req.params.id} - Update request received`);
    console.log('📥 Full request details:');
    console.log('  - URL:', req.url);
    console.log('  - Method:', req.method);
    console.log('  - Headers:', JSON.stringify(req.headers, null, 2));
    console.log('  - Body:', JSON.stringify(req.body, null, 2));
    console.log('  - Body keys:', Object.keys(req.body || {}));
    console.log('  - Body type:', typeof req.body);
    console.log('  - Category value:', req.body?.category);
    console.log('  - Category type:', typeof req.body?.category);
    
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      console.log('❌ PUT request failed: No access token in session');
      console.log('📊 Session data:', req.session);
      return res.status(401).json({ error: 'Not authenticated' });
    }
    console.log('✅ Access token found, proceeding with update');

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const { id } = req.params;
      const { description, amount, date, category } = req.body;
      
      console.log(`👤 User ID: ${userId}`);
      console.log(`🎯 Target entry ID: ${id}`);
      console.log(`📝 New description: "${description}"`);
      console.log(`💰 Amount: ${amount}`);
      console.log(`📅 Date: ${date}`);
      console.log(`📂 Category: "${category}" (type: ${typeof category})`);
      
      // Update only the provided fields
      const updateFields = [];
      const updateValues = [];
      
      if (description !== undefined) {
        updateFields.push('description = ?');
        updateValues.push(description);
      }
      if (amount !== undefined) {
        updateFields.push('amount = ?');
        updateValues.push(amount);
      }
      if (date !== undefined) {
        updateFields.push('date = ?');
        updateValues.push(date);
      }
      if (category !== undefined) {
        updateFields.push('category = ?');
        updateValues.push(category);
        console.log(`✅ Added category field to update: "${category}"`);
      } else {
        console.log(`❌ Category is undefined, not adding to update fields`);
      }
      
      console.log(`🔧 Update fields: [${updateFields.join(', ')}]`);
      console.log(`📝 Update values: [${updateValues.join(', ')}]`);
      
      if (updateFields.length === 0) {
        console.log(`❌ No fields to update - returning 400 error`);
        return res.status(400).json({ error: 'No fields to update' });
      }
      
      updateValues.push(id, userId); // WHERE conditions
      
      const updateQuery = `UPDATE manual_entries SET ${updateFields.join(', ')} WHERE id = ? AND user_id = ?`;
      console.log(`📝 SQL Query: ${updateQuery}`);
      console.log(`📝 SQL Values:`, updateValues);
      
      const updateStmt = db.prepare(updateQuery);
      const result = updateStmt.run(...updateValues);
      
      console.log(`✅ Database update result:`, result);
      console.log(`📊 Changes made: ${result.changes}`);
      
      if (result.changes === 0) {
        console.log(`❌ No changes made - entry not found or not owned by user`);
        return res.status(404).json({ error: 'Transaction not found or not owned by user' });
      }
      
      // Verify the update by reading the entry back
      const verifyStmt = db.prepare(`SELECT * FROM manual_entries WHERE id = ? AND user_id = ?`);
      const updatedEntry = verifyStmt.get(id, userId);
      console.log(`🔍 Verification - entry after update:`, updatedEntry);
      
      res.json({ success: true, changes: result.changes, updated_entry: updatedEntry });
    } catch (err) {
      console.error('Error updating manual entry:', err);
      res.status(500).json({ error: 'Failed to update manual entry' });
    }
  });

  // Catch-all for unmatched PUT requests to debug
  app.put('/api/user-data/*', (req, res) => {
    console.log('🔥 UNMATCHED PUT REQUEST:', req.originalUrl);
    console.log('🔥 Path:', req.path);
    console.log('🔥 Params:', req.params);
    res.status(404).json({ error: 'PUT route not found', path: req.path });
  });

  app.delete('/api/user-data/manual-entries/:id', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const { id } = req.params;
      manualEntryQueries.delete.run(id, userId);
      res.json({ success: true });
    } catch (err) {
      console.error('Error deleting manual entry:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Cleanup endpoint to remove all "extracted" manual entries
  app.delete('/api/user-data/manual-entries-cleanup-extracted', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      console.log('🧹 Cleaning up extracted manual entries for user:', userId);
      
      // Delete all entries with card = 'extracted'
      const deleteExtractedQuery = db.prepare(`
        DELETE FROM manual_entries 
        WHERE user_id = ? AND card = 'extracted'
      `);
      
      const result = deleteExtractedQuery.run(userId);
      
      console.log(`✅ Deleted ${result.changes} extracted manual entries`);
      res.json({ success: true, deleted: result.changes });
    } catch (err) {
      console.error('Error cleaning up extracted entries:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Credit Debt
  app.get('/api/user-data/credit-debt', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const debt = creditDebtQueries.getForUser.get(userId) as any;
      if (!debt) {
        // Return default values if no debt record exists
        res.json({ amex_platinum: 0, amex_ba: 0, monzo_flex: 0 });
      } else {
        res.json({
          amex_platinum: debt.amex_platinum,
          amex_ba: debt.amex_ba,
          monzo_flex: debt.monzo_flex
        });
      }
    } catch (err) {
      console.error('Error fetching credit debt:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/api/user-data/credit-debt', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const { amex_platinum, amex_ba, monzo_flex } = req.body;
      creditDebtQueries.insertOrUpdate.run(
        userId, 
        amex_platinum || 0, 
        amex_ba || 0, 
        monzo_flex || 0
      );
      res.json({ success: true });
    } catch (err) {
      console.error('Error saving credit debt:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Account Balance
  app.get('/api/user-data/account-balance', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const balance = accountBalanceQueries.getForUser.get(userId) as any;
      if (!balance) {
        res.json({ balance: 65.14 }); // Default value
      } else {
        res.json({ balance: balance.main_account_balance });
      }
    } catch (err) {
      console.error('Error fetching account balance:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/api/user-data/account-balance', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const { balance } = req.body;
      accountBalanceQueries.insertOrUpdate.run(userId, balance);
      res.json({ success: true });
    } catch (err) {
      console.error('Error saving account balance:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // Salary Increases
  app.get('/api/user-data/salary-increases', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const increases = salaryIncreaseQueries.getAllForUser.all(userId);
      res.json(increases);
    } catch (err) {
      console.error('Error fetching salary increases:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/api/user-data/salary-increases', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const { id, date, new_salary, description } = req.body;
      salaryIncreaseQueries.insert.run(id, userId, date, new_salary, description || '');
      res.json({ success: true });
    } catch (err) {
      console.error('Error saving salary increase:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/api/user-data/salary-increases/bulk', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const { increases } = req.body;
      if (!Array.isArray(increases)) {
        return res.status(400).json({ error: 'Invalid increases format' });
      }

      // Clear existing increases
      salaryIncreaseQueries.deleteAllForUser.run(userId);

      // Insert new increases
      for (const increase of increases) {
        salaryIncreaseQueries.insertBulk.run(
          increase.id, 
          userId, 
          increase.date, 
          increase.newSalary, 
          increase.description || ''
        );
      }

      res.json({ success: true, count: increases.length });
    } catch (err) {
      console.error('Error bulk saving salary increases:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.delete('/api/user-data/salary-increases/:id', async (req, res) => {
    const accessToken = req.session ? (req.session as any).access_token : null;
    if (!accessToken) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
      const userId = await getCurrentUserId(accessToken);
      if (!userId) {
        return res.status(401).json({ error: 'Failed to get user ID' });
      }

      const { id } = req.params;
      salaryIncreaseQueries.delete.run(id, userId);
      res.json({ success: true });
    } catch (err) {
      console.error('Error deleting salary increase:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  // In development, mount Vite's dev middleware so Express serves the SPA with HMR
  const isDev = process.env.NODE_ENV !== 'production';
  if (isDev) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
      console.log('Vite middleware mounted (dev mode)');
    } catch (err) {
      console.error('Failed to start Vite middleware:', err);
    }
  } else {
    // Production: serve built files
    const distPath = path.resolve(__dirname, '../dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`Backend listening on http://${HOST}:${PORT}`);
  });

  server.on('error', (err: any) => {
    console.error('Backend failed to start:', err);
    if (err.code === 'EACCES') {
      console.error(`Permission denied when attempting to bind to ${HOST}:${PORT}. Try using a different port or run with sufficient privileges.`);
    }
    process.exit(1);
  });
}

main().catch(err => {
  console.error('Fatal error starting server:', err);
  process.exit(1);
});
