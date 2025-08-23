import { useMemo, useState } from 'react';
import { Paper, Title, Text, Group, Stack, SegmentedControl } from '@mantine/core';
import { BarChart, LineChart } from '@mantine/charts';
import type { UnifiedTransaction } from '../types/transactions';

interface SpendingChartProps {
  transactions: UnifiedTransaction[];
  selectedCategory: string;
  selectedPeriod: string;
  onPeriodSelect: (period: string) => void;
}

type ChartMode = 'monthly' | 'daily';

export default function SpendingChart({ transactions, selectedCategory, selectedPeriod, onPeriodSelect }: SpendingChartProps) {
  const [chartMode, setChartMode] = useState<ChartMode>('monthly');

  const handleChartClick = (_period: string, year: number, monthNum?: number, day?: number) => {
    if (chartMode === 'monthly') {
      const periodKey = `month-${year}-${monthNum}`;
      onPeriodSelect(selectedPeriod === periodKey ? 'all' : periodKey);
    } else {
      const periodKey = `day-${year}-${monthNum}-${day}`;
      onPeriodSelect(selectedPeriod === periodKey ? 'all' : periodKey);
    }
  };

  const monthlyData = useMemo(() => {
    const now = new Date();
    const monthlyData: Array<{ 
      period: string; 
      spending: number; 
      fullDate: Date; 
      year: number; 
      monthNum: number;
      periodKey: string;
      isSelected: boolean;
    }> = [];
    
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
        monthNum: normalizedMonth,
        periodKey: `month-${targetYear}-${normalizedMonth}`,
        isSelected: selectedPeriod === `month-${targetYear}-${normalizedMonth}`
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
        // Standard convention: negative amounts are spending
        if (transaction.amount < 0) {
          monthData.spending += -transaction.amount / 100;
        }
      }
    });
    
    return monthlyData;
  }, [transactions]);

  const dailyData = useMemo(() => {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const dailyData: Array<{ 
      period: string; 
      spending: number; 
      fullDate: Date;
      periodKey: string;
      isSelected: boolean;
    }> = [];
    
    // Create last 30 days
    for (let i = 29; i >= 0; i--) {
      const date = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dateKey = date.toLocaleDateString('en-GB', { 
        day: 'numeric', 
        month: 'short' 
      });
      
      const periodKey = `day-${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      
      dailyData.push({
        period: dateKey,
        spending: 0,
        fullDate: date,
        periodKey,
        isSelected: selectedPeriod === periodKey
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
          // Standard convention: negative amounts are spending
          if (transaction.amount < 0) {
            dayData.spending += -transaction.amount / 100;
          }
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
  const periodText = selectedPeriod === 'all' ? '' : (() => {
    if (selectedPeriod.includes('month-')) {
      const [, year, month] = selectedPeriod.split('-');
      const date = new Date(parseInt(year), parseInt(month), 1);
      return ` - ${date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`;
    }
    if (selectedPeriod.includes('day-')) {
      const [, year, month, day] = selectedPeriod.split('-');
      const date = new Date(parseInt(year), parseInt(month), parseInt(day));
      return ` - ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
    }
    return '';
  })();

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
        <Title order={4}>{chartTitle}{categoryText}{periodText}</Title>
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

      {/* Period filter buttons */}
      {chartMode === 'monthly' && (
        <Group gap="xs" mt="md" justify="center">
          <Text size="xs" c="dimmed">Filter by month:</Text>
          {chartData.map((month) => (
            <button
              key={(month as any).periodKey}
              onClick={() => handleChartClick(month.period, (month as any).year, (month as any).monthNum)}
              style={{
                padding: '4px 8px',
                borderRadius: '4px',
                border: (month as any).isSelected ? '2px solid var(--mantine-color-orange-6)' : '1px solid var(--mantine-color-gray-4)',
                backgroundColor: (month as any).isSelected ? 'var(--mantine-color-orange-0)' : 'transparent',
                cursor: 'pointer',
                fontSize: '12px',
                color: (month as any).isSelected ? 'var(--mantine-color-orange-7)' : 'var(--mantine-color-gray-7)'
              }}
            >
              {month.period}
            </button>
          ))}
          {selectedPeriod !== 'all' && (
            <button
              onClick={() => onPeriodSelect('all')}
              style={{
                padding: '4px 8px',
                borderRadius: '4px',
                border: '1px solid var(--mantine-color-gray-4)',
                backgroundColor: 'var(--mantine-color-gray-1)',
                cursor: 'pointer',
                fontSize: '12px',
                color: 'var(--mantine-color-gray-7)'
              }}
            >
              Show All
            </button>
          )}
        </Group>
      )}
    </Paper>
  );
}