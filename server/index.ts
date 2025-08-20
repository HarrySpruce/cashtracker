import express from 'express';
import cookieSession from 'cookie-session';
import path from 'path';
import dotenv from 'dotenv';
import fetch from 'node-fetch';

dotenv.config();

console.log('Environment check:');
console.log('process.env.MONZO_CLIENT_ID:', process.env.MONZO_CLIENT_ID);
console.log('process.env.MONZO_CLIENT_SECRET:', process.env.MONZO_CLIENT_SECRET?.substring(0, 20) + '...');

// Force the new non-confidential client for testing
const CLIENT_ID = 'oauth2client_0000AxN1xfwtfQi3EwsCBu';
const CLIENT_SECRET = 'mnzpub.ftYZe02S34F4m8ZVmUEAsgxFz0cQG+bM60T4HkP9P0cHI9bkoYeUH5k7MXhS3/iKEVWvAaAicbbJ1JevtEBkKQ==';
const PORT = process.env.PORT ? Number(process.env.PORT) : 5175;
const HOST = process.env.HOST || '127.0.0.1';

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
    next();
  });

  app.use(cookieSession({
    name: 'session',
    keys: [process.env.SESSION_KEY || 'devkey'],
    maxAge: 24 * 60 * 60 * 1000,
  }));

  const REDIRECT_URI = process.env.REDIRECT_URI || `http://localhost:${PORT}/api/oauth/callback`;

  // Server-side OAuth routes: start and callback. These perform a secure code->token
  // exchange on the server (so the client_secret is not exposed to the browser).

  app.get('/api/oauth/start', (req, res) => {
    // Generate a random state and store it in the session to validate on callback
    const state = Math.random().toString(36).substring(2);
    if (req.session) {
      (req.session as any).oauth_state = state;
    }

    const params = new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      response_type: 'code',
      scope: 'accounts:read transactions:read balance:read pots:read pots:write webhooks:read webhooks:write offline_access',
      state,
    });

    // Redirect the browser to Monzo's authorization endpoint
    res.redirect(`https://auth.monzo.com/?${params.toString()}`);
  });

  app.get('/api/oauth/callback', async (req, res) => {
    console.log('OAuth callback received:', req.query);
    const { code, state, error, error_description } = req.query as { code?: string; state?: string; error?: string; error_description?: string };

    if (error) {
      console.error('OAuth error in callback:', error, error_description);
      return res.status(400).send(`OAuth error: ${error} - ${error_description || 'Unknown error'}`);
    }

    if (!code || !state) {
      console.error('Missing code or state in callback:', { code: !!code, state: !!state });
      return res.status(400).send('Missing code or state');
    }

    const storedState = req.session ? (req.session as any).oauth_state : null;
    console.log('State validation:', { received: state, stored: storedState });
    if (!storedState || storedState !== state) {
      // Best-effort cleanup
      if (req.session) {
        delete (req.session as any).oauth_state;
      }
      console.error('State mismatch in OAuth callback');
      return res.status(400).send('Invalid state parameter');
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
