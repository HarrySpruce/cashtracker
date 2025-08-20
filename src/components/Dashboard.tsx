import { useState, useEffect } from 'react';
import { AppShell, Container, Title, Text, Button, Group, Loader, Center, Paper, Alert, Badge } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconLogout, IconAlertCircle } from '@tabler/icons-react';
import { monzoApi } from '../services/monzoApi';
import type { Transaction, Pot } from '../types/monzo';
import TransactionList from './TransactionList';
import SpendingOverview from './SpendingOverview';
import CategoryBreakdown from './CategoryBreakdown';
import SpendingChart from './SpendingChart';
import PotBreakdown from './PotBreakdown';
import SavingsPlanner from './SavingsPlanner';
import ManualSpendEntry from './ManualSpendEntry';

interface DashboardProps {
  onLogout: () => void;
}

interface ManualEntry {
  date: string; // YYYY-MM-DD format
  amount: number;
  id: string;
  card: string; // Card type
}

// Extend Transaction type to include manual entries
type CombinedTransaction = Transaction | {
  id: string;
  created: string;
  description: string;
  amount: number;
  category: string;
  isManualEntry: true;
  isCreditPayment?: boolean;
  matchedTransferId?: string;
};

export default function Dashboard({ onLogout }: DashboardProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [manualEntries, setManualEntries] = useState<ManualEntry[]>(() => {
    const saved = localStorage.getItem('manual_spend_entries');
    return saved ? JSON.parse(saved) : [];
  });
  const [pots, setPots] = useState<Pot[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadAllTransactions();
  }, []);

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

  const formatCategoryName = (category: string) => {
    const normalized = normalizeCategory(category);
    
    // Handle custom Monzo category IDs by showing them as "Custom Category"
    if (normalized.match(/^[0-9]{4}[a-z0-9]{18}$/)) {
      return 'Custom Category';
    }
    
    // Handle other weird patterns as "Custom Category"
    if (normalized.match(/^[0-9a-z]{18,22}$/) && !normalized.match(/^[a-z_]+$/)) {
      return 'Custom Category';
    }
    
    return normalized
      .replace(/_/g, ' ')
      .replace(/\b\w/g, l => l.toUpperCase());
  };

  // Create combined transactions including manual entries with credit payment matching
  const createCombinedTransactions = (): CombinedTransaction[] => {
    const combinedTransactions: CombinedTransaction[] = [...transactions];
    
    // Function to find matching Monzo transfers for credit card payments
    const findMatchingTransfer = (manualEntry: ManualEntry): Transaction | null => {
      if (manualEntry.amount >= 0) return null; // Only look for matches for negative amounts (payments)
      
      const paymentAmount = Math.abs(manualEntry.amount);
      const entryDate = new Date(manualEntry.date);
      
      // Look for transfers within 3 days of the manual entry date
      const matchingTransfer = transactions.find(t => {
        const transactionDate = new Date(t.created);
        const daysDifference = Math.abs((transactionDate.getTime() - entryDate.getTime()) / (1000 * 60 * 60 * 24));
        
        // Check if it's a transfer category and amounts match (within £0.50)
        const isTransfer = t.category?.toLowerCase().includes('transfer') || 
                          t.description?.toLowerCase().includes('transfer') ||
                          t.description?.toLowerCase().includes('payment') ||
                          t.description?.toLowerCase().includes('amex') ||
                          t.description?.toLowerCase().includes('barclays');
        
        const amountInPounds = Math.abs(t.amount) / 100;
        const amountMatch = Math.abs(amountInPounds - paymentAmount) <= 0.50;
        
        return isTransfer && amountMatch && daysDifference <= 3 && t.amount < 0; // Negative Monzo transaction (outgoing)
      });
      
      return matchingTransfer || null;
    };
    
    // Add manual entries as transactions
    manualEntries.forEach(entry => {
      const cardLabels: Record<string, string> = {
        'amex_plat': 'Amex Platinum',
        'amex_ba': 'Amex BA',
        'barclays': 'Barclays'
      };
      
      const matchingTransfer = findMatchingTransfer(entry);
      const isCreditPayment = matchingTransfer !== null;
      
      combinedTransactions.push({
        id: entry.id,
        created: `${entry.date}T12:00:00Z`, // Set to midday
        description: isCreditPayment 
          ? `Credit Payment - ${cardLabels[entry.card] || entry.card}` 
          : `Manual Entry (${cardLabels[entry.card] || entry.card})`,
        amount: -(entry.amount * 100), // Convert to negative pence for spending
        category: isCreditPayment ? 'credit_payment' : 'manual_entry',
        isManualEntry: true,
        isCreditPayment: isCreditPayment,
        matchedTransferId: matchingTransfer?.id
      });
    });
    
    return combinedTransactions;
  };

  const combinedTransactions = createCombinedTransactions();

  const filteredTransactions = selectedCategory === 'all' 
    ? combinedTransactions 
    : combinedTransactions.filter(t => {
        if ('isManualEntry' in t && t.isManualEntry) {
          // Handle manual entries and credit payments
          if (selectedCategory === 'manual_entry') return !t.isCreditPayment;
          if (selectedCategory === 'credit_payment') return t.isCreditPayment;
          return false;
        }
        return normalizeCategory((t as Transaction).category) === selectedCategory;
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
              
              <div style={{ 
                display: 'grid', 
                gridTemplateColumns: 'repeat(auto-fit, minmax(500px, 1fr))', 
                gap: '2rem' 
              }}>
                <SpendingChart 
                  transactions={filteredTransactions} 
                  selectedCategory={selectedCategory}
                />
                <CategoryBreakdown 
                  transactions={transactions}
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
              
              <ManualSpendEntry onEntriesChange={setManualEntries} />
              
              <TransactionList 
                transactions={filteredTransactions} 
                selectedCategory={selectedCategory}
              />
            </div>
          )}
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}