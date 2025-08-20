import { useState } from 'react';
import { Paper, Title, TextInput, Select, Group, Avatar, Text, Badge, Table, ScrollArea, Pagination, Center, Stack } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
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

interface TransactionListProps {
  transactions: CombinedTransaction[];
  selectedCategory: string;
}

export default function TransactionList({ transactions, selectedCategory }: TransactionListProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('date');
  const [activePage, setActivePage] = useState(1);
  const itemsPerPage = 25;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP'
    }).format(Math.abs(amount) / 100);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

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

  const getCategoryColor = (category: string) => {
    const normalized = normalizeCategory(category);
    
    // Special color for custom categories
    if (normalized.match(/^[0-9]{4}[a-z0-9]{18}$/) || normalized.match(/^[0-9a-z]{18,22}$/) && !normalized.match(/^[a-z_]+$/)) {
      return 'orange';
    }
    
    const categoryColors: Record<string, string> = {
      groceries: 'green',
      eating_out: 'orange',
      transport: 'blue',
      shopping: 'pink',
      entertainment: 'violet',
      bills: 'red',
      cash: 'gray',
      fuel: 'yellow',
      general: 'indigo',
      uncategorized: 'dark',
      transfers: 'cyan',
      savings: 'teal',
      expenses: 'grape',
      income: 'lime',
      investments: 'yellow',
      holidays: 'orange',
      family: 'pink',
      charity: 'red',
      manual_entry: 'blue',
      credit_payment: 'green'
    };
    return categoryColors[normalized] || 'gray';
  };

  const filteredAndSortedTransactions = transactions
    .filter(transaction => {
      if (searchTerm) {
        const searchLower = searchTerm.toLowerCase();
        const isManualEntry = 'isManualEntry' in transaction && transaction.isManualEntry;
        return (
          transaction.description.toLowerCase().includes(searchLower) ||
          (!isManualEntry && (transaction as Transaction).merchant?.name?.toLowerCase().includes(searchLower)) ||
          transaction.category.toLowerCase().includes(searchLower)
        );
      }
      return true;
    })
    .sort((a, b) => {
      switch (sortBy) {
        case 'amount':
          return Math.abs(b.amount) - Math.abs(a.amount);
        case 'merchant':
          const aName = ('isManualEntry' in a && a.isManualEntry) ? a.description : ((a as Transaction).merchant?.name || a.description);
          const bName = ('isManualEntry' in b && b.isManualEntry) ? b.description : ((b as Transaction).merchant?.name || b.description);
          return aName.localeCompare(bName);
        case 'category':
          return a.category.localeCompare(b.category);
        default:
          return new Date(b.created).getTime() - new Date(a.created).getTime();
      }
    });

  const totalPages = Math.ceil(filteredAndSortedTransactions.length / itemsPerPage);
  const startIndex = (activePage - 1) * itemsPerPage;
  const paginatedTransactions = filteredAndSortedTransactions.slice(startIndex, startIndex + itemsPerPage);

  const categoryText = selectedCategory === 'all' ? '' : ` - ${formatCategoryName(selectedCategory)}`;

  return (
    <Paper p="md" radius="md" shadow="sm" withBorder>
      <Group justify="space-between" mb="md">
        <Title order={4}>Recent Transactions{categoryText}</Title>
        <Text size="sm" c="dimmed">
          {filteredAndSortedTransactions.length} transactions
        </Text>
      </Group>
      
      <Group mb="md">
        <TextInput
          placeholder="Search transactions..."
          leftSection={<IconSearch size="1rem" />}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{ flex: 1 }}
        />
        
        <Select
          placeholder="Sort by"
          value={sortBy}
          onChange={(value) => setSortBy(value || 'date')}
          data={[
            { value: 'date', label: 'Date' },
            { value: 'amount', label: 'Amount' },
            { value: 'merchant', label: 'Merchant' },
            { value: 'category', label: 'Category' }
          ]}
          style={{ minWidth: 120 }}
        />
      </Group>

      {paginatedTransactions.length === 0 ? (
        <Center py="xl">
          <Stack align="center">
            <Text size="lg" c="dimmed">No transactions found</Text>
            <Text size="sm" c="dimmed">
              {searchTerm ? 'Try adjusting your search terms' : 'No transactions match the current filters'}
            </Text>
          </Stack>
        </Center>
      ) : (
        <>
          <ScrollArea>
            <Table striped highlightOnHover withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Transaction</Table.Th>
                  <Table.Th>Category</Table.Th>
                  <Table.Th>Date</Table.Th>
                  <Table.Th style={{ textAlign: 'right' }}>Amount</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {paginatedTransactions.map((transaction) => (
                  <Table.Tr key={transaction.id}>
                    <Table.Td>
                      <Group gap="sm">
                        <Avatar size="sm" radius="xl">
                          {('isManualEntry' in transaction && transaction.isManualEntry) 
                            ? getCategoryEmoji(normalizeCategory(transaction.category))
                            : ((transaction as Transaction).merchant?.emoji || getCategoryEmoji(normalizeCategory(transaction.category)))
                          }
                        </Avatar>
                        <div>
                          <Text size="sm" fw={500}>
                            {('isManualEntry' in transaction && transaction.isManualEntry) 
                              ? transaction.description
                              : ((transaction as Transaction).merchant?.name || transaction.description)
                            }
                          </Text>
                          {!('isManualEntry' in transaction && transaction.isManualEntry) && 
                           (transaction as Transaction).merchant?.name && 
                           transaction.description !== (transaction as Transaction).merchant?.name && (
                            <Text size="xs" c="dimmed">
                              {transaction.description}
                            </Text>
                          )}
                        </div>
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Badge
                        color={getCategoryColor(transaction.category)}
                        variant="light"
                        size="sm"
                      >
                        {formatCategoryName(transaction.category)}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {formatDate(transaction.created)}
                      </Text>
                    </Table.Td>
                    <Table.Td style={{ textAlign: 'right' }}>
                      <Text size="sm" fw={600}>
                        {formatCurrency(transaction.amount)}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea>
          
          {totalPages > 1 && (
            <Group justify="center" mt="md">
              <Pagination
                total={totalPages}
                value={activePage}
                onChange={setActivePage}
                size="sm"
                color="orange"
              />
            </Group>
          )}
        </>
      )}
    </Paper>
  );
}