import { Paper, Text, Group, Grid, ThemeIcon } from '@mantine/core';
import { IconTrendingUp, IconTrendingDown, IconMinus, IconCalendarWeek, IconCalendarMonth, IconHistory, IconCoins } from '@tabler/icons-react';
import type { Transaction } from '../types/monzo';

// Support both regular transactions and manual entries
type CombinedTransaction = Transaction | {
  id: string;
  created: string;
  description: string;
  amount: number;
  category: string;
  isManualEntry: true;
};

interface SpendingOverviewProps {
  transactions: CombinedTransaction[];
  selectedCategory: string;
}

export default function SpendingOverview({ transactions, selectedCategory }: SpendingOverviewProps) {
  const now = new Date();
  const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  
  // Properly handle last month calculation (including year rollover)
  const lastMonthDate = new Date(now);
  lastMonthDate.setMonth(lastMonthDate.getMonth() - 1);
  const lastMonth = new Date(lastMonthDate.getFullYear(), lastMonthDate.getMonth(), 1);
  
  const thisWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const getSpendingForPeriod = (startDate: Date, endDate?: Date) => {
    return transactions
      .filter(t => {
        const transactionDate = new Date(t.created);
        const isInPeriod = transactionDate >= startDate && (!endDate || transactionDate < endDate);
        
        // Exclude credit payments from spending calculations
        const isCreditPayment = 'isCreditPayment' in t && t.isCreditPayment;
        
        return isInPeriod && !isCreditPayment;
      })
      .reduce((sum, t) => sum + Math.abs(t.amount), 0) / 100;
  };

  const thisMonthSpending = getSpendingForPeriod(thisMonth);
  const lastMonthSpending = getSpendingForPeriod(lastMonth, thisMonth);
  const thisWeekSpending = getSpendingForPeriod(thisWeek);
  const totalSpending = transactions
    .filter(t => {
      // Exclude credit payments from total spending
      const isCreditPayment = 'isCreditPayment' in t && t.isCreditPayment;
      return !isCreditPayment;
    })
    .reduce((sum, t) => sum + Math.abs(t.amount), 0) / 100;

  const monthlyChange = lastMonthSpending > 0 
    ? ((thisMonthSpending - lastMonthSpending) / lastMonthSpending) * 100 
    : 0;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP'
    }).format(amount);
  };

  const getTrendIcon = (change?: number) => {
    if (change === undefined) return IconMinus;
    if (change > 0) return IconTrendingUp;
    if (change < 0) return IconTrendingDown;
    return IconMinus;
  };

  const getTrendColor = (change?: number) => {
    if (change === undefined) return 'gray';
    if (change > 0) return 'red';
    if (change < 0) return 'green';
    return 'gray';
  };

  const StatCard = ({ 
    title, 
    amount, 
    change, 
    period, 
    icon: Icon, 
    color 
  }: {
    title: string;
    amount: number;
    change?: number;
    period: string;
    icon: typeof IconCalendarWeek;
    color: string;
  }) => {
    const TrendIcon = getTrendIcon(change);
    const trendColor = getTrendColor(change);

    return (
      <Paper p="md" radius="md" shadow="sm" withBorder>
        <Group justify="space-between" mb="xs">
          <ThemeIcon color={color} variant="light" size="lg">
            <Icon size="1.2rem" />
          </ThemeIcon>
          {change !== undefined && (
            <Group gap={4}>
              <ThemeIcon color={trendColor} variant="light" size="sm">
                <TrendIcon size="0.8rem" />
              </ThemeIcon>
              <Text size="sm" c={trendColor} fw={500}>
                {change > 0 ? '+' : ''}{change.toFixed(1)}%
              </Text>
            </Group>
          )}
        </Group>
        
        <Text size="lg" fw={700} mb={4}>
          {formatCurrency(amount)}
        </Text>
        
        <Text size="sm" fw={500} mb={2}>
          {title}
        </Text>
        
        <Text size="xs" c="dimmed">
          {period}
        </Text>
      </Paper>
    );
  };

  const formatCategoryName = (category: string) => {
    return category.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  const categoryText = selectedCategory === 'all' ? '' : ` in ${formatCategoryName(selectedCategory)}`;

  return (
    <Grid>
      <Grid.Col span={{ base: 12, sm: 6, lg: 3 }}>
        <StatCard
          title="This Week"
          amount={thisWeekSpending}
          period={`Last 7 days (All Accounts)${categoryText}`}
          icon={IconCalendarWeek}
          color="blue"
        />
      </Grid.Col>
      
      <Grid.Col span={{ base: 12, sm: 6, lg: 3 }}>
        <StatCard
          title="This Month"
          amount={thisMonthSpending}
          change={monthlyChange}
          period={`${thisMonth.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} (All Accounts)${categoryText}`}
          icon={IconCalendarMonth}
          color="orange"
        />
      </Grid.Col>
      
      <Grid.Col span={{ base: 12, sm: 6, lg: 3 }}>
        <StatCard
          title="Last Month"
          amount={lastMonthSpending}
          period={`${lastMonth.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} (All Accounts)${categoryText}`}
          icon={IconHistory}
          color="green"
        />
      </Grid.Col>
      
      <Grid.Col span={{ base: 12, sm: 6, lg: 3 }}>
        <StatCard
          title="Total Spending"
          amount={totalSpending}
          period={`All time (All Accounts)${categoryText}`}
          icon={IconCoins}
          color="violet"
        />
      </Grid.Col>
    </Grid>
  );
}