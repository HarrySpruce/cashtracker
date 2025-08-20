import { useState } from 'react';
import { Paper, Title, Text, NumberInput, Group, Stack, Progress, ThemeIcon, Grid, Alert, Badge } from '@mantine/core';
import { IconPigMoney, IconTrendingUp, IconTrendingDown, IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import type { Transaction } from '../types/monzo';

interface SavingsPlannerProps {
  transactions: Transaction[];
}

export default function SavingsPlanner({ transactions }: SavingsPlannerProps) {
  const [monthlySavingsGoal, setMonthlySavingsGoal] = useState<number>(500);
  const [monthlyIncomeTarget, setMonthlyIncomeTarget] = useState<number>(2000);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP'
    }).format(amount);
  };

  // Calculate average monthly spending from transactions (including transfers but excluding savings)
  const calculateMonthlySpending = () => {
    if (transactions.length === 0) return 0;

    const now = new Date();
    // Properly handle 3 months ago calculation
    const threeMonthsAgoDate = new Date(now);
    threeMonthsAgoDate.setMonth(threeMonthsAgoDate.getMonth() - 3);
    const threeMonthsAgo = new Date(threeMonthsAgoDate.getFullYear(), threeMonthsAgoDate.getMonth(), 1);
    
    // Filter to include spending transactions + transfers BUT exclude savings
    const actualSpendingTransactions = transactions.filter(t => {
      const transactionDate = new Date(t.created);
      if (transactionDate < threeMonthsAgo) return false;
      
      const category = t.category?.toLowerCase().trim() || '';
      const description = t.description?.toLowerCase() || '';
      
      // Exclude savings transfers - these are just moving money to your own savings
      if (category.includes('saving') || category === 'savings' || 
          description.includes('saving') ||
          description.includes('pot deposit')) {
        return false;
      }
      
      // Include transfers and regular spending (matches Dashboard logic)
      return (
        t.include_in_spending || // Use Monzo's include_in_spending field
        t.amount < 0 || // Also include negative amounts (for backwards compatibility)
        (category && ['transfers', 'transfer'].includes(category)) // Explicitly include transfers
      );
    });

    if (actualSpendingTransactions.length === 0) return 0;

    const totalSpending = actualSpendingTransactions.reduce((sum, t) => sum + Math.abs(t.amount), 0) / 100;
    
    // Calculate number of months covered
    const earliestTransaction = new Date(Math.min(...actualSpendingTransactions.map(t => new Date(t.created).getTime())));
    const monthsCovered = Math.max(1, Math.ceil((now.getTime() - earliestTransaction.getTime()) / (1000 * 60 * 60 * 24 * 30)));
    
    return totalSpending / monthsCovered;
  };

  const monthlySpending = calculateMonthlySpending();
  const budgetAfterSavings = monthlyIncomeTarget - monthlySavingsGoal;
  const remainingForSpending = budgetAfterSavings;
  const budgetSurplus = remainingForSpending - monthlySpending;
  const savingsRate = monthlyIncomeTarget > 0 ? (monthlySavingsGoal / monthlyIncomeTarget) * 100 : 0;

  const getBudgetStatus = () => {
    if (budgetSurplus >= 200) return { color: 'green', status: 'Excellent', icon: IconCheck };
    if (budgetSurplus >= 0) return { color: 'yellow', status: 'Tight but manageable', icon: IconAlertTriangle };
    return { color: 'red', status: 'Over budget', icon: IconTrendingDown };
  };

  const budgetStatus = getBudgetStatus();

  const getSavingsRateStatus = () => {
    if (savingsRate >= 20) return { color: 'green', text: 'Excellent savings rate' };
    if (savingsRate >= 10) return { color: 'yellow', text: 'Good savings rate' };
    if (savingsRate >= 5) return { color: 'orange', text: 'Moderate savings rate' };
    return { color: 'red', text: 'Low savings rate' };
  };

  const savingsRateStatus = getSavingsRateStatus();

  return (
    <Paper p="md" radius="md" shadow="sm" withBorder>
      <Group justify="space-between" mb="md">
        <Title order={4}>Savings & Budget Planner</Title>
        <ThemeIcon color="blue" variant="light" size="sm">
          <IconPigMoney size="1rem" />
        </ThemeIcon>
      </Group>

      <Grid>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Stack gap="md">
            <div>
              <Text size="sm" fw={500} mb="xs">Monthly Savings Goal</Text>
              <NumberInput
                value={monthlySavingsGoal}
                onChange={(value) => setMonthlySavingsGoal(Number(value) || 0)}
                prefix="£"
                min={0}
                step={50}
                size="md"
              />
            </div>

            <div>
              <Text size="sm" fw={500} mb="xs">Target Monthly Income</Text>
              <NumberInput
                value={monthlyIncomeTarget}
                onChange={(value) => setMonthlyIncomeTarget(Number(value) || 0)}
                prefix="£"
                min={0}
                step={100}
                size="md"
              />
            </div>

            <Paper p="sm" bg="gray.0" radius="md">
              <Text size="xs" c="dimmed" mb="xs">Current Spending Pattern (Last 3 Months)</Text>
              <Group justify="space-between" mb="xs">
                <Text size="sm">Avg. Monthly Spending:</Text>
                <Text size="sm" fw={600}>{formatCurrency(monthlySpending)}</Text>
              </Group>
              <Text size="xs" c="dimmed">
                Includes transfers but excludes savings and pot deposits
              </Text>
            </Paper>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 7 }}>
          <Stack gap="sm">
            <Paper p="md" radius="md" withBorder bg={`${budgetStatus.color}.0`}>
              <Group justify="space-between" mb="sm">
                <Group gap="xs">
                  <ThemeIcon color={budgetStatus.color} variant="light" size="sm">
                    <budgetStatus.icon size="0.9rem" />
                  </ThemeIcon>
                  <Text size="sm" fw={600}>Budget Impact</Text>
                </Group>
                <Badge color={budgetStatus.color} variant="light" size="sm">
                  {budgetStatus.status}
                </Badge>
              </Group>
              
              <Group justify="space-between" mb="xs">
                <Text size="sm">After savings:</Text>
                <Text size="sm" fw={600}>{formatCurrency(remainingForSpending)}</Text>
              </Group>
              
              <Group justify="space-between" mb="sm">
                <Text size="sm">Monthly surplus/deficit:</Text>
                <Text 
                  size="sm" 
                  fw={700} 
                  c={budgetSurplus >= 0 ? 'green' : 'red'}
                >
                  {budgetSurplus >= 0 ? '+' : ''}{formatCurrency(budgetSurplus)}
                </Text>
              </Group>

              <Progress
                value={Math.min(100, (monthlySpending / remainingForSpending) * 100)}
                color={budgetSurplus >= 0 ? 'green' : 'red'}
                size="md"
                radius="xl"
                mb="xs"
              />
              
              <Text size="xs" c="dimmed" ta="center">
                {remainingForSpending > 0 ? `${((monthlySpending / remainingForSpending) * 100).toFixed(1)}% of post-savings budget used` : 'Budget exceeded'}
              </Text>
            </Paper>

            <Paper p="md" radius="md" withBorder>
              <Group justify="space-between" mb="sm">
                <Text size="sm" fw={600}>Savings Rate Analysis</Text>
                <Badge color={savingsRateStatus.color} variant="light" size="sm">
                  {savingsRate.toFixed(1)}%
                </Badge>
              </Group>
              
              <Progress
                value={Math.min(100, savingsRate)}
                color={savingsRateStatus.color}
                size="lg"
                radius="xl"
                mb="xs"
              />
              
              <Text size="xs" c="dimmed" ta="center">
                {savingsRateStatus.text} • Target: 10-20%
              </Text>
              
              <Group justify="space-between" mt="sm" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}>
                <div>
                  <Text size="xs" c="dimmed">Annual Savings</Text>
                  <Text size="sm" fw={600}>{formatCurrency(monthlySavingsGoal * 12)}</Text>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <Text size="xs" c="dimmed">Monthly After Tax</Text>
                  <Text size="sm" fw={600}>{formatCurrency(monthlyIncomeTarget - monthlySavingsGoal)}</Text>
                </div>
              </Group>
            </Paper>

            {budgetSurplus < 0 && (
              <Alert
                icon={<IconAlertTriangle size="1rem" />}
                title="Budget Warning"
                color="red"
                variant="light"
              >
                Your current spending pattern exceeds your budget after savings by {formatCurrency(Math.abs(budgetSurplus))}. 
                Consider reducing your savings goal or increasing income.
              </Alert>
            )}
          </Stack>
        </Grid.Col>
      </Grid>
    </Paper>
  );
}