import type { Account, Transaction, TransactionsResponse, AccountsResponse, MonzoApiError, Pot, PotsResponse } from '../types/monzo';

const API_BASE = '/api';

class MonzoApiService {
  private accessToken: string | null = null;

  constructor() {
    // No longer using local token storage - backend handles session
  }

  setAccessToken(token: string) {
    this.accessToken = token;
    localStorage.setItem('monzo_access_token', token);
  }

  clearAccessToken() {
    this.accessToken = null;
    localStorage.removeItem('monzo_access_token');
  }

  private async makeRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${API_BASE}${endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    const response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include', // Include session cookies
    });

    if (response.status === 429) {
      throw new Error('Rate limit exceeded. Please try again later.');
    }

    if (!response.ok) {
      const errorData: MonzoApiError = await response.json().catch(() => ({
        code: 'unknown_error',
        message: `HTTP ${response.status}: ${response.statusText}`,
      }));
      throw new Error(errorData.message || 'API request failed');
    }

    return response.json();
  }

  async getAccounts(): Promise<Account[]> {
    const response = await this.makeRequest<AccountsResponse>('/accounts');
    return response.accounts;
  }

  async getTransactions(
    accountId: string,
    options: {
      since?: string;
      before?: string;
      limit?: number;
    } = {}
  ): Promise<Transaction[]> {
    const params = new URLSearchParams({
      account_id: accountId,
      expand: 'merchant',
      ...Object.fromEntries(
        Object.entries(options).filter(([, value]) => value !== undefined)
      ),
    });

    const response = await this.makeRequest<TransactionsResponse>(
      `/transactions?${params.toString()}`
    );
    return response.transactions;
  }

  async getAllTransactions(accountId: string): Promise<Transaction[]> {
    // Get transactions from the last 2 years to capture full history
    const twoYearsAgo = new Date();
    twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
    const since = twoYearsAgo.toISOString();
    
    const response = await this.makeRequest<TransactionsResponse>(
      `/transactions?account_id=${accountId}&expand=merchant&since=${since}`
    );
    return response.transactions;
  }

  async getFullTransactionHistory(accountId: string): Promise<Transaction[]> {
    // For initial load, get as much history as possible
    // Monzo allows fetching all transactions on first authentication
    const response = await this.makeRequest<TransactionsResponse>(
      `/transactions?account_id=${accountId}&expand=merchant`
    );
    return response.transactions;
  }

  async getPots(accountId?: string): Promise<Pot[]> {
    let endpoint = '/pots';
    if (accountId) {
      endpoint += `?current_account_id=${accountId}`;
    }
    
    const response = await this.makeRequest<PotsResponse>(endpoint);
    return response.pots.filter(pot => !pot.deleted);
  }

  async getAllPots(): Promise<Pot[]> {
    // Get all accounts first to fetch pots for each
    const accounts = await this.getAccounts();
    const allPots: Pot[] = [];
    
    for (const account of accounts) {
      try {
        const accountPots = await this.getPots(account.id);
        allPots.push(...accountPots);
      } catch (error) {
        console.warn(`Failed to load pots for account ${account.id}:`, error);
        // Continue with other accounts even if one fails
      }
    }
    
    return allPots;
  }

  async renamePot(potId: string, newName: string): Promise<boolean> {
    try {
      // Attempt to rename pot via API (may not be supported)
      await this.makeRequest(`/pots/${potId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: newName
        })
      });
      return true;
    } catch (error) {
      console.warn('Failed to rename pot via API - this feature may not be supported:', error);
      return false;
    }
  }

  generateAuthUrl(clientId: string, redirectUri: string, scopes: string[] = ['accounts:read','transactions:read','pots:read','pots:write','offline_access']): string {
    const state = Math.random().toString(36).substring(7);
    // Store state in both localStorage and sessionStorage to improve resilience across redirects
    try {
      localStorage.setItem('oauth_state', state);
      sessionStorage.setItem('oauth_state', state);
    } catch (e) {
      // Storage may be unavailable in some contexts; continue without throwing
      console.warn('Failed to persist oauth_state to storage:', e);
    }
    
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      state: state,
    });

    return `https://auth.monzo.com/?${params.toString()}`;
  }

  async exchangeCodeForToken(
    clientId: string,
    clientSecret: string,
    redirectUri: string,
    code: string,
    state: string
  ): Promise<{ access_token: string; refresh_token?: string }> {
    // Verify state parameter
    // Try both localStorage and sessionStorage for the stored state (some browsers/profiles
    // may differ in when storage is available during redirects).
    let storedState: string | null = null;
    try {
      storedState = localStorage.getItem('oauth_state') || sessionStorage.getItem('oauth_state');
    } catch (e) {
      console.warn('Failed to read oauth_state from storage:', e);
    }

    if (state !== storedState) {
      // Clean up any stored value we can reach before throwing
      try {
        localStorage.removeItem('oauth_state');
      } catch (e) {}
      try {
        sessionStorage.removeItem('oauth_state');
      } catch (e) {}
      throw new Error('Invalid state parameter - possible CSRF attack');
    }

    // Remove stored state when it matched
    try {
      localStorage.removeItem('oauth_state');
    } catch (e) {}
    try {
      sessionStorage.removeItem('oauth_state');
    } catch (e) {}

    const response = await fetch('https://api.monzo.com/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code: code,
      }).toString(),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error_description || 'Failed to exchange code for token');
    }

    const tokenData = await response.json();
    
    // Store tokens
    this.setAccessToken(tokenData.access_token);
    if (tokenData.refresh_token) {
      localStorage.setItem('monzo_refresh_token', tokenData.refresh_token);
    }

    return tokenData;
  }

  async refreshAccessToken(clientId: string, clientSecret: string): Promise<string> {
    const refreshToken = localStorage.getItem('monzo_refresh_token');
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const response = await fetch('https://api.monzo.com/oauth2/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
      }).toString(),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error_description || 'Failed to refresh token');
    }

    const tokenData = await response.json();
    
    // Store new tokens
    this.setAccessToken(tokenData.access_token);
    if (tokenData.refresh_token) {
      localStorage.setItem('monzo_refresh_token', tokenData.refresh_token);
    }

    return tokenData.access_token;
  }

  async isAuthenticated(): Promise<boolean> {
    try {
      const response = await fetch('/api/auth/status', { credentials: 'include' });
      const data = await response.json();
      return data.authenticated;
    } catch {
      return false;
    }
  }
}

export const monzoApi = new MonzoApiService();