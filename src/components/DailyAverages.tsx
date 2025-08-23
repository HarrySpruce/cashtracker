import { Paper, Text, Group, Grid, ThemeIcon, Progress, Badge } from '@mantine/core';
import { IconTrendingUp, IconTrendingDown, IconCalendarStats, IconCoins, IconWallet } from '@tabler/icons-react';
import type { UnifiedTransaction } from '../types/transactions';

interface DailyAveragesProps {
  transactions: UnifiedTransaction[];
}

export default function DailyAverages({ transactions }: DailyAveragesProps) {
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP'
    }).format(amount);
  };

  // Calculate daily averages for the current month
  const calculateDailyAverages = () => {
    const now = new Date();
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const daysInMonth = (nextMonth.getTime() - thisMonth.getTime()) / (1000 * 60 * 60 * 24);
    const daysSoFar = Math.ceil((now.getTime() - thisMonth.getTime()) / (1000 * 60 * 60 * 24));
    
    // Include last 3 days of previous month to catch end-of-month salary payments
    const startOfPeriod = new Date(thisMonth);
    startOfPeriod.setDate(startOfPeriod.getDate() - 3);

    // Filter transactions to only up to today (not future days) + last 3 days of previous month
    const monthTransactions = transactions.filter(t => {
      const transactionDate = new Date(t.created);
      return transactionDate >= startOfPeriod && transactionDate <= now;
    });

    // Calculate spending (negative amounts, excluding credit payments)
    const spending = monthTransactions
      .filter(t => {
        const isCreditPayment = 'isCreditPayment' in t && t.isCreditPayment;
        return t.amount < 0 && !isCreditPayment;
      })
      .reduce((sum, t) => sum + Math.abs(t.amount), 0) / 100;

    // Calculate actual income - but avoid double-counting salary payments
    const incomeTransactions = monthTransactions
      .filter(t => {
        // Exclude reconciled transfers (these are net-zero between accounts)
        if ('isReconciled' in t && t.isReconciled) return false;
        
        // Exclude transfers between accounts (not real income)
        if (t.category === 'transfers' || t.category === 'transfer') return false;
        if (t.description?.includes('Transfer')) return false;
        
        // Exclude credit payments (these are transfers to pay off credit cards)
        const isCreditPayment = 'isCreditPayment' in t && t.isCreditPayment;
        if (isCreditPayment) return false;
        
        // Include all positive amounts (money coming in)
        return t.amount > 0;
      })
      .sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime()); // Sort by date, newest first

    // Group transactions by similar amounts to detect salary payments
    const salaryThreshold = 1000; // Minimum amount to be considered salary (in pounds)
    const largeIncomes = incomeTransactions.filter(t => (t.amount / 100) >= salaryThreshold);
    
    // If we have multiple large income transactions, assume the most recent is the current salary
    // and exclude older similar amounts to avoid double-counting
    let filteredIncomes = incomeTransactions;
    if (largeIncomes.length > 1) {
      const mostRecentSalary = largeIncomes[0];
      const salaryAmount = mostRecentSalary.amount;
      
      // Remove older transactions that are similar in amount (likely previous month's salary)
      filteredIncomes = incomeTransactions.filter(t => {
        // Keep the most recent large transaction
        if (t.id === mostRecentSalary.id) return true;
        
        // Keep small transactions (not salary)
        if ((t.amount / 100) < salaryThreshold) return true;
        
        // For other large transactions, check if they're similar to the most recent salary
        const amountDiff = Math.abs(t.amount - salaryAmount) / salaryAmount;
        
        // If amount is within 10% of the most recent salary, likely duplicate - exclude it
        if (amountDiff < 0.1) return false;
        
        // Otherwise keep it (different income source)
        return true;
      });
    }

    const actualIncome = filteredIncomes.reduce((sum, t) => sum + t.amount / 100, 0);

    // Use actual income averaged over full month for planning purposes
    const dailyIncomeAverage = actualIncome / daysInMonth;
    const projectedMonthlyIncome = actualIncome;

    const dailySpendingAverage = spending / daysSoFar;
    const projectedMonthlySpending = dailySpendingAverage * daysInMonth;

    const netDaily = dailyIncomeAverage - dailySpendingAverage;
    const projectedMonthlyNet = projectedMonthlyIncome - projectedMonthlySpending;

    return {
      dailySpendingAverage,
      dailyIncomeAverage,
      netDaily,
      projectedMonthlySpending,
      projectedMonthlyIncome,
      projectedMonthlyNet,
      daysSoFar,
      daysInMonth,
      spending,
      actualIncome
    };
  };

  const stats = calculateDailyAverages();
  const spendingRatio = stats.dailyIncomeAverage > 0 ? (stats.dailySpendingAverage / stats.dailyIncomeAverage) * 100 : 0;

  const StatCard = ({ 
    title, 
    amount, 
    subtitle,
    icon: Icon, 
    color,
    badge
  }: {
    title: string;
    amount: number;
    subtitle: string;
    icon: typeof IconCalendarStats;
    color: string;
    badge?: string;
  }) => (
    <Paper p="md" radius="md" shadow="sm" withBorder>
      <Group justify="space-between" mb="xs">
        <ThemeIcon color={color} variant="light" size="lg">
          <Icon size="1.2rem" />
        </ThemeIcon>
        {badge && (
          <Badge variant="light" color={color} size="sm">
            {badge}
          </Badge>
        )}
      </Group>
      
      <Text size="lg" fw={700} mb={4}>
        {formatCurrency(amount)}
      </Text>
      
      <Text size="sm" fw={500} mb={2}>
        {title}
      </Text>
      
      <Text size="xs" c="dimmed">
        {subtitle}
      </Text>
    </Paper>
  );

  return (
    <Paper p="lg" radius="md" shadow="sm" withBorder>
      <Group justify="space-between" mb="md">
        <div>
          <Text size="xl" fw={700} mb={4}>Daily Averages</Text>
          <Text size="sm" c="dimmed">
            Based on {stats.daysSoFar} days this month • Includes end-of-month salary
          </Text>
        </div>
        <Group>
          <Badge variant="light" color={stats.netDaily >= 0 ? 'green' : 'red'} size="lg">
            {stats.netDaily >= 0 ? 'Surplus' : 'Deficit'}: {formatCurrency(Math.abs(stats.netDaily))}/day
          </Badge>
        </Group>
      </Group>

      {/* Income info */}
      <Paper p="sm" radius="md" withBorder bg="gray.0" mb="md">
        <Group>
          <Text size="sm" fw={500}>Detected Income:</Text>
          <Badge variant="light" color="green" size="lg">
            {formatCurrency(stats.actualIncome)}
          </Badge>
          <Text size="xs" c="dimmed">
            Includes end-of-month salary from previous month
          </Text>
        </Group>
      </Paper>

      <Grid mb="lg">
        <Grid.Col span={{ base: 12, sm: 6, lg: 4 }}>
          <StatCard
            title="Daily Income Average"
            amount={stats.dailyIncomeAverage}
            subtitle={`Projected monthly: ${formatCurrency(stats.projectedMonthlyIncome)}`}
            icon={IconTrendingUp}
            color="green"
            badge="Income"
          />
        </Grid.Col>
        
        <Grid.Col span={{ base: 12, sm: 6, lg: 4 }}>
          <StatCard
            title="Daily Spending Average"
            amount={stats.dailySpendingAverage}
            subtitle={`Projected monthly: ${formatCurrency(stats.projectedMonthlySpending)}`}
            icon={IconTrendingDown}
            color="red"
            badge="Spending"
          />
        </Grid.Col>
        
        <Grid.Col span={{ base: 12, sm: 6, lg: 4 }}>
          <StatCard
            title="Daily Net Average"
            amount={stats.netDaily}
            subtitle={`Projected monthly: ${formatCurrency(stats.projectedMonthlyNet)}`}
            icon={stats.netDaily >= 0 ? IconWallet : IconCoins}
            color={stats.netDaily >= 0 ? 'green' : 'red'}
            badge={stats.netDaily >= 0 ? 'Saving' : 'Overspending'}
          />
        </Grid.Col>
      </Grid>

      {/* Spending ratio visualization */}
      <Paper p="md" radius="md" withBorder bg="gray.0">
        <Group justify="space-between" mb="sm">
          <Text size="sm" fw={600}>Spending vs Income Ratio</Text>
          <Text size="sm" c={spendingRatio > 100 ? 'red' : spendingRatio > 80 ? 'yellow' : 'green'}>
            {spendingRatio.toFixed(1)}%
          </Text>
        </Group>
        <Progress 
          value={Math.min(spendingRatio, 100)} 
          color={spendingRatio > 100 ? 'red' : spendingRatio > 80 ? 'yellow' : 'green'}
          size="md"
          mb="xs"
        />
        <Text size="xs" c="dimmed">
          {spendingRatio > 100 
            ? '⚠️ Spending exceeds income - consider reducing expenses'
            : spendingRatio > 80 
            ? '⚡ High spending ratio - monitor closely'
            : '✅ Healthy spending ratio'
          }
        </Text>
      </Paper>
    </Paper>
  );
}