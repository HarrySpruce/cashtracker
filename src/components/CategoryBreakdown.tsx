import { Paper, Title, Text, Progress, Group, Stack, UnstyledButton, Box } from '@mantine/core';
import { PieChart } from '@mantine/charts';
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

interface CategoryBreakdownProps {
  transactions: CombinedTransaction[];
  onCategorySelect: (category: string) => void;
  selectedCategory: string;
}

export default function CategoryBreakdown({ transactions, onCategorySelect, selectedCategory }: CategoryBreakdownProps) {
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

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP'
    }).format(amount);
  };

  const categorySpending = transactions.reduce((acc, transaction) => {
    const category = normalizeCategory(transaction.category || 'uncategorized');
    const amount = Math.abs(transaction.amount) / 100;
    acc[category] = (acc[category] || 0) + amount;
    return acc;
  }, {} as Record<string, number>);

  const sortedCategories = Object.entries(categorySpending)
    .sort(([, a], [, b]) => b - a);

  const totalSpending = Object.values(categorySpending).reduce((sum, amount) => sum + amount, 0);

  const getCategoryEmoji = (category: string) => {
    const normalized = normalizeCategory(category);
    
    // Special emoji for custom categories
    if (normalized.match(/^[0-9]{4}[a-z0-9]{18}$/) || normalized.match(/^[0-9a-z]{18,22}$/) && !normalized.match(/^[a-z_]+$/)) {
      return '🎯';
    }
    
    const categoryEmojis: Record<string, string> = {
      groceries: '🛒',
      eating_out: '🍽️',
      transport: '🚗',
      shopping: '🛍️',
      entertainment: '🎬',
      bills: '📄',
      cash: '💵',
      fuel: '⛽',
      general: '📦',
      uncategorized: '❓',
      transfers: '💸',
      savings: '💰',
      expenses: '💳',
      income: '💵',
      investments: '📈',
      holidays: '✈️',
      family: '👨‍👩‍👧‍👦',
      charity: '❤️',
      manual_entry: '📝',
      credit_payment: '💳'
    };
    return categoryEmojis[normalized] || '🏷️';
  };

  const getCategoryColor = (index: number) => {
    const colors = [
      'orange.6',
      'red.6',
      'yellow.6',
      'green.6',
      'blue.6',
      'indigo.6',
      'violet.6',
      'pink.6',
      'grape.6',
      'teal.6'
    ];
    return colors[index % colors.length];
  };

  const pieData = sortedCategories.slice(0, 6).map(([category, amount], index) => ({
    name: formatCategoryName(category),
    value: amount,
    color: getCategoryColor(index)
  }));

  if (sortedCategories.length === 0) {
    return (
      <Paper p="md" radius="md" shadow="sm" withBorder>
        <Title order={4} mb="md">Category Breakdown</Title>
        <Text c="dimmed">No transactions to display</Text>
      </Paper>
    );
  }

  return (
    <Paper p="md" radius="md" shadow="sm" withBorder>
      <Title order={4} mb="md">Category Breakdown</Title>
      
      {pieData.length > 0 && (
        <Box mb="xl">
          <PieChart
            data={pieData}
            size={200}
            withTooltip
            tooltipDataSource="segment"
            mx="auto"
            valueFormatter={(value) => formatCurrency(value)}
          />
        </Box>
      )}
      
      <Stack gap="sm">
        {sortedCategories.slice(0, 8).map(([category, amount], index) => {
          const percentage = (amount / totalSpending) * 100;
          const isSelected = selectedCategory === category;
          
          return (
            <UnstyledButton
              key={category}
              onClick={() => onCategorySelect(isSelected ? 'all' : category)}
              style={{ 
                padding: '8px',
                borderRadius: '8px',
                backgroundColor: isSelected ? 'var(--mantine-color-orange-0)' : 'transparent',
                border: isSelected ? '2px solid var(--mantine-color-orange-6)' : '2px solid transparent',
                transition: 'all 0.2s ease'
              }}
            >
              <Group justify="space-between" mb={4}>
                <Group gap="xs">
                  <Text size="lg">{getCategoryEmoji(category)}</Text>
                  <Text size="sm" fw={isSelected ? 600 : 500}>
                    {formatCategoryName(category)}
                  </Text>
                </Group>
                <Text size="sm" c="dimmed">
                  {formatCurrency(amount)} ({percentage.toFixed(1)}%)
                </Text>
              </Group>
              
              <Progress
                value={percentage}
                color={getCategoryColor(index)}
                size="sm"
                radius="xl"
              />
            </UnstyledButton>
          );
        })}
      </Stack>

      {Object.keys(categorySpending).length > 8 && (
        <Text size="xs" c="dimmed" ta="center" mt="md">
          Showing top 8 categories out of {Object.keys(categorySpending).length} total
        </Text>
      )}
      
      {selectedCategory !== 'all' && (
        <Text size="xs" c="orange" ta="center" mt="sm" fw={500}>
          Click category again to show all transactions
        </Text>
      )}
    </Paper>
  );
}