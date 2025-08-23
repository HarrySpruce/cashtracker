import { useState } from 'react';
import { Paper, Text, Group, Grid, ThemeIcon, NumberInput, Button, Stack, Badge, Table, TextInput } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { IconTrendingUp, IconCalendarEvent, IconTarget, IconCalculator } from '@tabler/icons-react';
import type { UnifiedTransaction } from '../types/transactions';
import type { Pot } from '../types/monzo';

interface SavingsProjectorProps {
  transactions: UnifiedTransaction[];
  pots: Pot[];
}

interface SalaryIncrease {
  id: string;
  date: Date;
  newSalary: number;
  description: string;
}

export default function SavingsProjector({ transactions, pots }: SavingsProjectorProps) {
  const [projectionEndDate, setProjectionEndDate] = useState<Date>(new Date(new Date().getFullYear() + 1, new Date().getMonth(), new Date().getDate()));
  const [salaryIncreases, setSalaryIncreases] = useState<SalaryIncrease[]>([]);
  const [newIncreaseDate, setNewIncreaseDate] = useState<Date | null>(null);
  const [newIncreaseSalary, setNewIncreaseSalary] = useState<number>(0);
  const [newIncreaseDescription, setNewIncreaseDescription] = useState<string>('');
  const [mainAccountBalance, setMainAccountBalance] = useState<number>(() => {
    const saved = localStorage.getItem('main_account_balance');
    return saved ? Number(saved) : 65.14; // Default to your current balance
  });

  const handleMainAccountBalanceChange = (value: number | string) => {
    const numValue = Number(value) || 0;
    setMainAccountBalance(numValue);
    localStorage.setItem('main_account_balance', numValue.toString());
  };

  // Credit debt tracking
  const [creditDebt, setCreditDebt] = useState<{
    amex_platinum: number;
    amex_ba: number;
    monzo_flex: number;
  }>(() => {
    const saved = localStorage.getItem('credit_debt');
    return saved ? JSON.parse(saved) : {
      amex_platinum: 0,
      amex_ba: 0,
      monzo_flex: 0
    };
  });

  const handleCreditDebtChange = (account: string, value: number | string) => {
    const numValue = Number(value) || 0;
    const newDebt = { ...creditDebt, [account]: numValue };
    setCreditDebt(newDebt);
    localStorage.setItem('credit_debt', JSON.stringify(newDebt));
  };

  // Calculate total credit debt
  const totalCreditDebt = Object.values(creditDebt).reduce((sum: number, debt: number) => sum + debt, 0);

  // Attempt to detect Monzo Flex debt from transactions
  const detectMonzoFlexDebt = () => {
    // Look for recent Monzo Flex transactions that might indicate current debt
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    
    const flexTransactions = transactions.filter(t => {
      const transactionDate = new Date(t.created);
      return transactionDate >= thirtyDaysAgo && 
             (t.description?.toLowerCase().includes('flex') ||
              t.category?.toLowerCase().includes('flex'));
    });
    
    // Sum up recent Flex spending (positive amounts indicate debt)
    const flexDebt = flexTransactions
      .filter(t => t.amount > 0) // Money borrowed through Flex appears as positive
      .reduce((sum, t) => sum + t.amount / 100, 0);
    
    return flexDebt;
  };

  const detectedMonzoFlexDebt = detectMonzoFlexDebt();

  // Calculate actual current savings from Monzo pots + main account balance
  const calculateCurrentSavingsBalance = () => {
    // Sum all pot balances (these are savings)
    const potTotal = pots.reduce((sum, pot) => sum + (pot.balance || 0), 0) / 100;
    
    // Use the manually entered main account balance
    // Since we don't have direct balance API access
    // Only include positive balance (savings) from main account
    const mainAccountSavings = Math.max(0, mainAccountBalance);
    
    return potTotal + mainAccountSavings;
  };

  const currentSavingsBalance = calculateCurrentSavingsBalance();
  const netSavingsBalance = currentSavingsBalance - totalCreditDebt;
  
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP'
    }).format(amount);
  };

  // Calculate current financial metrics
  const calculateCurrentMetrics = () => {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    
    // Get recent transactions for current spending pattern
    const recentTransactions = transactions.filter(t => {
      const transactionDate = new Date(t.created);
      return transactionDate >= thirtyDaysAgo && transactionDate <= now;
    });

    // Calculate current monthly income
    const currentIncome = recentTransactions
      .filter(t => {
        if ('isReconciled' in t && t.isReconciled) return false;
        if (t.category === 'transfers' || t.category === 'transfer') return false;
        if (t.description?.includes('Transfer')) return false;
        const isCreditPayment = 'isCreditPayment' in t && t.isCreditPayment;
        if (isCreditPayment) return false;
        return t.amount > 0;
      })
      .reduce((sum, t) => sum + t.amount / 100, 0);

    // Calculate current monthly spending
    const currentSpending = recentTransactions
      .filter(t => {
        const isCreditPayment = 'isCreditPayment' in t && t.isCreditPayment;
        return t.amount < 0 && !isCreditPayment;
      })
      .reduce((sum, t) => sum + Math.abs(t.amount) / 100, 0);

    const currentMonthlySavings = currentIncome - currentSpending;

    return {
      currentIncome,
      currentSpending,
      currentMonthlySavings
    };
  };

  const addSalaryIncrease = () => {
    if (!newIncreaseDate || newIncreaseSalary <= 0) return;
    
    const newIncrease: SalaryIncrease = {
      id: Date.now().toString(),
      date: newIncreaseDate,
      newSalary: newIncreaseSalary,
      description: newIncreaseDescription || `Salary increase to ${formatCurrency(newIncreaseSalary)}`
    };
    
    setSalaryIncreases([...salaryIncreases, newIncrease].sort((a, b) => a.date.getTime() - b.date.getTime()));
    setNewIncreaseDate(null);
    setNewIncreaseSalary(0);
    setNewIncreaseDescription('');
  };

  const removeSalaryIncrease = (id: string) => {
    setSalaryIncreases(salaryIncreases.filter(inc => inc.id !== id));
  };

  // Calculate projected savings over time
  const calculateProjection = () => {
    const metrics = calculateCurrentMetrics();
    const now = new Date();
    const projection: Array<{
      date: Date;
      monthlyIncome: number;
      monthlySavings: number;
      cumulativeSavings: number;
      salaryChange?: SalaryIncrease;
    }> = [];

    let currentDate = new Date(now);
    let currentMonthlyIncome = metrics.currentIncome;
    // Start with net savings balance (savings minus debt)
    let cumulativeSavings = netSavingsBalance;
    
    // Sort salary increases by date
    const sortedIncreases = [...salaryIncreases].sort((a, b) => a.date.getTime() - b.date.getTime());
    
    while (currentDate <= projectionEndDate) {
      // Check if there's a salary increase this month
      const salaryChange = sortedIncreases.find(inc => {
        const incDate = new Date(inc.date);
        return incDate.getFullYear() === currentDate.getFullYear() && 
               incDate.getMonth() === currentDate.getMonth();
      });
      
      if (salaryChange) {
        currentMonthlyIncome = salaryChange.newSalary;
      }
      
      const monthlySavings = currentMonthlyIncome - metrics.currentSpending;
      cumulativeSavings += monthlySavings;
      
      projection.push({
        date: new Date(currentDate),
        monthlyIncome: currentMonthlyIncome,
        monthlySavings,
        cumulativeSavings,
        salaryChange
      });
      
      // Move to next month
      currentDate.setMonth(currentDate.getMonth() + 1);
    }
    
    return projection;
  };

  const metrics = calculateCurrentMetrics();
  const projection = calculateProjection();
  const finalProjection = projection[projection.length - 1];

  return (
    <Paper p="lg" radius="md" shadow="sm" withBorder>
      <Group justify="space-between" mb="md">
        <div>
          <Text size="xl" fw={700} mb={4}>Future Savings Projector</Text>
          <Text size="sm" c="dimmed">
            Project your savings growth with planned salary increases
          </Text>
        </div>
        <ThemeIcon size="xl" variant="light" color="blue">
          <IconCalculator size="1.5rem" />
        </ThemeIcon>
      </Group>

      {/* Current metrics */}
      <Grid mb="lg">
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Paper p="md" radius="md" withBorder bg="green.0">
            <Group gap="xs" mb="xs">
              <ThemeIcon size="sm" variant="light" color="green">
                <IconTrendingUp size="1rem" />
              </ThemeIcon>
              <Text size="sm" fw={500}>Current Monthly Income</Text>
            </Group>
            <Text size="lg" fw={700}>{formatCurrency(metrics.currentIncome)}</Text>
          </Paper>
        </Grid.Col>
        
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Paper p="md" radius="md" withBorder bg="red.0">
            <Group gap="xs" mb="xs">
              <ThemeIcon size="sm" variant="light" color="red">
                <IconTrendingUp size="1rem" />
              </ThemeIcon>
              <Text size="sm" fw={500}>Current Monthly Spending</Text>
            </Group>
            <Text size="lg" fw={700}>{formatCurrency(metrics.currentSpending)}</Text>
          </Paper>
        </Grid.Col>
        
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Paper p="md" radius="md" withBorder bg="blue.0">
            <Group gap="xs" mb="xs">
              <ThemeIcon size="sm" variant="light" color="blue">
                <IconTarget size="1rem" />
              </ThemeIcon>
              <Text size="sm" fw={500}>Current Monthly Savings</Text>
            </Group>
            <Text size="lg" fw={700} c={metrics.currentMonthlySavings >= 0 ? 'green' : 'red'}>
              {formatCurrency(metrics.currentMonthlySavings)}
            </Text>
          </Paper>
        </Grid.Col>
      </Grid>

      {/* Current savings balance */}
      <Paper p="md" radius="md" withBorder mb="lg" bg="green.0">
        <Text size="md" fw={600} mb="md">Current Financial Position</Text>
        <Group justify="space-between" mb="md">
          <div>
            <Text size="lg" fw={600} c="green" mb="xs">
              Gross Savings: {formatCurrency(currentSavingsBalance)}
            </Text>
            <Text size="sm" c="dimmed" mb="xs">
              • Monzo Pots: {formatCurrency(pots.reduce((sum, pot) => sum + (pot.balance || 0), 0) / 100)}
            </Text>
            <Text size="sm" c="dimmed" mb="xs">
              • Main Account: {formatCurrency(mainAccountBalance)}
            </Text>
            {totalCreditDebt > 0 && (
              <>
                <Text size="lg" fw={600} c="red" mb="xs" mt="sm">
                  Total Debt: {formatCurrency(totalCreditDebt)}
                </Text>
                <Text size="lg" fw={700} c={netSavingsBalance >= 0 ? 'green' : 'red'} mb="xs">
                  Net Position: {formatCurrency(netSavingsBalance)}
                </Text>
              </>
            )}
            <Text size="xs" c="dimmed" mt="xs">
              {totalCreditDebt > 0 ? 'Net position used' : 'Gross savings used'} as starting point for projection
            </Text>
          </div>
          <ThemeIcon size="xl" variant="light" color={netSavingsBalance >= 0 ? 'green' : 'red'}>
            <IconTarget size="1.5rem" />
          </ThemeIcon>
        </Group>
        
        {/* Main account balance adjustment */}
        <Group>
          <NumberInput
            label="Update Main Account Balance"
            description="Adjust if your current balance is different"
            value={mainAccountBalance}
            onChange={handleMainAccountBalanceChange}
            prefix="£"
            decimalScale={2}
            min={0}
            style={{ width: 200 }}
            size="sm"
          />
          <Text size="xs" c="dimmed" style={{ marginTop: 20 }}>
            Since we can't access live balance API, you can manually update this
          </Text>
        </Group>
      </Paper>

      {/* Credit Debt Tracking */}
      <Paper p="md" radius="md" withBorder mb="lg" bg="red.0">
        <Text size="md" fw={600} mb="md">Credit Debt Tracking</Text>
        <Text size="sm" c="dimmed" mb="md">
          Enter your current credit card and Monzo Flex debt to calculate net savings balance
        </Text>
        
        <Grid mb="md">
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <NumberInput
              label="Amex Platinum Debt"
              description="Current balance owed"
              value={creditDebt.amex_platinum}
              onChange={(value) => handleCreditDebtChange('amex_platinum', value)}
              prefix="£"
              decimalScale={2}
              min={0}
              size="sm"
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <NumberInput
              label="Amex BA Debt"
              description="Current balance owed"
              value={creditDebt.amex_ba}
              onChange={(value) => handleCreditDebtChange('amex_ba', value)}
              prefix="£"
              decimalScale={2}
              min={0}
              size="sm"
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 4 }}>
            <NumberInput
              label="Monzo Flex Debt"
              description={detectedMonzoFlexDebt > 0 ? `Detected: ${formatCurrency(detectedMonzoFlexDebt)}` : "Manual entry"}
              value={creditDebt.monzo_flex}
              onChange={(value) => handleCreditDebtChange('monzo_flex', value)}
              prefix="£"
              decimalScale={2}
              min={0}
              size="sm"
            />
          </Grid.Col>
        </Grid>

        {/* Debt reconciliation display */}
        <Paper p="sm" radius="md" withBorder bg="gray.0" mb="md">
          <Text size="xs" fw={600} mb="xs">Debt Reconciliation</Text>
          <Group>
            <div>
              <Text size="xs" c="dimmed">Total Manual Entry:</Text>
              <Text size="sm" fw={500} c="red">{formatCurrency(totalCreditDebt)}</Text>
            </div>
            {detectedMonzoFlexDebt > 0 && (
              <div>
                <Text size="xs" c="dimmed">Detected Monzo Flex:</Text>
                <Text size="sm" fw={500} c="orange">{formatCurrency(detectedMonzoFlexDebt)}</Text>
              </div>
            )}
            <div>
              <Text size="xs" c="dimmed">Flex Offset:</Text>
              <Text size="sm" fw={500} c={Math.abs(creditDebt.monzo_flex - detectedMonzoFlexDebt) < 0.01 ? 'green' : 'yellow'}>
                {formatCurrency(Math.abs(creditDebt.monzo_flex - detectedMonzoFlexDebt))}
              </Text>
            </div>
          </Group>
        </Paper>

        {/* Net savings balance */}
        <Group justify="space-between">
          <div>
            <Text size="lg" fw={700} c={netSavingsBalance >= 0 ? 'green' : 'red'} mb="xs">
              Net Savings: {formatCurrency(netSavingsBalance)}
            </Text>
            <Text size="xs" c="dimmed">
              Gross savings ({formatCurrency(currentSavingsBalance)}) minus total debt ({formatCurrency(totalCreditDebt)})
            </Text>
          </div>
          <ThemeIcon size="xl" variant="light" color={netSavingsBalance >= 0 ? 'green' : 'red'}>
            <IconTarget size="1.5rem" />
          </ThemeIcon>
        </Group>
      </Paper>

      {/* Add salary increase */}
      <Paper p="md" radius="md" withBorder mb="lg">
        <Text size="md" fw={600} mb="md">Add Salary Increase</Text>
        <Grid>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <DatePickerInput
              label="Effective Date"
              placeholder="Select date"
              value={newIncreaseDate}
              onChange={(value) => setNewIncreaseDate(typeof value === 'string' ? new Date(value) : value)}
              minDate={new Date()}
              styles={{
                calendarHeaderControl: {
                  width: '22px',
                  height: '22px',
                  minWidth: '22px',
                  minHeight: '22px',
                  '& svg': {
                    width: '14px',
                    height: '14px',
                  }
                }
              }}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
            <NumberInput
              label="New Monthly Salary"
              placeholder="Enter new salary"
              value={newIncreaseSalary}
              onChange={(value) => setNewIncreaseSalary(Number(value) || 0)}
              prefix="£"
              thousandSeparator=","
              min={0}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4 }}>
            <TextInput
              label="Description (Optional)"
              placeholder="e.g., Promotion, Annual raise"
              value={newIncreaseDescription}
              onChange={(e) => setNewIncreaseDescription(e.target.value)}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 2 }}>
            <Button
              onClick={addSalaryIncrease}
              disabled={!newIncreaseDate || newIncreaseSalary <= 0}
              fullWidth
              style={{ marginTop: 25 }}
            >
              Add
            </Button>
          </Grid.Col>
        </Grid>
      </Paper>

      {/* Planned salary increases */}
      {salaryIncreases.length > 0 && (
        <Paper p="md" radius="md" withBorder mb="lg">
          <Text size="md" fw={600} mb="md">Planned Salary Increases</Text>
          <Stack gap="xs">
            {salaryIncreases.map(increase => (
              <Group key={increase.id} justify="space-between">
                <Group gap="xs">
                  <ThemeIcon size="sm" variant="light" color="green">
                    <IconCalendarEvent size="0.9rem" />
                  </ThemeIcon>
                  <div>
                    <Text size="sm" fw={500}>{increase.description}</Text>
                    <Text size="xs" c="dimmed">
                      {increase.date.toLocaleDateString('en-GB')} - {formatCurrency(increase.newSalary)}/month
                    </Text>
                  </div>
                </Group>
                <Button
                  size="xs"
                  variant="light"
                  color="red"
                  onClick={() => removeSalaryIncrease(increase.id)}
                >
                  Remove
                </Button>
              </Group>
            ))}
          </Stack>
        </Paper>
      )}

      {/* Projection settings */}
      <Paper p="md" radius="md" withBorder mb="lg">
        <Text size="md" fw={600} mb="md">Projection Settings</Text>
        <Group>
          <DatePickerInput
            label="Project Until"
            value={projectionEndDate}
            onChange={(date) => {
              if (typeof date === 'string') {
                setProjectionEndDate(new Date(date));
              } else if (date) {
                setProjectionEndDate(date);
              }
            }}
            minDate={new Date()}
            styles={{
              calendarHeaderControl: {
                width: '22px',
                height: '22px',
                minWidth: '22px',
                minHeight: '22px',
                '& svg': {
                  width: '14px',
                  height: '14px',
                }
              }
            }}
          />
        </Group>
      </Paper>

      {/* Results */}
      {finalProjection && (
        <Paper p="lg" radius="md" withBorder bg="blue.0" mb="lg">
          <Group justify="space-between" mb="md">
            <Text size="lg" fw={700}>Projection Results</Text>
            <Badge size="lg" variant="filled" color="blue">
              {Math.ceil((projectionEndDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24 * 30.44))} months
            </Badge>
          </Group>
          
          <Grid>
            <Grid.Col span={{ base: 12, md: 6 }}>
              <Text size="sm" c="dimmed">Total Projected Savings</Text>
              <Text size="xl" fw={700} c="green">
                {formatCurrency(finalProjection.cumulativeSavings)}
              </Text>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 6 }}>
              <Text size="sm" c="dimmed">Final Monthly Income</Text>
              <Text size="xl" fw={700}>
                {formatCurrency(finalProjection.monthlyIncome)}
              </Text>
            </Grid.Col>
          </Grid>
        </Paper>
      )}

      {/* Projection timeline */}
      {projection.length > 0 && (
        <Paper p="md" radius="md" withBorder>
          <Text size="md" fw={600} mb="md">Projection Timeline (Next 6 months)</Text>
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Date</Table.Th>
                <Table.Th>Monthly Income</Table.Th>
                <Table.Th>Monthly Savings</Table.Th>
                <Table.Th>Cumulative Savings</Table.Th>
                <Table.Th>Notes</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {projection.slice(0, 6).map((month, index) => (
                <Table.Tr key={index}>
                  <Table.Td>{month.date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</Table.Td>
                  <Table.Td>{formatCurrency(month.monthlyIncome)}</Table.Td>
                  <Table.Td style={{ color: month.monthlySavings >= 0 ? 'green' : 'red' }}>
                    {formatCurrency(month.monthlySavings)}
                  </Table.Td>
                  <Table.Td style={{ color: month.cumulativeSavings >= 0 ? 'green' : 'red' }}>
                    {formatCurrency(month.cumulativeSavings)}
                  </Table.Td>
                  <Table.Td>
                    {month.salaryChange && (
                      <Badge size="sm" color="green" variant="light">
                        Salary increase
                      </Badge>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Paper>
      )}
    </Paper>
  );
}