import { useState } from 'react';
import { Paper, Title, TextInput, Select, Group, Avatar, Text, Badge, Table, ScrollArea, Pagination, Center, Stack, Tooltip, Menu, ActionIcon } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconChevronDown, IconCheck, IconX } from '@tabler/icons-react';
import { IconSearch } from '@tabler/icons-react';
import type { Transaction } from '../types/monzo';
import type { UnifiedTransaction } from '../types/transactions';

interface TransactionListProps {
  transactions: UnifiedTransaction[];
  selectedCategory: string;
  onDataChange?: () => void;
}

export default function TransactionList({ transactions, selectedCategory, onDataChange }: TransactionListProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('date');
  const [activePage, setActivePage] = useState(1);
  const [editingDescription, setEditingDescription] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const itemsPerPage = 25;

  // Grouped categories for better UX
  const CATEGORY_GROUPS = [
    {
      label: 'Common Spending',
      categories: ['groceries', 'eating_out', 'transport', 'shopping', 'fuel', 'bills']
    },
    {
      label: 'Lifestyle & Personal',
      categories: ['entertainment', 'healthcare', 'personal_care', 'clothing', 'education']
    },
    {
      label: 'Home & Services',
      categories: ['home_improvement', 'maintenance', 'professional_services', 'subscriptions', 'insurance']
    },
    {
      label: 'Other',
      categories: ['gifts', 'parking', 'delivery_fees', 'holidays', 'family', 'charity', 'general']
    },
    {
      label: 'Financial',
      categories: ['income', 'savings', 'investments', 'transfers', 'expenses', 'cash']
    }
  ];

  const handleTransactionClick = async (event: React.MouseEvent, transaction: UnifiedTransaction) => {
    // Only handle Ctrl+click for manual entries
    if (event.ctrlKey && 'isManualEntry' in transaction && transaction.isManualEntry) {
      event.preventDefault();
      await updateTransactionCategory(transaction.id, 'general');
    }
  };

  const updateTransactionCategory = async (transactionId: string, newCategory: string) => {
    try {
      const response = await fetch(`/api/user-data/manual-entries/${transactionId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ category: newCategory }),
      });

      if (response.ok) {
        notifications.show({
          title: 'Category Updated',
          message: `Transaction category changed to '${formatCategoryName(newCategory)}'`,
          color: 'green',
        });
        // Trigger data refresh in parent component
        if (onDataChange) {
          onDataChange();
        }
      } else {
        notifications.show({
          title: 'Error',
          message: 'Failed to update transaction category',
          color: 'red',
        });
      }
    } catch (error) {
      notifications.show({
        title: 'Error',
        message: 'Failed to update transaction category',
        color: 'red',
      });
    }
  };

  const handleDescriptionClick = (event: React.MouseEvent, transaction: UnifiedTransaction) => {
    if (event.ctrlKey && 'isManualEntry' in transaction && transaction.isManualEntry) {
      event.stopPropagation();
      setEditingDescription(transaction.id);
      setEditingText(transaction.description || '');
    }
  };

  const updateTransactionDescription = async (transactionId: string, newDescription: string) => {
    try {
      const response = await fetch(`/api/user-data/manual-entries/${transactionId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ description: newDescription }),
      });

      if (response.ok) {
        notifications.show({
          title: 'Description Updated',
          message: 'Transaction description has been updated',
          color: 'green',
        });
        setEditingDescription(null);
        setEditingText('');
        // Trigger data refresh in parent component
        if (onDataChange) {
          onDataChange();
        }
      } else {
        notifications.show({
          title: 'Error',
          message: 'Failed to update transaction description',
          color: 'red',
        });
      }
    } catch (error) {
      notifications.show({
        title: 'Error',
        message: 'Failed to update transaction description',
        color: 'red',
      });
    }
  };

  const cancelDescriptionEdit = () => {
    setEditingDescription(null);
    setEditingText('');
  };

  const handleDescriptionKeyPress = (event: React.KeyboardEvent, transactionId: string) => {
    if (event.key === 'Enter') {
      updateTransactionDescription(transactionId, editingText);
    } else if (event.key === 'Escape') {
      cancelDescriptionEdit();
    }
  };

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

  const getCardInfo = (transaction: UnifiedTransaction) => {
    const isManualEntry = 'isManualEntry' in transaction && transaction.isManualEntry;
    
    if (isManualEntry) {
      // Use the card property directly from manual entry
      const cardType = (transaction as any).card;
      const cardLabels: Record<string, { label: string; emoji: string; color: string }> = {
        'amex_plat': { label: 'Amex Platinum', emoji: '💳', color: 'dark' },
        'amex_ba': { label: 'Amex BA', emoji: '✈️', color: 'blue' },
        'barclays': { label: 'Barclays', emoji: '🏦', color: 'teal' },
        'extracted': { label: 'OCR Extract', emoji: '📱', color: 'orange' }
      };
      return cardLabels[cardType] || { label: cardType, emoji: '💳', color: 'gray' };
    } else {
      // Monzo transaction
      return { label: 'Monzo', emoji: '🅜', color: 'red' };
    }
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
        case 'card':
          const aCard = getCardInfo(a).label;
          const bCard = getCardInfo(b).label;
          return aCard.localeCompare(bCard);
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
            { value: 'category', label: 'Category' },
            { value: 'card', label: 'Card' }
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
                  <Table.Th>Card</Table.Th>
                  <Table.Th>Date</Table.Th>
                  <Table.Th style={{ textAlign: 'right' }}>Amount</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {paginatedTransactions.map((transaction) => (
                  <Table.Tr 
                    key={transaction.id}
                    onClick={(event) => handleTransactionClick(event, transaction)}
                    style={{
                      cursor: ('isManualEntry' in transaction && transaction.isManualEntry) ? 'pointer' : 'default'
                    }}
                    title={('isManualEntry' in transaction && transaction.isManualEntry) ? 'Ctrl+click to reset category to general for reclassification' : undefined}
                  >
                    <Table.Td>
                      <Group gap="sm">
                        <Avatar size="sm" radius="xl">
                          {('isManualEntry' in transaction && transaction.isManualEntry) 
                            ? getCategoryEmoji(normalizeCategory(transaction.category))
                            : ((transaction as Transaction).merchant?.emoji || getCategoryEmoji(normalizeCategory(transaction.category)))
                          }
                        </Avatar>
                        <div style={{ flex: 1 }}>
                          {('isManualEntry' in transaction && transaction.isManualEntry) ? (
                            editingDescription === transaction.id ? (
                              <Group gap="xs" align="center">
                                <TextInput
                                  value={editingText}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  onKeyDown={(e) => handleDescriptionKeyPress(e, transaction.id)}
                                  size="sm"
                                  style={{ flex: 1 }}
                                  autoFocus
                                />
                                <ActionIcon
                                  size="sm"
                                  color="green"
                                  variant="light"
                                  onClick={() => updateTransactionDescription(transaction.id, editingText)}
                                >
                                  <IconCheck size={14} />
                                </ActionIcon>
                                <ActionIcon
                                  size="sm"
                                  color="red"
                                  variant="light"
                                  onClick={cancelDescriptionEdit}
                                >
                                  <IconX size={14} />
                                </ActionIcon>
                              </Group>
                            ) : (
                              <Text 
                                size="sm" 
                                fw={500}
                                onClick={(e) => handleDescriptionClick(e, transaction)}
                                style={{ 
                                  cursor: 'pointer',
                                  padding: '2px 4px',
                                  borderRadius: '4px',
                                  transition: 'background-color 0.2s'
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.backgroundColor = 'var(--mantine-color-gray-1)';
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.backgroundColor = 'transparent';
                                }}
                                title="Ctrl+click to edit description"
                              >
                                {transaction.description}
                              </Text>
                            )
                          ) : (
                            <>
                              <Text size="sm" fw={500}>
                                {(transaction as Transaction).merchant?.name || transaction.description}
                              </Text>
                              {(transaction as Transaction).merchant?.name && 
                               transaction.description !== (transaction as Transaction).merchant?.name && (
                                <Text size="xs" c="dimmed">
                                  {transaction.description}
                                </Text>
                              )}
                            </>
                          )}
                        </div>
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      {('isManualEntry' in transaction && transaction.isManualEntry) ? (
                        <Menu shadow="md" width={240}>
                          <Menu.Target>
                            <Badge
                              color={getCategoryColor(transaction.category)}
                              variant="light"
                              size="sm"
                              style={{ cursor: 'pointer' }}
                              rightSection={<IconChevronDown size={12} />}
                            >
                              {formatCategoryName(transaction.category)}
                            </Badge>
                          </Menu.Target>

                          <Menu.Dropdown style={{ maxHeight: '400px', overflowY: 'auto' }}>
                            <Menu.Label>Select Category</Menu.Label>
                            {CATEGORY_GROUPS.map((group, groupIndex) => (
                              <div key={group.label}>
                                {groupIndex > 0 && <Menu.Divider />}
                                <Menu.Label style={{ fontSize: '0.75rem', color: 'var(--mantine-color-dimmed)' }}>
                                  {group.label}
                                </Menu.Label>
                                {group.categories.map((category) => (
                                  <Menu.Item
                                    key={category}
                                    leftSection={getCategoryEmoji(category)}
                                    onClick={() => updateTransactionCategory(transaction.id, category)}
                                    style={{ 
                                      backgroundColor: category === transaction.category ? 'var(--mantine-color-blue-0)' : undefined
                                    }}
                                  >
                                    {formatCategoryName(category)}
                                  </Menu.Item>
                                ))}
                              </div>
                            ))}
                          </Menu.Dropdown>
                        </Menu>
                      ) : (
                        <Badge
                          color={getCategoryColor(transaction.category)}
                          variant="light"
                          size="sm"
                        >
                          {formatCategoryName(transaction.category)}
                        </Badge>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {(() => {
                        const cardInfo = getCardInfo(transaction);
                        return (
                          <Badge
                            color={cardInfo.color}
                            variant="light"
                            size="sm"
                            leftSection={<Text size="xs">{cardInfo.emoji}</Text>}
                          >
                            {cardInfo.label}
                          </Badge>
                        );
                      })()}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {formatDate(transaction.created)}
                      </Text>
                    </Table.Td>
                    <Table.Td style={{ textAlign: 'right' }}>
                      {'isReconciled' in transaction && (transaction as any).isReconciled ? (
                        <Tooltip
                          multiline
                          w={260}
                          label={
                            <Stack gap={4}>
                              {(transaction as any).reconciledParts.map((p: any) => (
                                <Group key={p.id} justify="space-between">
                                  <Text size="xs" c="dimmed">{p.source}</Text>
                                  <Text size="xs" c={p.amount < 0 ? 'red' : 'green'} fw={600}>
                                    {p.amount < 0 ? '-' : '+'}{formatCurrency(p.amount)}
                                  </Text>
                                </Group>
                              ))}
                            </Stack>
                          }
                        >
                          <Text size="sm" fw={700} c="dark">£0.00</Text>
                        </Tooltip>
                      ) : (
                        <Text
                          size="sm"
                          fw={700}
                          c={transaction.amount < 0 ? 'red' : (transaction.amount > 0 ? 'green' : 'dark')}
                        >
                          {transaction.amount < 0 ? '-' : transaction.amount > 0 ? '+' : ''}
                          {formatCurrency(transaction.amount)}
                        </Text>
                      )}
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