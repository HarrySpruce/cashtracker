import { Paper, Title, Text, Progress, Group, Stack, UnstyledButton, Box } from '@mantine/core';
import { PieChart } from '@mantine/charts';
import type { UnifiedTransaction } from '../types/transactions';

interface CategoryBreakdownProps {
  transactions: UnifiedTransaction[];
  onCategorySelect: (category: string) => void;
  selectedCategory: string;
}

export default function CategoryBreakdown({ transactions, onCategorySelect, selectedCategory }: CategoryBreakdownProps) {
  const normalizeCategory = (category: string) => {
    // Handle empty or null categories
    if (!category || category.trim() === '') {
      return 'uncategorized';
    }
  const c = category.toLowerCase().trim();
  // Normalize common variants
  if (c === 'transfer') return 'transfers';
  if (c === 'manual entry' || c === 'manual-entry' || c === 'manual') return 'manual_entry';
  return c;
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
    // Use local category for manual entries, or Monzo category for regular transactions
    let rawCategory: string;
    
    if ((transaction as any).isManualEntry) {
      // For manual entries, use the local category from our database
      // If no local category, check if it has a meaningful description to classify
      const localCategory = (transaction as any).category;
      if (localCategory && localCategory !== 'general' && localCategory !== 'manual_entry') {
        rawCategory = localCategory;
      } else {
        // Fall back to 'manual_entry' for unclassified manual entries
        rawCategory = 'manual_entry';
      }
    } else {
      // For Monzo transactions, use Monzo's category
      rawCategory = transaction.category || 'uncategorized';
    }
    
    const category = normalizeCategory(rawCategory);
    
    // Exclude non-spend categories from breakdown
    if (category === 'transfers' || category === 'credit_payment') {
      return acc;
    }
    const isManual = 'isManualEntry' in (transaction as any) && (transaction as any).isManualEntry;
    let deltaPence = 0;
    
    if (transaction.amount < 0) {
      // Outgoing spend (negative amounts) increases category total
      deltaPence = -transaction.amount;
    } else if (isManual && transaction.amount > 0) {
      // For manual entries with positive amounts
      const card = (transaction as any).card;
      
      // Barclays positive amounts are income, not spending (unless it's a rare refund case)
      if (card === 'barclays') {
        // Don't count Barclays positive amounts as spending (they're usually income)
        deltaPence = 0;
      } else {
        // For credit cards (Amex), positive amounts are spending
        deltaPence = transaction.amount;
      }
    } else if (isManual && transaction.amount < 0) {
      // Manual entries with negative amounts are refunds - reduce category total
      deltaPence = transaction.amount; // This will be negative, reducing the total
    }
    
    if (deltaPence !== 0) {
      acc[category] = (acc[category] || 0) + (deltaPence / 100);
    }
    return acc;
  }, {} as Record<string, number>);

  // Only visualize positive net-spend categories, but always include manual_entry if it exists
  const positiveEntries = Object.entries(categorySpending).filter(([category, value]) => {
    // Always show manual_entry even if negative (net refunds)
    if (category === 'manual_entry' && value !== 0) return true;
    // Show other categories only if positive spend
    return value > 0;
  });
  const sortedCategories = positiveEntries.sort(([, a], [, b]) => Math.abs(b) - Math.abs(a)); // Sort by absolute value
  
  // Calculate total spending from ALL positive amounts (including manual entries)
  const totalSpending = positiveEntries
    .reduce((sum, [, amount]) => sum + Math.abs(amount), 0);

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
      credit_payment: '💳',
      // Additional categories from AI classifier
      healthcare: '🏥',
      personal_care: '🧴',
      clothing: '👕',
      home_improvement: '🔨',
      subscriptions: '📱',
      insurance: '🛡️',
      education: '📚',
      gifts: '🎁',
      parking: '🅿️',
      delivery_fees: '📦',
      professional_services: '💼',
      maintenance: '🔧'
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
    value: Math.abs(amount), // Use absolute value for pie chart display
    color: getCategoryColor(index)
  }));

  // Optional: compute last month's manual_entry breakdown to help verify large totals
  const now = new Date();
  const lastMonthDate = new Date(now);
  lastMonthDate.setMonth(lastMonthDate.getMonth() - 1);
  const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(lastMonthDate.getFullYear(), lastMonthDate.getMonth(), 1);
  const lastMonthEnd = thisMonth;
  const lastMonthManual = transactions
    .filter(t => {
      const d = new Date(t.created);
      const inLastMonth = d >= lastMonthStart && d < lastMonthEnd;
      const cat = normalizeCategory(t.category || '');
      const isManual = cat === 'manual_entry';
      // Only outgoing spend
      const spend = t.amount < 0;
      return inLastMonth && isManual && spend;
    })
    .map(t => ({
      id: t.id,
      date: new Date(t.created).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      amount: Math.abs(t.amount) / 100,
      description: (t as any).description || 'Manual Entry',
    }))
    .sort((a, b) => b.amount - a.amount);
  const lastMonthManualTotal = lastMonthManual.reduce((s, x) => s + x.amount, 0);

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
      
      {pieData.length > 0 && pieData.some(item => item.value > 0.01) && (
        <Box mb="xl">
          <PieChart
            data={pieData.filter(item => item.value > 0.01)}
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
          const isSelected = selectedCategory === category;
          
          // Show all amounts as positive spending values
          const displayAmount = Math.abs(amount);
          
          // Calculate percentage based on absolute value vs total positive spending
          const percentage = totalSpending > 0 ? (Math.abs(amount) / totalSpending) * 100 : 0;
          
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
                  {formatCurrency(displayAmount)} ({percentage.toFixed(1)}%)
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

      {lastMonthManual.length > 0 && (
        <Paper p="sm" mt="lg" withBorder>
          <Group justify="space-between" mb={4}>
            <Text fw={600}>Manual Entry - Last Month</Text>
            <Text fw={600}>{formatCurrency(lastMonthManualTotal)}</Text>
          </Group>
          <Stack gap={4}>
            {lastMonthManual.slice(0, 6).map(item => (
              <Group key={item.id} justify="space-between">
                <Text size="xs" c="dimmed">{item.date}</Text>
                <Text size="xs">{formatCurrency(item.amount)}</Text>
              </Group>
            ))}
          </Stack>
          {lastMonthManual.length > 6 && (
            <Text size="xs" c="dimmed" mt={6}>+ {lastMonthManual.length - 6} more</Text>
          )}
        </Paper>
      )}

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