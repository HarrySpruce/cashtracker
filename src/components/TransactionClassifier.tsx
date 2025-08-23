import { useState } from 'react';
import { Paper, Title, Button, Text, Progress, Group, Stack, Alert, Badge } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconRobot, IconAlertCircle } from '@tabler/icons-react';
import { classifyTransaction } from '../utils/transactionClassifier';

interface TransactionClassifierProps {
  onClassificationComplete?: () => void;
}

export default function TransactionClassifier({ onClassificationComplete }: TransactionClassifierProps) {
  const [isClassifying, setIsClassifying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentDescription, setCurrentDescription] = useState('');
  const [classifiedCount, setClassifiedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);

  const classifyManualEntries = async () => {
    try {
      setIsClassifying(true);
      setProgress(0);
      setClassifiedCount(0);
      setTotalCount(0);
      setErrors([]);
      setCurrentDescription('');

      // Fetch all manual entries that need classification
      const response = await fetch('/api/user-data/manual-entries', {
        method: 'GET',
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch manual entries');
      }

      const allEntries = await response.json();
      
      // Filter for manual entries that need classification (no category or category is 'manual_entry'/'general')
      const entriesToClassify = allEntries.filter((entry: any) => 
        entry.description && 
        entry.description.trim() !== '' &&
        (!entry.category || entry.category === 'manual_entry' || entry.category === 'general') &&
        // Only classify entries with meaningful descriptions
        entry.description.length > 3 &&
        // Skip generic manual entry descriptions
        !entry.description.toLowerCase().includes('manual entry (') &&
        // Focus on OCR entries or entries with real merchant names
        (entry.description.includes('[OCR]') || !entry.description.startsWith('Manual Entry'))
      );

      setTotalCount(entriesToClassify.length);

      if (entriesToClassify.length === 0) {
        notifications.show({
          title: 'No Entries to Classify',
          message: 'All manual entries already have categories or lack meaningful descriptions',
          color: 'blue',
        });
        return;
      }

      notifications.show({
        title: 'Starting Classification',
        message: `Found ${entriesToClassify.length} manual entries to classify`,
        color: 'blue',
      });

      let classified = 0;
      const errorsList: string[] = [];

      for (let i = 0; i < entriesToClassify.length; i++) {
        const entry = entriesToClassify[i];
        
        try {
          // Clean up description for classification (remove [OCR] tag)
          const cleanDescription = entry.description.replace(/^\[OCR\]\s*/i, '').trim();
          setCurrentDescription(cleanDescription);
          
          // Classify the transaction
          const category = await classifyTransaction(cleanDescription);
          
          // Update the entry in the database
          console.log(`🔄 Updating ${entry.id} with category: "${category}"`);
          const requestBody = {
            category: category || 'general' // Ensure category is never undefined
          };
          console.log(`📤 Request body:`, JSON.stringify(requestBody));
          console.log(`📤 Request URL: /api/user-data/manual-entries/${entry.id}`);
          
          const updateResponse = await fetch(`/api/user-data/manual-entries/${entry.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
            },
            credentials: 'include',
            body: JSON.stringify(requestBody),
          });
          
          console.log(`📡 Response status: ${updateResponse.status}`);
          console.log(`📡 Response headers:`, Object.fromEntries(updateResponse.headers.entries()));

          if (updateResponse.ok) {
            classified++;
            setClassifiedCount(classified);
            console.log(`✅ Successfully updated ${entry.id}`);
          } else {
            const errorText = await updateResponse.text();
            const errorMsg = `Failed to update ${entry.id}: ${updateResponse.status} - ${errorText}`;
            console.error(errorMsg);
            errorsList.push(errorMsg);
          }
          
        } catch (error) {
          errorsList.push(`Error classifying "${entry.description}": ${error}`);
        }

        // Update progress
        setProgress(((i + 1) / entriesToClassify.length) * 100);
        
        // Small delay to avoid overwhelming the LLM
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      setErrors(errorsList);
      
      notifications.show({
        title: 'Classification Complete',
        message: `Successfully classified ${classified} out of ${entriesToClassify.length} transactions`,
        color: classified === entriesToClassify.length ? 'green' : 'yellow',
      });

      // Notify parent component if provided
      if (onClassificationComplete) {
        onClassificationComplete();
      }

    } catch (error) {
      notifications.show({
        title: 'Classification Failed',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
        color: 'red',
      });
    } finally {
      setIsClassifying(false);
      setCurrentDescription('');
    }
  };

  return (
    <Paper p="md" radius="md" shadow="sm" withBorder>
      <Group justify="space-between" mb="md">
        <Group gap="xs">
          <IconRobot size="1.2rem" color="var(--mantine-color-blue-6)" />
          <Title order={4}>AI Transaction Classifier</Title>
        </Group>
        {totalCount > 0 && (
          <Badge variant="light" color="blue">
            {classifiedCount}/{totalCount} classified
          </Badge>
        )}
      </Group>

      <Text size="sm" c="dimmed" mb="md">
        Automatically categorize manual entries using your local LLM. This will classify transactions 
        that currently have no category or are marked as 'general'.
      </Text>

      {!isClassifying ? (
        <Button
          onClick={classifyManualEntries}
          leftSection={<IconRobot size="1rem" />}
          color="blue"
          size="md"
        >
          Classify Manual Entries
        </Button>
      ) : (
        <Stack gap="md">
          <Stack gap="xs">
            <Group justify="space-between">
              <Text size="sm" fw={500}>Classification Progress</Text>
              <Text size="sm" c="dimmed">{Math.round(progress)}%</Text>
            </Group>
            <Progress 
              value={progress} 
              size="lg" 
              color="blue" 
              animated 
            />
          </Stack>
          
          {currentDescription && (
            <Group gap="xs">
              <Text size="sm" fw={500}>Currently classifying:</Text>
              <Text size="sm" c="dimmed" truncate style={{ maxWidth: 400 }}>
                "{currentDescription}"
              </Text>
            </Group>
          )}
          
          <Button 
            variant="light" 
            color="gray" 
            disabled 
            loading
          >
            Classifying... {classifiedCount}/{totalCount}
          </Button>
        </Stack>
      )}

      {errors.length > 0 && (
        <Alert 
          icon={<IconAlertCircle size="1rem" />} 
          title="Classification Errors" 
          color="yellow" 
          mt="md"
        >
          <Text size="sm" mb="xs">{errors.length} errors occurred during classification:</Text>
          <Stack gap={2}>
            {errors.slice(0, 5).map((error, index) => (
              <Text key={index} size="xs" c="dimmed">• {error}</Text>
            ))}
            {errors.length > 5 && (
              <Text size="xs" c="dimmed">... and {errors.length - 5} more</Text>
            )}
          </Stack>
        </Alert>
      )}
    </Paper>
  );
}