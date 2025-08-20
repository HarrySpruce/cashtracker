import { useState } from 'react';
import { Paper, Title, Text, Progress, Group, Stack, ThemeIcon, Grid, Badge, TextInput, ActionIcon, Modal, Loader } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPigMoney, IconTarget, IconEdit, IconCheck, IconX, IconSettings, IconCloud, IconDeviceFloppy } from '@tabler/icons-react';
import { monzoApi } from '../services/monzoApi';
import type { Pot } from '../types/monzo';

interface PotBreakdownProps {
  pots: Pot[];
}

export default function PotBreakdown({ pots }: PotBreakdownProps) {
  const [customNames, setCustomNames] = useState<Record<string, string>>(() => {
    const saved = localStorage.getItem('custom_pot_names');
    return saved ? JSON.parse(saved) : {};
  });
  const [editingPot, setEditingPot] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [showCustomizeModal, setShowCustomizeModal] = useState(false);
  const [isRenaming, setIsRenaming] = useState<string | null>(null);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP'
    }).format(amount / 100);
  };

  const getDisplayName = (pot: Pot) => {
    return customNames[pot.id] || pot.name;
  };

  const startEditing = (pot: Pot) => {
    setEditingPot(pot.id);
    setEditValue(getDisplayName(pot));
  };

  const saveEdit = async (potId: string) => {
    const newName = editValue.trim() || pots.find(p => p.id === potId)?.name || 'Unnamed Pot';
    setIsRenaming(potId);
    
    try {
      // Try to rename via Monzo API first
      const apiSuccess = await monzoApi.renamePot(potId, newName);
      
      if (apiSuccess) {
        // API rename succeeded - remove from local storage since it's now on server
        const newNames = { ...customNames };
        delete newNames[potId];
        setCustomNames(newNames);
        localStorage.setItem('custom_pot_names', JSON.stringify(newNames));
        
        notifications.show({
          title: 'Pot Renamed Successfully',
          message: `Pot renamed to "${newName}" via Monzo API`,
          color: 'green',
          icon: <IconCloud size="1rem" />,
        });
      } else {
        // API failed - fall back to local storage
        const newNames = { ...customNames, [potId]: newName };
        setCustomNames(newNames);
        localStorage.setItem('custom_pot_names', JSON.stringify(newNames));
        
        notifications.show({
          title: 'Pot Renamed (Locally)',
          message: `Pot renamed to "${newName}" - stored locally (API rename not available)`,
          color: 'yellow',
          icon: <IconDeviceFloppy size="1rem" />,
        });
      }
    } catch (error) {
      console.error('Error renaming pot:', error);
      notifications.show({
        title: 'Rename Failed',
        message: 'Failed to rename pot. Please try again.',
        color: 'red',
      });
    } finally {
      setIsRenaming(null);
      setEditingPot(null);
      setEditValue('');
    }
  };

  const cancelEdit = () => {
    setEditingPot(null);
    setEditValue('');
  };

  const resetName = (potId: string) => {
    const newNames = { ...customNames };
    delete newNames[potId];
    setCustomNames(newNames);
    localStorage.setItem('custom_pot_names', JSON.stringify(newNames));
  };

  const getPotTypeColor = (type: string) => {
    const typeColors: Record<string, string> = {
      default: 'blue',
      isa: 'green',
      flexible_savings: 'teal',
      fixed_savings: 'orange',
      charity: 'red',
      bills: 'violet'
    };
    return typeColors[type] || 'gray';
  };

  const getPotEmoji = (name: string, type: string) => {
    const nameLower = name.toLowerCase();
    if (nameLower.includes('holiday') || nameLower.includes('vacation')) return '✈️';
    if (nameLower.includes('emergency') || nameLower.includes('rainy')) return '🆘';
    if (nameLower.includes('car') || nameLower.includes('vehicle')) return '🚗';
    if (nameLower.includes('house') || nameLower.includes('home')) return '🏠';
    if (nameLower.includes('wedding')) return '💒';
    if (nameLower.includes('baby') || nameLower.includes('child')) return '👶';
    if (type === 'charity') return '❤️';
    if (type === 'isa') return '💰';
    if (type === 'bills') return '📄';
    return '🐷';
  };

  const totalSavings = pots.reduce((sum, pot) => sum + pot.balance, 0);
  const totalGoals = pots.reduce((sum, pot) => sum + (pot.goal_amount || 0), 0);

  if (pots.length === 0) {
    return (
      <Paper p="md" radius="md" shadow="sm" withBorder>
        <Title order={4} mb="md">Savings Pots</Title>
        <Text c="dimmed">No pots found</Text>
      </Paper>
    );
  }

  return (
    <Paper p="md" radius="md" shadow="sm" withBorder>
      <Group justify="space-between" mb="md">
        <Title order={4}>Savings Pots</Title>
        <Group gap="xs">
          <ActionIcon
            variant="light"
            color="gray"
            size="sm"
            onClick={() => setShowCustomizeModal(true)}
          >
            <IconSettings size="0.8rem" />
          </ActionIcon>
          <ThemeIcon color="green" variant="light" size="sm">
            <IconPigMoney size="1rem" />
          </ThemeIcon>
          <Text size="sm" fw={600} c="green">
            {formatCurrency(totalSavings)} total
          </Text>
        </Group>
      </Group>

      <Grid mb="lg">
        <Grid.Col span={12}>
          <Paper p="sm" bg="gray.0" radius="md">
            <Group justify="space-between" mb="xs">
              <Text size="sm" fw={500}>Overall Progress</Text>
              <Text size="sm" c="dimmed">
                {totalGoals > 0 ? `${((totalSavings / totalGoals) * 100).toFixed(1)}%` : 'No goals set'}
              </Text>
            </Group>
            {totalGoals > 0 && (
              <Progress
                value={(totalSavings / totalGoals) * 100}
                color="green"
                size="lg"
                radius="xl"
              />
            )}
          </Paper>
        </Grid.Col>
      </Grid>

      <Stack gap="md">
        {pots.map((pot) => {
          const goalProgress = pot.goal_amount ? (pot.balance / pot.goal_amount) * 100 : 0;
          const isGoalReached = pot.goal_amount && pot.balance >= pot.goal_amount;
          
          return (
            <Paper key={pot.id} p="md" radius="md" withBorder bg={isGoalReached ? 'green.0' : undefined}>
              <Group justify="space-between" mb="sm">
                <Group gap="sm">
                  <Text size="xl">{getPotEmoji(pot.name, pot.type)}</Text>
                  <div style={{ flex: 1 }}>
                    <Group gap="xs" align="center">
                      {editingPot === pot.id ? (
                        <Group gap="xs" style={{ flex: 1 }}>
                          <TextInput
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            size="xs"
                            style={{ flex: 1 }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit(pot.id);
                              if (e.key === 'Escape') cancelEdit();
                            }}
                          />
                          <ActionIcon 
                            size="sm" 
                            color="green" 
                            onClick={() => saveEdit(pot.id)}
                            loading={isRenaming === pot.id}
                          >
                            {isRenaming === pot.id ? (
                              <Loader size="0.7rem" />
                            ) : (
                              <IconCheck size="0.7rem" />
                            )}
                          </ActionIcon>
                          <ActionIcon size="sm" color="red" onClick={cancelEdit}>
                            <IconX size="0.7rem" />
                          </ActionIcon>
                        </Group>
                      ) : (
                        <Group gap="xs" align="center">
                          <Text size="sm" fw={600}>{getDisplayName(pot)}</Text>
                          <ActionIcon
                            size="xs"
                            variant="subtle"
                            color="gray"
                            onClick={() => startEditing(pot)}
                          >
                            <IconEdit size="0.6rem" />
                          </ActionIcon>
                        </Group>
                      )}
                    </Group>
                    <Group gap="xs">
                      <Badge 
                        size="xs" 
                        color={getPotTypeColor(pot.type)}
                        variant="light"
                      >
                        {pot.type.replace('_', ' ').toUpperCase()}
                      </Badge>
                      {pot.round_up && (
                        <Badge size="xs" color="blue" variant="light">
                          ROUND UP
                        </Badge>
                      )}
                      {pot.locked && (
                        <Badge size="xs" color="red" variant="light">
                          LOCKED
                        </Badge>
                      )}
                    </Group>
                  </div>
                </Group>
                
                <div style={{ textAlign: 'right' }}>
                  <Text size="sm" fw={700}>
                    {formatCurrency(pot.balance)}
                  </Text>
                  {pot.goal_amount && (
                    <Text size="xs" c="dimmed">
                      of {formatCurrency(pot.goal_amount)}
                    </Text>
                  )}
                </div>
              </Group>

              {pot.goal_amount && (
                <>
                  <Progress
                    value={goalProgress}
                    color={isGoalReached ? 'green' : getPotTypeColor(pot.type)}
                    size="sm"
                    radius="xl"
                    mb="xs"
                  />
                  <Group justify="space-between">
                    <Text size="xs" c="dimmed">
                      {goalProgress.toFixed(1)}% of goal
                    </Text>
                    {!isGoalReached && (
                      <Text size="xs" c="dimmed">
                        {formatCurrency(pot.goal_amount - pot.balance)} remaining
                      </Text>
                    )}
                    {isGoalReached && (
                      <Group gap={4}>
                        <ThemeIcon color="green" variant="light" size="xs">
                          <IconTarget size="0.6rem" />
                        </ThemeIcon>
                        <Text size="xs" c="green" fw={500}>
                          Goal reached!
                        </Text>
                      </Group>
                    )}
                  </Group>
                </>
              )}
            </Paper>
          );
        })}
      </Stack>

      <Modal
        opened={showCustomizeModal}
        onClose={() => setShowCustomizeModal(false)}
        title="Customize Pot Names"
        size="md"
      >
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            Click on any pot name to customize it. We'll try to rename via Monzo API first, with local storage as fallback.
          </Text>
          
          {pots.map((pot) => (
            <Paper key={pot.id} p="sm" withBorder>
              <Group justify="space-between">
                <Group gap="sm">
                  <Text size="lg">{getPotEmoji(pot.name, pot.type)}</Text>
                  <div>
                    <Text size="sm" fw={500}>
                      {getDisplayName(pot)}
                      {customNames[pot.id] && (
                        <>
                          <Text size="xs" c="dimmed"> (was: {pot.name})</Text>
                          <Badge size="xs" variant="light" color="orange" ml="xs">
                            Local Only
                          </Badge>
                        </>
                      )}
                    </Text>
                    <Text size="xs" c="dimmed">{formatCurrency(pot.balance)}</Text>
                  </div>
                </Group>
                <Group gap="xs">
                  <ActionIcon
                    size="sm"
                    variant="light"
                    color="blue"
                    onClick={() => startEditing(pot)}
                  >
                    <IconEdit size="0.8rem" />
                  </ActionIcon>
                  {customNames[pot.id] && (
                    <ActionIcon
                      size="sm"
                      variant="light"
                      color="gray"
                      onClick={() => resetName(pot.id)}
                      title="Reset to original name"
                    >
                      <IconX size="0.8rem" />
                    </ActionIcon>
                  )}
                </Group>
              </Group>
            </Paper>
          ))}
        </Stack>
      </Modal>
    </Paper>
  );
}