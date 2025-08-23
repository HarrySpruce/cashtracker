import { useState, useEffect, useRef } from 'react';
import { AppShell, Container, Title, Text, Button, Group, Loader, Center, Paper, Alert, Badge } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconLogout, IconAlertCircle, IconDatabase } from '@tabler/icons-react';
import { monzoApi } from '../services/monzoApi';
import type { Transaction, Pot } from '../types/monzo';
import type { UnifiedTransaction } from '../types/transactions';
import TransactionList from './TransactionList';
import SpendingOverview from './SpendingOverview';
import CategoryBreakdown from './CategoryBreakdown';
import SpendingChart from './SpendingChart';
import PotBreakdown from './PotBreakdown';
import SavingsPlanner from './SavingsPlanner';
import ManualSpendEntry from './ManualSpendEntry';
import DailyAverages from './DailyAverages';
import SavingsProjector from './SavingsProjector';
import MigrationModal from './MigrationModal';
import MigrationTool from '../utils/migrationTool';
import QRCodeGenerator from './QRCodeGenerator';
import TransactionClassifier from './TransactionClassifier';

interface DashboardProps {
  onLogout: () => void;
}

interface ManualEntry {
  date: string; // YYYY-MM-DD format
  amount: number;
  id: string;
  card: string; // Card type
  description?: string; // OCR or manual description
  category?: string; // Local category classification
}

// Extend Transaction type to include manual entries
type CombinedTransaction = Transaction | {
  id: string;
  created: string;
  description: string;
  amount: number;
  category: string;
  isManualEntry: true;
  card: string;
  isCreditPayment?: boolean;
  matchedTransferId?: string;
  isReconciled?: false;
};

type ReconciledTransaction = {
  id: string;
  created: string;
  description: string;
  amount: 0;
  category: 'transfers';
  isReconciled: true;
  reconciledParts: Array<{
    id: string;
    source: string;
    amount: number; // pence, signed
    description: string;
  }>;
};

export default function Dashboard({ onLogout }: DashboardProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [manualEntries, setManualEntries] = useState<ManualEntry[]>(() => {
    const saved = localStorage.getItem('manual_spend_entries');
    return saved ? JSON.parse(saved) : [];
  });
  const manualEntriesRef = useRef(manualEntries);
  const [pots, setPots] = useState<Pot[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [migrationModalOpen, setMigrationModalOpen] = useState(false);
  const [showMigrationAlert, setShowMigrationAlert] = useState(false);

  useEffect(() => {
    loadAllTransactions();
    loadManualEntriesFromBackend();
    
    // Check if there's localStorage data that can be migrated
    const migrationTool = new MigrationTool();
    const preview = migrationTool.getMigrationPreview();
    if (preview.hasData) {
      setShowMigrationAlert(true);
    }
  }, []);
  
  // Update ref when manualEntries changes
  useEffect(() => {
    manualEntriesRef.current = manualEntries;
  }, [manualEntries]);
  
  // Set up polling for real-time updates in a separate effect
  useEffect(() => {
    // Poll for updates every 3 seconds
    const pollForUpdates = async () => {
      try {
        const response = await fetch('/api/user-data/manual-entries', {
          method: 'GET',
          credentials: 'include',
        });
        
        if (response.ok) {
          const backendEntries = await response.json();
          
          // Use ref to get current state value
          const currentEntries = manualEntriesRef.current;
          const currentData = JSON.stringify(currentEntries);
          const newData = JSON.stringify(backendEntries);
          
          if (currentData !== newData) {
            console.log('📊 Dashboard: Detected data change, updating...');
            setManualEntries(backendEntries);
            localStorage.setItem('manual_spend_entries', JSON.stringify(backendEntries));
            
            // Check for newly reconciled transactions
            const newReconciledCount = backendEntries.filter((e: any) => 
              e.description && e.description.includes('[OCR]')
            ).length;
            const oldReconciledCount = currentEntries.filter((e: any) => 
              e.description && e.description.includes('[OCR]')
            ).length;
            
            if (newReconciledCount > oldReconciledCount) {
              notifications.show({
                title: '✨ Transactions Updated',
                message: `${newReconciledCount - oldReconciledCount} transaction(s) reconciled from mobile OCR`,
                color: 'green',
                icon: '🔄',
              });
            }
          }
        }
      } catch (error) {
        console.debug('Polling error (non-critical):', error);
      }
    };
    
    const pollInterval = setInterval(pollForUpdates, 3000);
    
    // Clean up interval on unmount
    return () => clearInterval(pollInterval);
  }, []); // Only set up once on mount

  const loadAllTransactions = async () => {
    setIsLoading(true);
    try {
      const allTransactions: Transaction[] = [];
      let totalAccounts = 0;
      
      // Load Monzo data
      try {
        const monzoAccounts = await monzoApi.getAccounts();
        totalAccounts += monzoAccounts.length;
        
        // Load pots data
        try {
          const potsData = await monzoApi.getAllPots();
          setPots(potsData);
        } catch (potsError) {
          console.warn('Failed to load Monzo pots:', potsError);
        }
        
        // Load Monzo transactions
        for (const account of monzoAccounts) {
          try {
            let accountTransactions;
            try {
              accountTransactions = await monzoApi.getFullTransactionHistory(account.id);
            } catch (fullHistoryError) {
              console.warn(`Monzo full history failed for ${account.id}, trying recent transactions:`, fullHistoryError);
              accountTransactions = await monzoApi.getAllTransactions(account.id);
            }
            allTransactions.push(...accountTransactions);
          } catch (accountError) {
            console.warn(`Failed to load Monzo transactions for account ${account.id}:`, accountError);
          }
        }
      } catch (monzoError) {
        console.warn('Failed to load Monzo data:', monzoError);
      }

      // TrueLayer integration removed - requires paid subscription for data access
      
      // Filter to show transactions that should be included in spending calculations
      // This includes transfers and other outgoing transactions that affect your spending
      // BUT excludes savings transfers (money going to your own savings accounts)
      setTransactions(allTransactions.filter(t => {
        const category = t.category?.toLowerCase() || '';
        
        // Exclude savings transfers - these are just moving money to your own savings
        if (category.includes('saving') || category === 'savings' || 
            t.description?.toLowerCase().includes('saving') ||
            t.description?.toLowerCase().includes('pot deposit')) {
          return false;
        }
        
        return (
          t.include_in_spending || // Use Monzo's include_in_spending field
          t.amount < 0 || // Also include negative amounts (for backwards compatibility)
          (category && ['transfers', 'transfer'].includes(category)) // Explicitly include transfers
        );
      }));
      
      // Show success notification
      if (allTransactions.length > 0) {
        const dates = allTransactions.map(t => new Date(t.created));
        const earliestDate = new Date(Math.min(...dates.map(d => d.getTime())));
        const latestDate = new Date(Math.max(...dates.map(d => d.getTime())));
        
        const spendingTransactions = allTransactions.filter(t => {
          const category = t.category?.toLowerCase() || '';
          
          // Exclude savings transfers - these are just moving money to your own savings
          if (category.includes('saving') || category === 'savings' || 
              t.description?.toLowerCase().includes('saving') ||
              t.description?.toLowerCase().includes('pot deposit')) {
            return false;
          }
          
          return (
            t.include_in_spending || 
            t.amount < 0 || 
            (category && ['transfers', 'transfer'].includes(category))
          );
        });
        
        notifications.show({
          title: 'Monzo Data Loaded',
          message: `Loaded ${spendingTransactions.length} spending transactions (including transfers) from ${totalAccounts} Monzo accounts${pots.length > 0 ? ` and ${pots.length} savings pots` : ''} (${earliestDate.toLocaleDateString('en-GB')} to ${latestDate.toLocaleDateString('en-GB')})`,
          color: 'green',
        });
      } else {
        notifications.show({
          title: 'No Data Found',
          message: 'No transactions found from any connected accounts',
          color: 'yellow',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
      notifications.show({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Failed to load data',
        color: 'red',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const loadManualEntriesFromBackend = async (showNotification = true) => {
    try {
      console.log('Loading manual entries from backend API...');
      const response = await fetch('/api/user-data/manual-entries', {
        method: 'GET',
        credentials: 'include',
      });
      
      if (response.ok) {
        const backendEntries = await response.json();
        console.log(`Loaded ${backendEntries.length} manual entries from backend`);
        
        // Check if data has changed
        const currentData = JSON.stringify(manualEntries);
        const newData = JSON.stringify(backendEntries);
        const hasChanged = currentData !== newData;
        
        if (hasChanged) {
          setManualEntries(backendEntries);
          
          // Also update localStorage to keep it in sync
          localStorage.setItem('manual_spend_entries', JSON.stringify(backendEntries));
          
          if (showNotification) {
            // Check for reconciled transactions (ones with [OCR] in description)
            const reconciledCount = backendEntries.filter((e: any) => 
              e.description && e.description.includes('[OCR]')
            ).length;
            
            notifications.show({
              title: '🔄 Data Updated',
              message: reconciledCount > 0 
                ? `${reconciledCount} transactions reconciled with OCR data`
                : `Manual entries refreshed from backend`,
              color: 'green',
            });
          }
        }
      } else if (response.status === 404) {
        console.log('No manual entries API endpoint - using localStorage only');
      } else {
        console.warn('Failed to load manual entries from backend:', response.status);
      }
    } catch (error) {
      console.warn('Error loading manual entries from backend:', error);
      // Fall back to localStorage if backend fails
      const saved = localStorage.getItem('manual_spend_entries');
      if (saved) {
        setManualEntries(JSON.parse(saved));
      }
    }
  };

  const handleLogout = () => {
    monzoApi.clearAccessToken();
    onLogout();
  };

  // Category normalization functions
  const normalizeCategory = (category: string) => {
    // Handle empty or null categories
    if (!category || category.trim() === '') {
      return 'uncategorized';
    }
    
    return category.toLowerCase().trim();
  };

  // Create combined transactions including manual entries with credit payment matching
  const createCombinedTransactions = (): UnifiedTransaction[] => {
    const combinedTransactions: CombinedTransaction[] = [...transactions];
    
    // Function to find matching transfers for any manual entry
    const findMatchingTransfer = (manualEntry: ManualEntry): (Transaction | ManualEntry) | null => {
      const paymentAmount = Math.abs(manualEntry.amount);
      const entryDate = new Date(manualEntry.date);
      
      // Helper function to check if amounts match (exact for same day, small tolerance for different days)
      const amountsMatch = (amount1: number, amount2: number, daysDiff: number): boolean => {
        const diff = Math.abs(amount1 - amount2);
        if (daysDiff === 0) {
          return diff <= 0.01; // Almost exact for same day (1p tolerance for rounding)
        } else if (daysDiff <= 1) {
          return diff <= 0.05; // Small tolerance for next day
        } else if (daysDiff <= 3) {
          return diff <= 0.50; // Larger tolerance for up to 3 days
        }
        return false;
      };
      
      // First check Monzo transactions for matching transfers
      const matchingMonzoTransfer = transactions.find(t => {
        const transactionDate = new Date(t.created);
        const daysDifference = Math.abs((transactionDate.getTime() - entryDate.getTime()) / (1000 * 60 * 60 * 24));
        
        // Check if it's a transfer - be more inclusive for MONZO transfers
        const isTransfer = t.category?.toLowerCase().includes('transfer') || 
                          t.description?.toLowerCase().includes('transfer') ||
                          t.description?.toLowerCase().includes('payment') ||
                          t.description?.toLowerCase().includes('amex') ||
                          t.description?.toLowerCase().includes('barclays') ||
                          t.description?.toLowerCase().includes('monzo');
        
        const amountInPounds = Math.abs(t.amount) / 100;
        const amountMatch = amountsMatch(amountInPounds, paymentAmount, daysDifference);
        
        // For transfers between accounts, we need to be more flexible with sign matching
        // Case 1: Standard case - negative manual entry (outgoing) matches positive Monzo transfer (incoming)
        // Case 2: Positive manual entry (refund) matches negative Monzo transfer (outgoing to you)
        // Case 3: Both positive amounts but representing a transfer
        // Case 4: Both negative but representing opposite directions (e.g., both coded as outgoing but one is actually incoming)
        const signMatch = (manualEntry.amount < 0 && t.amount > 0) || 
                         (manualEntry.amount > 0 && t.amount < 0) ||
                         // Special case: both positive amounts but representing a transfer
                         (manualEntry.amount > 0 && t.amount > 0 && isTransfer) ||
                         // Special case: both negative but representing transfer (e.g., Amex refund coded as negative)
                         (manualEntry.amount < 0 && t.amount < 0 && isTransfer && 
                          (manualEntry.card === 'amex_ba' || manualEntry.card === 'amex_plat'));
        
        // Debug logging for your specific case
        if (Math.abs(paymentAmount - 1900) < 0.01 && Math.abs(amountInPounds - 1900) < 0.01) {
          console.log('Debug reconciliation for £1900:', {
            manualEntry: { 
              amount: manualEntry.amount, 
              date: manualEntry.date, 
              card: manualEntry.card,
              paymentAmount 
            },
            monzoTx: { 
              amount: t.amount, 
              amountInPounds,
              description: t.description, 
              category: t.category, 
              created: t.created 
            },
            checks: {
              isTransfer,
              amountMatch,
              signMatch,
              daysDifference
            },
            result: isTransfer && amountMatch && signMatch && daysDifference <= 3
          });
        }
        
        // Debug logging for £506.96 case
        if (Math.abs(paymentAmount - 506.96) < 0.01 && Math.abs(amountInPounds - 506.96) < 0.01) {
          console.log('Debug reconciliation for £506.96:', {
            manualEntry: { 
              amount: manualEntry.amount, 
              date: manualEntry.date, 
              card: manualEntry.card,
              paymentAmount 
            },
            monzoTx: { 
              amount: t.amount, 
              amountInPounds,
              description: t.description, 
              category: t.category, 
              created: t.created 
            },
            checks: {
              isTransfer,
              amountMatch,
              signMatch,
              daysDifference
            },
            result: isTransfer && amountMatch && signMatch && daysDifference <= 3
          });
        }
        
        return isTransfer && amountMatch && signMatch && daysDifference <= 3;
      });
      
      if (matchingMonzoTransfer) return matchingMonzoTransfer;
      
      // Then check other manual entries for matching transfers
      const matchingManualEntry = manualEntries.find(entry => {
        if (entry.id === manualEntry.id) return false;
        
        const entryEntryDate = new Date(entry.date);
        const daysDifference = Math.abs((entryEntryDate.getTime() - entryDate.getTime()) / (1000 * 60 * 60 * 24));
        const entryAmount = Math.abs(entry.amount);
        const amountMatch = amountsMatch(entryAmount, paymentAmount, daysDifference);
        
        // For negative manual entries, look for positive manual entries (money coming in)
        // For positive manual entries, look for negative manual entries (money going out)
        const signMatch = (manualEntry.amount < 0 && entry.amount > 0) || (manualEntry.amount > 0 && entry.amount < 0);
        
        return amountMatch && signMatch && daysDifference <= 3;
      });
      
      if (matchingManualEntry) return matchingManualEntry;
      
      return null;
    };
    
    // Add manual entries as transactions
    manualEntries.forEach(entry => {
      const cardLabels: Record<string, string> = {
        'amex_plat': 'Amex Platinum',
        'amex_ba': 'Amex BA',
        'barclays': 'Barclays'
      };
      
      const matchingTransfer = findMatchingTransfer(entry);
      
      // Distinguish between credit card payments and regular transfers
      const isCreditPayment = matchingTransfer !== null && 
        (entry.card === 'amex_plat' || entry.card === 'amex_ba') && 
        entry.amount < 0; // Only negative amounts (payments) from credit cards
      
      const isRegularTransfer = matchingTransfer !== null && !isCreditPayment;
      
      // Determine if this is income
      // Income is: positive Barclays entries (salary, refunds, cashback, etc.)
      // Even if they have matching transfers (you move salary to Monzo), they're still income
      const isIncome = entry.card === 'barclays' && entry.amount > 0;
      
      combinedTransactions.push({
        id: entry.id,
        created: `${entry.date}T12:00:00Z`, // Set to midday
        description: (entry.description ? entry.description.replace(/^\[OCR\]\s*/i, '') : null) || (isCreditPayment 
          ? `Credit Payment - ${cardLabels[entry.card] || entry.card}` 
          : isRegularTransfer
          ? `Transfer - ${cardLabels[entry.card] || entry.card}`
          : `Manual Entry (${cardLabels[entry.card] || entry.card})`),
        // Convert to Monzo convention: negative = spending, positive = income
        // Manual entries are entered as positive for spending, so negate them
        // EXCEPT for income entries which should stay positive
        amount: isIncome ? (entry.amount * 100) : -(entry.amount * 100),
        category: isCreditPayment ? 'credit_payment' : (isIncome ? 'income' : (entry.category || 'manual_entry')),
        isManualEntry: true,
        card: entry.card,
        isCreditPayment: isCreditPayment,
        matchedTransferId: matchingTransfer?.id
      });
    });
    
    // Function to find Monzo-to-Monzo pot transfer matches
    const findMonzoPotMatches = () => {
      const matches: Array<{tx1: CombinedTransaction, tx2: CombinedTransaction}> = [];
      const processedIds = new Set<string>();
      
      for (const tx1 of combinedTransactions) {
        if (processedIds.has(tx1.id)) continue;
        if ('isManualEntry' in tx1 && tx1.isManualEntry) continue; // Skip manual entries
        
        const tx1Amount = Math.abs(tx1.amount) / 100;
        const tx1Date = new Date(tx1.created);
        
        // Look for opposite sign transaction with same amount and similar time
        for (const tx2 of combinedTransactions) {
          if (processedIds.has(tx2.id) || tx1.id === tx2.id) continue;
          if ('isManualEntry' in tx2 && tx2.isManualEntry) continue; // Skip manual entries
          
          const tx2Amount = Math.abs(tx2.amount) / 100;
          const tx2Date = new Date(tx2.created);
          const daysDiff = Math.abs((tx1Date.getTime() - tx2Date.getTime()) / (1000 * 60 * 60 * 24));
          
          // Check for pot transfers (same description/similar time/opposite signs)
          const amountMatch = Math.abs(tx1Amount - tx2Amount) <= 0.01;
          const signMatch = (tx1.amount > 0 && tx2.amount < 0) || (tx1.amount < 0 && tx2.amount > 0);
          const timeMatch = daysDiff <= 0.1; // Within ~2.4 hours
          const isPotTransfer = (tx1 as any).category === 'transfers' && (tx2 as any).category === 'transfers' &&
                               ((tx1 as any).description?.includes('Flex') || (tx2 as any).description?.includes('Flex') ||
                                (tx1 as any).description?.toLowerCase().includes('pot') || (tx2 as any).description?.toLowerCase().includes('pot'));
          
          if (amountMatch && signMatch && timeMatch && isPotTransfer) {
            matches.push({tx1, tx2});
            processedIds.add(tx1.id);
            processedIds.add(tx2.id);
            break;
          }
        }
      }
      
      return matches;
    };
    
    const monzoPotMatches = findMonzoPotMatches();
    
    // Build reconciled net-zero transactions for matched pairs
    const excludeIds = new Set<string>();
    const reconciled: ReconciledTransaction[] = [];
    for (const tx of combinedTransactions) {
      if ('isManualEntry' in tx && tx.isManualEntry && tx.matchedTransferId && !excludeIds.has(tx.id)) {
        // Find the partner (could be a Monzo transaction or another manual entry)
        const partnerMonzo = combinedTransactions.find(t => !('isManualEntry' in t) && t.id === tx.matchedTransferId) as Transaction | undefined;
        const partnerManual = combinedTransactions.find(t => 'isManualEntry' in t && t.id === tx.matchedTransferId);
        
        const partner = partnerMonzo || partnerManual;
        
        if (partner) {
          // Create synthetic reconciled transaction
          reconciled.push({
            id: `reconciled_${tx.id}_${partner.id}`,
            created: tx.created,
            description: 'Reconciled Transfer',
            amount: 0,
            category: 'transfers',
            isReconciled: true,
            reconciledParts: [
              {
                id: tx.id,
                source: 'isManualEntry' in tx ? 'Manual Entry' : 'Monzo',
                amount: tx.amount,
                description: tx.description,
              },
              {
                id: partner.id,
                source: 'isManualEntry' in partner ? 'Manual Entry' : 'Monzo',
                amount: partner.amount,
                description: (partner as any).description || 'Transfer',
              }
            ]
          });
          excludeIds.add(tx.id);
          excludeIds.add(partner.id);
        }
      }
    }

    // Add Monzo pot transfer reconciliations
    const potExcludeIds = new Set<string>();
    for (const match of monzoPotMatches) {
      if (!potExcludeIds.has(match.tx1.id) && !potExcludeIds.has(match.tx2.id)) {
        reconciled.push({
          id: `reconciled_pot_${match.tx1.id}_${match.tx2.id}`,
          created: new Date(Math.max(
            new Date(match.tx1.created).getTime(),
            new Date(match.tx2.created).getTime()
          )).toISOString(),
          description: 'Reconciled Pot Transfer',
          amount: 0,
          category: 'transfers',
          isReconciled: true,
          reconciledParts: [
            {
              id: match.tx1.id,
              source: 'Monzo',
              amount: match.tx1.amount,
              description: match.tx1.description,
            },
            {
              id: match.tx2.id,
              source: 'Monzo',
              amount: match.tx2.amount,
              description: match.tx2.description,
            }
          ]
        });
        potExcludeIds.add(match.tx1.id);
        potExcludeIds.add(match.tx2.id);
      }
    }

    const filtered = combinedTransactions.filter(t => !excludeIds.has(t.id) && !potExcludeIds.has(t.id));
    return [...reconciled, ...filtered];
  };

  const combinedTransactions = createCombinedTransactions();

  const filteredTransactions = combinedTransactions.filter(t => {
    // Category filter
    const categoryMatch = selectedCategory === 'all' || (() => {
      if ('isManualEntry' in t && t.isManualEntry) {
        // Handle manual entries and credit payments
        if (selectedCategory === 'manual_entry') return !t.isCreditPayment;
        if (selectedCategory === 'credit_payment') return t.isCreditPayment;
        return false;
      }
      if ('isReconciled' in (t as any) && (t as any).isReconciled) {
        return selectedCategory === 'transfers';
      }
      return normalizeCategory((t as Transaction).category) === selectedCategory;
    })();
    
    // Period filter
    const periodMatch = selectedPeriod === 'all' || (() => {
      const transactionDate = new Date(t.created);
      
      if (selectedPeriod.includes('month-')) {
        // Format: 'month-2024-7' (year-monthIndex)
        const [, year, month] = selectedPeriod.split('-').map(Number);
        return transactionDate.getFullYear() === year && transactionDate.getMonth() === month;
      }
      
      if (selectedPeriod.includes('day-')) {
        // Format: 'day-2024-7-15' (year-monthIndex-day)
        const [, year, month, day] = selectedPeriod.split('-').map(Number);
        const targetDate = new Date(year, month, day);
        return transactionDate.toDateString() === targetDate.toDateString();
      }
      
      return true;
    })();
    
    return categoryMatch && periodMatch;
  });

  if (isLoading) {
    return (
      <Center style={{ minHeight: '100vh' }}>
        <Paper p="xl" radius="md" shadow="sm">
          <Center>
            <div style={{ textAlign: 'center' }}>
              <Loader color="orange" size="lg" mb="md" />
              <Text>Loading all your transactions...</Text>
            </div>
          </Center>
        </Paper>
      </Center>
    );
  }

  if (error) {
    return (
      <Center style={{ minHeight: '100vh' }} p="md">
        <Paper p="xl" radius="md" shadow="sm" style={{ maxWidth: 400, width: '100%' }}>
          <Alert
            icon={<IconAlertCircle size="1rem" />}
            title="Error"
            color="red"
            mb="md"
          >
            {error}
          </Alert>
          <Button onClick={handleLogout} color="orange" fullWidth>
            Try Again
          </Button>
        </Paper>
      </Center>
    );
  }

  return (
    <AppShell
      header={{ height: 80 }}
      padding="md"
    >
      <AppShell.Header>
        <Container size="xl" h="100%">
          <Group justify="space-between" h="100%">
            <div>
              <Title order={2} c="orange">MoneyMaxxer 5000</Title>
              <Text size="sm" c="dimmed">Monzo Personal Finance Dashboard</Text>
            </div>
            
            <Group>
              {showMigrationAlert && (
                <Button
                  leftSection={<IconDatabase size="1rem" />}
                  variant="light"
                  color="blue"
                  onClick={() => setMigrationModalOpen(true)}
                  size="sm"
                >
                  Migrate Data
                </Button>
              )}
              <Button
                leftSection={<IconLogout size="1rem" />}
                variant="light"
                color="gray"
                onClick={handleLogout}
                size="sm"
              >
                Logout
              </Button>
            </Group>
          </Group>
        </Container>
      </AppShell.Header>

      <AppShell.Main>
        <Container size="xl">
          {isLoading ? (
            <Center py="xl">
              <div style={{ textAlign: 'center' }}>
                <Loader color="orange" size="lg" mb="md" />
                <Text>Loading transactions...</Text>
              </div>
            </Center>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              <SpendingOverview 
                transactions={filteredTransactions} 
                selectedCategory={selectedCategory}
              />
              
              <DailyAverages transactions={combinedTransactions} />
              
              <div style={{ 
                display: 'grid', 
                gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', 
                gap: '2rem',
                alignItems: 'start'
              }}>
                <SpendingChart 
                  transactions={filteredTransactions} 
                  selectedCategory={selectedCategory}
                  selectedPeriod={selectedPeriod}
                  onPeriodSelect={setSelectedPeriod}
                />
                <CategoryBreakdown 
                  transactions={combinedTransactions}
                  onCategorySelect={setSelectedCategory}
                  selectedCategory={selectedCategory}
                />
              </div>

              <PotBreakdown pots={pots} />

              {/* Credit Payment Summary */}
              {combinedTransactions.some(t => 'isCreditPayment' in t && t.isCreditPayment) && (
                <Paper p="md" radius="md" shadow="sm" withBorder mb="lg">
                  <Group justify="space-between" mb="sm">
                    <Group gap="xs">
                      <Text size="lg">💳</Text>
                      <Title order={4}>Credit Payment Detection</Title>
                    </Group>
                    <Badge variant="light" color="green" size="lg">
                      {combinedTransactions.filter(t => 'isCreditPayment' in t && t.isCreditPayment).length} matched
                    </Badge>
                  </Group>
                  <Text size="sm" c="dimmed" mb="sm">
                    Automatically detected credit card payments that match Monzo transfers, excluded from spending calculations.
                  </Text>
                  <Group gap="sm">
                    {combinedTransactions
                      .filter(t => 'isCreditPayment' in t && t.isCreditPayment)
                      .map(payment => (
                        <Badge key={payment.id} variant="light" color="green" size="sm">
                          {payment.description} - {new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Math.abs(payment.amount) / 100)}
                        </Badge>
                      ))
                    }
                  </Group>
                </Paper>
              )}

              <SavingsPlanner transactions={combinedTransactions.filter(t => !('isManualEntry' in t) || !t.isManualEntry) as Transaction[]} />
              
              <SavingsProjector transactions={combinedTransactions} pots={pots} />
              
              <ManualSpendEntry onEntriesChange={setManualEntries} />
              
              <TransactionClassifier onClassificationComplete={() => {
                console.log('🔄 Classification complete, refreshing data...');
                loadManualEntriesFromBackend(false);
                // Force a small delay then refresh again to ensure backend has processed all updates
                setTimeout(() => {
                  console.log('🔄 Secondary refresh after classification...');
                  loadManualEntriesFromBackend(false);
                }, 1000);
              }} />
              
              <QRCodeGenerator />
              
              <TransactionList 
                transactions={filteredTransactions} 
                selectedCategory={selectedCategory}
                onDataChange={() => {
                  console.log('🔄 Transaction data changed, refreshing...');
                  loadManualEntriesFromBackend(false);
                }}
              />
            </div>
          )}
        </Container>
      </AppShell.Main>
      
      <MigrationModal 
        opened={migrationModalOpen} 
        onClose={() => {
          setMigrationModalOpen(false);
          setShowMigrationAlert(false);
        }} 
      />
    </AppShell>
  );
}