import { useMemo, useState } from 'react';
import { Paper, Title, Text, Group, Stack, SegmentedControl } from '@mantine/core';
import { BarChart, LineChart } from '@mantine/charts';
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

interface SpendingChartProps {
  transactions: CombinedTransaction[];
  selectedCategory: string;
}

type ChartMode = 'monthly' | 'daily';

export default function SpendingChart({ transactions, selectedCategory }: SpendingChartProps) {
  const [chartMode, setChartMode] = useState<ChartMode>('monthly');

  const monthlyData = useMemo(() => {
    const now = new Date();
    const monthlyData: Array<{ period: string; spending: number; fullDate: Date; year: number; monthNum: number }> = [];
    
    // Create last 6 months including current month
    for (let i = 5; i >= 0; i--) {
      const targetMonth = now.getMonth() - i;
      const targetYear = now.getFullYear() + Math.floor(targetMonth / 12);
      const normalizedMonth = ((targetMonth % 12) + 12) % 12; // Handle negative months properly
      
      const month = new Date(targetYear, normalizedMonth, 1);
      const monthKey = month.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
      
      monthlyData.push({
        period: monthKey,
        spending: 0,
        fullDate: month,
        year: targetYear,
        monthNum: normalizedMonth
      });
    }
    
    // Group transactions by month/year (excluding credit payments)
    transactions.forEach(transaction => {
      // Exclude credit payments from spending calculations
      const isCreditPayment = 'isCreditPayment' in transaction && transaction.isCreditPayment;
      if (isCreditPayment) return;
      
      const transactionDate = new Date(transaction.created);
      const transactionYear = transactionDate.getFullYear();
      const transactionMonth = transactionDate.getMonth();
      
      // Find matching month in our data
      const monthData = monthlyData.find(m => 
        m.year === transactionYear && m.monthNum === transactionMonth
      );
      
      if (monthData) {
        monthData.spending += Math.abs(transaction.amount) / 100;
      }
    });
    
    return monthlyData;
  }, [transactions]);

  const dailyData = useMemo(() => {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const dailyData: Array<{ period: string; spending: number; fullDate: Date }> = [];
    
    // Create last 30 days
    for (let i = 29; i >= 0; i--) {
      const date = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dateKey = date.toLocaleDateString('en-GB', { 
        day: 'numeric', 
        month: 'short' 
      });
      
      dailyData.push({
        period: dateKey,
        spending: 0,
        fullDate: date
      });
    }
    
    // Group transactions by day (excluding credit payments)
    transactions.forEach(transaction => {
      // Exclude credit payments from spending calculations
      const isCreditPayment = 'isCreditPayment' in transaction && transaction.isCreditPayment;
      if (isCreditPayment) return;
      
      const transactionDate = new Date(transaction.created);
      
      if (transactionDate >= thirtyDaysAgo) {
        const dateKey = transactionDate.toLocaleDateString('en-GB', { 
          day: 'numeric', 
          month: 'short' 
        });
        
        const dayData = dailyData.find(d => d.period === dateKey);
        if (dayData) {
          dayData.spending += Math.abs(transaction.amount) / 100;
        }
      }
    });
    
    return dailyData;
  }, [transactions]);

  const chartData = chartMode === 'monthly' ? monthlyData : dailyData;

  const maxAmount = Math.max(...chartData.map(d => d.spending));
  const avgAmount = chartData.reduce((sum, d) => sum + d.spending, 0) / chartData.length;
  
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const formatCategoryName = (category: string) => {
    return category.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  const categoryText = selectedCategory === 'all' ? '' : ` - ${formatCategoryName(selectedCategory)}`;

  const chartTitle = chartMode === 'monthly' ? 'Monthly Spending Trend' : 'Daily Spending (Last 30 Days)';
  const periodLabel = chartMode === 'monthly' ? 'Monthly' : 'Daily';
  const highestLabel = chartMode === 'monthly' ? 'Highest Month' : 'Highest Day';
  const currentLabel = chartMode === 'monthly' ? 'Current Month' : 'Today';

  if (chartData.length === 0 || maxAmount === 0) {
    return (
      <Paper p="md" radius="md" shadow="sm" withBorder>
        <Group justify="space-between" align="center" mb="md">
          <Title order={4}>{chartTitle}{categoryText}</Title>
          <SegmentedControl
            value={chartMode}
            onChange={(value) => setChartMode(value as ChartMode)}
            data={[
              { label: 'Monthly', value: 'monthly' },
              { label: 'Daily', value: 'daily' },
            ]}
            size="sm"
          />
        </Group>
        <Text c="dimmed">No data available for the chart</Text>
      </Paper>
    );
  }

  const Chart = chartMode === 'monthly' ? BarChart : LineChart;

  return (
    <Paper p="md" radius="md" shadow="sm" withBorder>
      <Group justify="space-between" align="center" mb="md">
        <Title order={4}>{chartTitle}{categoryText}</Title>
        <SegmentedControl
          value={chartMode}
          onChange={(value) => setChartMode(value as ChartMode)}
          data={[
            { label: 'Monthly', value: 'monthly' },
            { label: 'Daily', value: 'daily' },
          ]}
          size="sm"
        />
      </Group>
      
      <Chart
        h={300}
        data={chartData}
        dataKey="period"
        series={[
          { name: 'spending', color: 'orange.6', label: 'Spending' },
        ]}
        tickLine="y"
        gridAxis="y"
        valueFormatter={(value) => formatCurrency(value)}
        tooltipAnimationDuration={200}
        withLegend={false}
      />
      
      <Group justify="space-between" mt="md">
        <Stack gap={4} align="center">
          <Text size="xs" c="dimmed">Average {periodLabel}</Text>
          <Text size="sm" fw={600}>{formatCurrency(avgAmount)}</Text>
        </Stack>
        
        <Stack gap={4} align="center">
          <Text size="xs" c="dimmed">{highestLabel}</Text>
          <Text size="sm" fw={600}>{formatCurrency(maxAmount)}</Text>
        </Stack>
        
        <Stack gap={4} align="center">
          <Text size="xs" c="dimmed">{currentLabel}</Text>
          <Text size="sm" fw={600}>{formatCurrency(chartData[chartData.length - 1]?.spending || 0)}</Text>
        </Stack>
      </Group>
    </Paper>
  );
}