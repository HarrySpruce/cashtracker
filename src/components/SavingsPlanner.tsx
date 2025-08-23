import { useState } from 'react';
import { Paper, Title, Text, NumberInput, Group, Stack, Progress, ThemeIcon, Grid, Alert, Badge } from '@mantine/core';
import { IconPigMoney, IconTrendingDown, IconAlertTriangle, IconCheck } from '@tabler/icons-react';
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

  // Calculate average monthly spending using the same logic as SpendingChart
  const calculateMonthlySpending = () => {
    if (transactions.length === 0) return 0;

    const now = new Date();
    const monthlyData: Array<{ month: Date; spending: number }> = [];
    
    // Try to get last 3 months of data, fall back to 2 months if needed
    const monthsToTry = [3, 2];
    let validMonths = 0;
    
    for (const monthCount of monthsToTry) {
      monthlyData.length = 0; // Clear previous attempts
      validMonths = 0;
      
      // Create months array
      for (let i = monthCount - 1; i >= 0; i--) {
        const targetMonth = now.getMonth() - i;
        const targetYear = now.getFullYear() + Math.floor(targetMonth / 12);
        const normalizedMonth = ((targetMonth % 12) + 12) % 12;
        
        const monthStart = new Date(targetYear, normalizedMonth, 1);
        
        monthlyData.push({
          month: monthStart,
          spending: 0
        });
      }
      
      // Calculate spending for each month using SpendingChart logic
      transactions.forEach(transaction => {
        // Exclude credit payments (same as SpendingChart)
        const isCreditPayment = 'isCreditPayment' in transaction && transaction.isCreditPayment;
        if (isCreditPayment) return;
        
        const transactionDate = new Date(transaction.created);
        const transactionYear = transactionDate.getFullYear();
        const transactionMonth = transactionDate.getMonth();
        
        // Find matching month in our data
        const monthData = monthlyData.find(m => 
          m.month.getFullYear() === transactionYear && m.month.getMonth() === transactionMonth
        );
        
        if (monthData && transaction.amount < 0) {
          monthData.spending += -transaction.amount / 100;
        }
      });
      
      // Count months with actual spending data
      validMonths = monthlyData.filter(m => m.spending > 0).length;
      
      // If we have enough data, use this
      if (validMonths >= Math.min(2, monthCount)) {
        break;
      }
    }
    
    if (validMonths === 0) return 0;
    
    // Calculate average from months with data
    const totalSpending = monthlyData.reduce((sum, m) => sum + m.spending, 0);
    return totalSpending / validMonths;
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