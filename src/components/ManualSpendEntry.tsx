import { useState, useRef, useEffect } from 'react';
import { Paper, Title, Group, Stack, NumberInput, Button, Text, TextInput, Badge, ActionIcon, Tooltip, Select, Menu } from '@mantine/core';
import { IconPlus, IconMinus, IconChevronLeft, IconChevronRight, IconPigMoney, IconTrash } from '@tabler/icons-react';

interface ManualEntry {
  date: string; // YYYY-MM-DD format
  amount: number;
  id: string;
  card: string; // Card type
}

interface ManualSpendEntryProps {
  onEntriesChange: (entries: ManualEntry[]) => void;
}

export default function ManualSpendEntry({ onEntriesChange }: ManualSpendEntryProps) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [currentAmount, setCurrentAmount] = useState<number>(0);
  const [selectedCard, setSelectedCard] = useState<string>('amex_plat');
  const [entries, setEntries] = useState<ManualEntry[]>(() => {
    // Load from localStorage on init
    const saved = localStorage.getItem('manual_spend_entries');
    if (saved) {
      const parsedEntries = JSON.parse(saved);
      // Ensure amounts are numbers and add default card if missing
      const normalizedEntries = parsedEntries.map((entry: any) => ({
        ...entry,
        amount: typeof entry.amount === 'string' ? parseFloat(entry.amount) : entry.amount,
        card: entry.card || 'amex_plat' // Default to amex_plat if card is missing
      }));
      return normalizedEntries;
    }
    return [];
  });
  
  const inputRef = useRef<HTMLInputElement>(null);

  // Save to localStorage whenever entries change
  useEffect(() => {
    localStorage.setItem('manual_spend_entries', JSON.stringify(entries));
    onEntriesChange(entries);
  }, [entries, onEntriesChange]);

  const formatDate = (date: Date) => {
    return date.toISOString().split('T')[0]; // YYYY-MM-DD
  };

  const formatDisplayDate = (date: Date) => {
    return date.toLocaleDateString('en-GB', { 
      weekday: 'long',
      day: 'numeric', 
      month: 'long', 
      year: 'numeric' 
    });
  };

  const getCurrentDateEntries = () => {
    const dateStr = formatDate(currentDate);
    return entries.filter(e => e.date === dateStr);
  };

  const getCurrentDateTotal = () => {
    const dateEntries = getCurrentDateEntries();
    return dateEntries.reduce((sum, entry) => sum + entry.amount, 0);
  };

  const addOrUpdateEntry = () => {
    if (currentAmount === 0 || !selectedCard) return;

    const dateStr = formatDate(currentDate);
    
    // Add new entry (don't merge with existing entries, keep them separate by card)
    const newEntry: ManualEntry = {
      date: dateStr,
      amount: Number(currentAmount), // Ensure it's a number
      card: selectedCard,
      id: `manual_${dateStr}_${selectedCard}_${Date.now()}`
    };
    setEntries(prev => [...prev, newEntry]);

    // Reset amount but don't advance day (allow multiple entries per day)
    setCurrentAmount(0);
    
    // Focus input for quick entry
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const removeEntry = async (id: string) => {
    try {
      // Remove from backend database first
      const response = await fetch(`/api/user-data/manual-entries/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      
      if (response.ok) {
        console.log(`✅ Successfully deleted manual entry ${id} from database`);
        // Only remove from local state if backend deletion was successful
        setEntries(prev => prev.filter(e => e.id !== id));
      } else {
        console.error(`Failed to delete manual entry ${id} from database:`, response.status);
        // Still remove from local state but show a warning
        setEntries(prev => prev.filter(e => e.id !== id));
      }
    } catch (error) {
      console.error(`Error deleting manual entry ${id}:`, error);
      // Still remove from local state but show a warning
      setEntries(prev => prev.filter(e => e.id !== id));
    }
  };

  const updateEntryCard = (id: string, newCard: string) => {
    setEntries(prev => prev.map(entry => 
      entry.id === id 
        ? { ...entry, card: newCard }
        : entry
    ));
  };

  const advanceDay = (days: number) => {
    const newDate = new Date(currentDate);
    newDate.setDate(newDate.getDate() + days);
    setCurrentDate(newDate);
  };

  const handleKeyPress = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && currentAmount > 0) {
      addOrUpdateEntry();
    }
  };

  const cardOptions = [
    { value: 'amex_plat', label: 'Amex Platinum', emoji: '💳' },
    { value: 'amex_ba', label: 'Amex BA', emoji: '✈️' },
    { value: 'barclays', label: 'Barclays', emoji: '🏦' },
  ];

  const getCardEmoji = (cardType: string) => {
    return cardOptions.find(c => c.value === cardType)?.emoji || '💳';
  };

  const getCardLabel = (cardType: string) => {
    return cardOptions.find(c => c.value === cardType)?.label || cardType;
  };

  // Calculate total manual spending - use same logic as SpendingOverview
  // Positive amounts are spending, negative are refunds, except Barclays positive amounts are income
  const totalManualSpending = entries.reduce((sum, entry) => {
    // For Barclays positive amounts, these are income (salary, etc.) - don't count as spending
    if (entry.card === 'barclays' && entry.amount > 0) {
      return sum;
    }
    // For all other cases, positive amounts are spending
    return sum + (entry.amount > 0 ? entry.amount : 0);
  }, 0);
  const currentDateEntries = getCurrentDateEntries();
  const currentDateTotal = getCurrentDateTotal();


  // Get current month's spending by card
  const thisMonth = new Date();
  const currentMonthEntries = entries.filter(entry => {
    const entryDate = new Date(entry.date);
    return entryDate.getMonth() === thisMonth.getMonth() && 
           entryDate.getFullYear() === thisMonth.getFullYear();
  });

  const currentMonthByCard = cardOptions.reduce((acc, card) => {
    const cardEntries = currentMonthEntries.filter(entry => entry.card === card.value);
    const cardTotal = cardEntries.reduce((sum, entry) => {
      // For Barclays positive amounts, these are income (salary, etc.) - don't count as spending
      if (entry.card === 'barclays' && entry.amount > 0) {
        return sum;
      }
      // For all other cases, positive amounts are spending
      return sum + (entry.amount > 0 ? entry.amount : 0);
    }, 0);
    acc[card.value] = cardTotal;
    return acc;
  }, {} as Record<string, number>);

  // Get recent entries (last 7 days)
  const recentEntries = entries
    .filter(entry => {
      const entryDate = new Date(entry.date);
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      return entryDate >= sevenDaysAgo;
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP'
    }).format(amount);
  };

  return (
    <Paper p="md" radius="md" shadow="sm" withBorder>
      <Group justify="space-between" mb="md">
        <Group gap="xs">
          <IconPigMoney size="1.2rem" color="var(--mantine-color-blue-6)" />
          <Title order={4}>Manual Spend Entry</Title>
        </Group>
        <Badge variant="light" color="blue">
          Total: {formatCurrency(totalManualSpending)}
        </Badge>
      </Group>

      {/* Current Month Summary by Card */}
      <Group justify="center" mb="md">
        {cardOptions.map(card => (
          <Badge 
            key={card.value}
            variant="light" 
            color={currentMonthByCard[card.value] > 0 ? "orange" : "gray"}
            size="lg"
          >
            {card.emoji} {card.label}: {formatCurrency(currentMonthByCard[card.value])}
          </Badge>
        ))}
      </Group>

      {/* Date Navigation */}
      <Group justify="center" mb="md">
        <ActionIcon 
          variant="light" 
          onClick={() => advanceDay(-1)}
          size="lg"
        >
          <IconChevronLeft size="1rem" />
        </ActionIcon>
        
        <Stack gap={2} style={{ textAlign: 'center', minWidth: 300 }}>
          <Text fw={600}>{formatDisplayDate(currentDate)}</Text>
          {currentDateEntries.length > 0 && (
            <Stack gap="xs">
              <Badge 
                color={currentDateTotal >= 0 ? "green" : "red"} 
                size="sm"
              >
                Net total: {formatCurrency(currentDateTotal)} ({currentDateEntries.length} transactions)
              </Badge>
            </Stack>
          )}
        </Stack>
        
        <ActionIcon 
          variant="light" 
          onClick={() => advanceDay(1)}
          size="lg"
        >
          <IconChevronRight size="1rem" />
        </ActionIcon>
      </Group>

      {/* Card Selection */}
      <Group justify="center" mb="md">
        <Select
          value={selectedCard}
          onChange={(value) => setSelectedCard(value || 'amex_plat')}
          data={cardOptions.map(card => ({
            value: card.value,
            label: `${card.emoji} ${card.label}`
          }))}
          size="md"
          placeholder="Select card"
          style={{ width: 180 }}
        />
      </Group>

      {/* Quick Entry */}
      <Group justify="center" mb="lg">
        <NumberInput
          ref={inputRef}
          value={currentAmount}
          onChange={(value) => setCurrentAmount(Number(value) || 0)}
          onKeyDown={handleKeyPress}
          prefix="£"
          placeholder="Enter amount spent"
          step={0.01}
          size="lg"
          style={{ width: 200 }}
          autoFocus
        />
        <Button
          onClick={addOrUpdateEntry}
          disabled={currentAmount === 0}
          leftSection={currentAmount < 0 ? <IconMinus size="1rem" /> : <IconPlus size="1rem" />}
          size="lg"
          color={currentAmount < 0 ? "red" : "blue"}
        >
          {currentAmount < 0 ? 'Add Refund' : 'Add Spend'}
        </Button>
      </Group>

      <Group justify="center" mb="md">
        <Text size="xs" c="dimmed" ta="center">
          💡 Type amount and press Enter to add • Use negative amounts for refunds
        </Text>
      </Group>
      
      <Group justify="center" mb="lg">
        <Button 
          variant="light" 
          size="sm"
          onClick={() => advanceDay(1)}
        >
          Next Day →
        </Button>
      </Group>

      {/* Current Day Transactions */}
      {currentDateEntries.length > 0 && (
        <Paper p="sm" mb="lg" withBorder style={{ backgroundColor: 'var(--mantine-color-gray-0)' }}>
          <Text fw={600} mb="sm" size="sm">Today's Transactions ({formatDate(currentDate)})</Text>
          <Stack gap="xs">
            {currentDateEntries.map((entry) => (
              <Group key={entry.id} justify="space-between">
                <Group gap="xs">
                  <Menu shadow="md" width={180}>
                    <Menu.Target>
                      <Badge 
                        variant="light" 
                        size="sm" 
                        color="blue"
                        style={{ cursor: 'pointer' }}
                      >
                        {getCardEmoji(entry.card)} {getCardLabel(entry.card)}
                      </Badge>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Label>Change Card</Menu.Label>
                      {cardOptions.map(card => (
                        <Menu.Item
                          key={card.value}
                          onClick={() => updateEntryCard(entry.id, card.value)}
                          leftSection={<Text>{card.emoji}</Text>}
                        >
                          {card.label}
                        </Menu.Item>
                      ))}
                    </Menu.Dropdown>
                  </Menu>
                  <Text 
                    fw={600} 
                    size="sm" 
                    c={entry.amount >= 0 ? "dark" : "red"}
                  >
                    {entry.amount >= 0 ? '+' : ''}{formatCurrency(entry.amount)}
                  </Text>
                  {entry.amount < 0 && (
                    <Badge variant="light" size="xs" color="red">
                      Refund
                    </Badge>
                  )}
                </Group>
                <Tooltip label="Remove transaction">
                  <ActionIcon
                    size="sm"
                    variant="light"
                    color="red"
                    onClick={() => removeEntry(entry.id)}
                  >
                    <IconTrash size="0.8rem" />
                  </ActionIcon>
                </Tooltip>
              </Group>
            ))}
          </Stack>
        </Paper>
      )}

      {/* Recent Entries */}
      {recentEntries.length > 0 && (
        <>
          <Text fw={600} mb="sm" size="sm">Recent Entries (Last 7 Days)</Text>
          <Stack gap="xs">
            {recentEntries.map((entry) => (
              <Group key={entry.id} justify="space-between">
                <Group gap="xs">
                  <Text size="sm">
                    {new Date(entry.date).toLocaleDateString('en-GB', { 
                      weekday: 'short', 
                      day: 'numeric', 
                      month: 'short' 
                    })}
                  </Text>
                  <Menu shadow="md" width={180}>
                    <Menu.Target>
                      <Badge 
                        variant="light" 
                        size="sm" 
                        color="blue"
                        style={{ cursor: 'pointer' }}
                      >
                        {getCardEmoji(entry.card || 'amex_plat')} {getCardLabel(entry.card || 'amex_plat')}
                      </Badge>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Label>Change Card</Menu.Label>
                      {cardOptions.map(card => (
                        <Menu.Item
                          key={card.value}
                          onClick={() => updateEntryCard(entry.id, card.value)}
                          leftSection={<Text>{card.emoji}</Text>}
                        >
                          {card.label}
                        </Menu.Item>
                      ))}
                    </Menu.Dropdown>
                  </Menu>
                  <Text 
                    fw={600} 
                    size="sm" 
                    c={entry.amount >= 0 ? "dark" : "red"}
                  >
                    {entry.amount >= 0 ? '+' : ''}{formatCurrency(entry.amount)}
                  </Text>
                  {entry.amount < 0 && (
                    <Badge variant="light" size="xs" color="red">
                      Refund
                    </Badge>
                  )}
                </Group>
                <Tooltip label="Remove entry">
                  <ActionIcon
                    size="sm"
                    variant="light"
                    color="red"
                    onClick={() => removeEntry(entry.id)}
                  >
                    <IconTrash size="0.8rem" />
                  </ActionIcon>
                </Tooltip>
              </Group>
            ))}
          </Stack>
        </>
      )}

      {/* Quick Date Jump */}
      <Group justify="center" mt="lg" gap="xs">
        <Button 
          variant="light" 
          size="sm"
          onClick={() => setCurrentDate(new Date())}
        >
          Today
        </Button>
        <Button 
          variant="light" 
          size="sm"
          onClick={() => {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            setCurrentDate(yesterday);
          }}
        >
          Yesterday
        </Button>
        <TextInput
          type="date"
          value={formatDate(currentDate)}
          onChange={(event) => {
            const dateValue = event.target.value;
            if (dateValue) {
              setCurrentDate(new Date(dateValue));
            }
          }}
          size="sm"
          placeholder="Jump to date"
          style={{ width: 140 }}
        />
      </Group>
    </Paper>
  );
}