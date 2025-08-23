interface LocalStorageData {
  manual_spend_entries?: any[];
  credit_debt?: {
    amex_platinum: number;
    amex_ba: number;
    monzo_flex: number;
  };
  main_account_balance?: string;
  salary_increases?: any[];
}

interface MigrationResult {
  success: boolean;
  message: string;
  migrated: {
    manualEntries: number;
    creditDebt: boolean;
    accountBalance: boolean;
    salaryIncreases: number;
  };
}

export class MigrationTool {
  private baseUrl: string;

  constructor(baseUrl: string = '') {
    this.baseUrl = baseUrl;
  }

  /**
   * Gather all data from localStorage
   */
  gatherLocalStorageData(): LocalStorageData {
    const data: LocalStorageData = {};

    // Manual spend entries
    const manualEntries = localStorage.getItem('manual_spend_entries');
    if (manualEntries) {
      try {
        data.manual_spend_entries = JSON.parse(manualEntries);
      } catch (e) {
        console.warn('Failed to parse manual_spend_entries from localStorage:', e);
      }
    }

    // Credit debt
    const creditDebt = localStorage.getItem('credit_debt');
    if (creditDebt) {
      try {
        data.credit_debt = JSON.parse(creditDebt);
      } catch (e) {
        console.warn('Failed to parse credit_debt from localStorage:', e);
      }
    }

    // Main account balance
    const accountBalance = localStorage.getItem('main_account_balance');
    if (accountBalance) {
      data.main_account_balance = accountBalance;
    }

    // Salary increases (if exists)
    const salaryIncreases = localStorage.getItem('salary_increases');
    if (salaryIncreases) {
      try {
        data.salary_increases = JSON.parse(salaryIncreases);
      } catch (e) {
        console.warn('Failed to parse salary_increases from localStorage:', e);
      }
    }

    return data;
  }

  /**
   * Migrate all localStorage data to the backend
   */
  async migrateToBackend(): Promise<MigrationResult> {
    try {
      // First check if user is authenticated
      console.log('Checking authentication status...');
      
      const authResponse = await fetch(`${this.baseUrl}/api/auth/status`, {
        method: 'GET',
        credentials: 'include', // Important for session cookies
        headers: {
          'Content-Type': 'application/json',
        },
      });
      
      if (!authResponse.ok) {
        console.error('Auth status request failed:', authResponse.status, authResponse.statusText);
        return {
          success: false,
          message: `Authentication check failed: ${authResponse.statusText}`,
          migrated: {
            manualEntries: 0,
            creditDebt: false,
            accountBalance: false,
            salaryIncreases: 0,
          }
        };
      }
      
      const authData = await authResponse.json();
      console.log('Auth status response:', authData);
      
      if (!authData.authenticated) {
        console.log('User is not authenticated');
        return {
          success: false,
          message: 'User not authenticated. Please log in with Monzo first.',
          migrated: {
            manualEntries: 0,
            creditDebt: false,
            accountBalance: false,
            salaryIncreases: 0,
          }
        };
      }
      
      console.log('User is authenticated, proceeding with migration...');

      const localData = this.gatherLocalStorageData();
      const migrated = {
        manualEntries: 0,
        creditDebt: false,
        accountBalance: false,
        salaryIncreases: 0,
      };

      // Migrate manual entries
      if (localData.manual_spend_entries && localData.manual_spend_entries.length > 0) {
        console.log('Migrating', localData.manual_spend_entries.length, 'manual entries...');
        
        const response = await fetch(`${this.baseUrl}/api/user-data/manual-entries/bulk`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ entries: localData.manual_spend_entries }),
        });

        if (response.ok) {
          migrated.manualEntries = localData.manual_spend_entries.length;
          console.log('Successfully migrated', migrated.manualEntries, 'manual entries');
        } else {
          const errorText = await response.text();
          console.warn('Failed to migrate manual entries:', response.status, errorText);
          throw new Error(`Failed to migrate manual entries: ${response.status} ${errorText}`);
        }
      }

      // Migrate credit debt
      if (localData.credit_debt) {
        console.log('Migrating credit debt...');
        
        const response = await fetch(`${this.baseUrl}/api/user-data/credit-debt`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(localData.credit_debt),
        });

        if (response.ok) {
          migrated.creditDebt = true;
          console.log('Successfully migrated credit debt');
        } else {
          const errorText = await response.text();
          console.warn('Failed to migrate credit debt:', response.status, errorText);
          throw new Error(`Failed to migrate credit debt: ${response.status} ${errorText}`);
        }
      }

      // Migrate account balance
      if (localData.main_account_balance) {
        console.log('Migrating account balance...');
        
        const response = await fetch(`${this.baseUrl}/api/user-data/account-balance`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ balance: parseFloat(localData.main_account_balance) }),
        });

        if (response.ok) {
          migrated.accountBalance = true;
          console.log('Successfully migrated account balance');
        } else {
          const errorText = await response.text();
          console.warn('Failed to migrate account balance:', response.status, errorText);
          throw new Error(`Failed to migrate account balance: ${response.status} ${errorText}`);
        }
      }

      // Migrate salary increases
      if (localData.salary_increases && localData.salary_increases.length > 0) {
        console.log('Migrating', localData.salary_increases.length, 'salary increases...');
        
        const response = await fetch(`${this.baseUrl}/api/user-data/salary-increases/bulk`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ increases: localData.salary_increases }),
        });

        if (response.ok) {
          migrated.salaryIncreases = localData.salary_increases.length;
          console.log('Successfully migrated', migrated.salaryIncreases, 'salary increases');
        } else {
          const errorText = await response.text();
          console.warn('Failed to migrate salary increases:', response.status, errorText);
          throw new Error(`Failed to migrate salary increases: ${response.status} ${errorText}`);
        }
      }

      const totalMigrated = migrated.manualEntries + (migrated.creditDebt ? 1 : 0) + 
                          (migrated.accountBalance ? 1 : 0) + migrated.salaryIncreases;

      return {
        success: true,
        message: `Successfully migrated ${totalMigrated} items to backend database.`,
        migrated,
      };

    } catch (error) {
      console.error('Migration failed:', error);
      return {
        success: false,
        message: `Migration failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        migrated: {
          manualEntries: 0,
          creditDebt: false,
          accountBalance: false,
          salaryIncreases: 0,
        }
      };
    }
  }

  /**
   * Clear localStorage after successful migration
   */
  clearLocalStorage(): void {
    const keysToRemove = [
      'manual_spend_entries',
      'credit_debt', 
      'main_account_balance',
      'salary_increases'
    ];

    keysToRemove.forEach(key => {
      localStorage.removeItem(key);
    });

    console.log('LocalStorage data cleared after migration');
  }

  /**
   * Check if localStorage is empty (needs data from backend)
   */
  isLocalStorageEmpty(): boolean {
    const data = this.gatherLocalStorageData();
    return !(
      (data.manual_spend_entries && data.manual_spend_entries.length > 0) ||
      data.credit_debt ||
      data.main_account_balance ||
      (data.salary_increases && data.salary_increases.length > 0)
    );
  }

  /**
   * Migrate data from backend to localStorage (reverse migration)
   */
  async migrateFromBackend(): Promise<MigrationResult> {
    try {
      // Check authentication first
      const authResponse = await fetch(`${this.baseUrl}/api/auth/status`, {
        method: 'GET',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      
      if (!authResponse.ok) {
        console.log('Auth check failed, skipping reverse migration');
        return {
          success: false,
          message: 'Not authenticated - skipping data sync',
          migrated: {
            manualEntries: 0,
            creditDebt: false,
            accountBalance: false,
            salaryIncreases: 0,
          }
        };
      }
      
      const authData = await authResponse.json();
      if (!authData.authenticated) {
        console.log('User not authenticated, skipping reverse migration');
        return {
          success: false,
          message: 'Not authenticated - skipping data sync',
          migrated: {
            manualEntries: 0,
            creditDebt: false,
            accountBalance: false,
            salaryIncreases: 0,
          }
        };
      }

      console.log('Syncing data from backend to localStorage...');
      
      const migrated = {
        manualEntries: 0,
        creditDebt: false,
        accountBalance: false,
        salaryIncreases: 0,
      };

      // Fetch manual entries
      try {
        const manualEntriesResponse = await fetch(`${this.baseUrl}/api/user-data/manual-entries`, {
          method: 'GET',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });

        if (manualEntriesResponse.ok) {
          const entries = await manualEntriesResponse.json();
          if (entries.length > 0) {
            localStorage.setItem('manual_spend_entries', JSON.stringify(entries));
            migrated.manualEntries = entries.length;
            console.log('Synced', entries.length, 'manual entries to localStorage');
          }
        }
      } catch (error) {
        console.warn('Failed to sync manual entries:', error);
      }

      // Fetch credit debt
      try {
        const creditDebtResponse = await fetch(`${this.baseUrl}/api/user-data/credit-debt`, {
          method: 'GET',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });

        if (creditDebtResponse.ok) {
          const creditDebt = await creditDebtResponse.json();
          if (creditDebt) {
            localStorage.setItem('credit_debt', JSON.stringify(creditDebt));
            migrated.creditDebt = true;
            console.log('Synced credit debt to localStorage');
          }
        }
      } catch (error) {
        console.warn('Failed to sync credit debt:', error);
      }

      // Fetch account balance
      try {
        const balanceResponse = await fetch(`${this.baseUrl}/api/user-data/account-balance`, {
          method: 'GET',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });

        if (balanceResponse.ok) {
          const balanceData = await balanceResponse.json();
          if (balanceData && balanceData.balance !== undefined) {
            localStorage.setItem('main_account_balance', balanceData.balance.toString());
            migrated.accountBalance = true;
            console.log('Synced account balance to localStorage');
          }
        }
      } catch (error) {
        console.warn('Failed to sync account balance:', error);
      }

      // Fetch salary increases
      try {
        const salaryResponse = await fetch(`${this.baseUrl}/api/user-data/salary-increases`, {
          method: 'GET',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });

        if (salaryResponse.ok) {
          const increases = await salaryResponse.json();
          if (increases.length > 0) {
            localStorage.setItem('salary_increases', JSON.stringify(increases));
            migrated.salaryIncreases = increases.length;
            console.log('Synced', increases.length, 'salary increases to localStorage');
          }
        }
      } catch (error) {
        console.warn('Failed to sync salary increases:', error);
      }

      const totalSynced = migrated.manualEntries + (migrated.creditDebt ? 1 : 0) + 
                         (migrated.accountBalance ? 1 : 0) + migrated.salaryIncreases;

      if (totalSynced > 0) {
        console.log('Successfully synced', totalSynced, 'items from backend to localStorage');
      }

      return {
        success: true,
        message: totalSynced > 0 ? `Synced ${totalSynced} items from backend` : 'No data to sync',
        migrated,
      };

    } catch (error) {
      console.error('Reverse migration failed:', error);
      return {
        success: false,
        message: `Sync failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        migrated: {
          manualEntries: 0,
          creditDebt: false,
          accountBalance: false,
          salaryIncreases: 0,
        }
      };
    }
  }

  /**
   * Auto-sync data on app load if localStorage is empty
   */
  async autoSyncOnLoad(): Promise<boolean> {
    if (this.isLocalStorageEmpty()) {
      console.log('localStorage is empty, attempting to sync from backend...');
      const result = await this.migrateFromBackend();
      return result.success;
    }
    console.log('localStorage has data, skipping auto-sync');
    return false;
  }

  /**
   * Get migration preview without actually migrating
   */
  getMigrationPreview(): {
    hasData: boolean;
    summary: {
      manualEntries: number;
      hasCreditDebt: boolean;
      hasAccountBalance: boolean;
      salaryIncreases: number;
    };
  } {
    const data = this.gatherLocalStorageData();
    
    return {
      hasData: !!(
        (data.manual_spend_entries && data.manual_spend_entries.length > 0) ||
        data.credit_debt ||
        data.main_account_balance ||
        (data.salary_increases && data.salary_increases.length > 0)
      ),
      summary: {
        manualEntries: data.manual_spend_entries?.length || 0,
        hasCreditDebt: !!data.credit_debt,
        hasAccountBalance: !!data.main_account_balance,
        salaryIncreases: data.salary_increases?.length || 0,
      }
    };
  }
}

export default MigrationTool;