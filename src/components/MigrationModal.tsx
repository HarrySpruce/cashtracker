import { useState, useEffect } from 'react';
import { Modal, Text, Button, Group, Stack, Alert, Progress, Badge, List } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconCheck, IconDatabase, IconUpload } from '@tabler/icons-react';
import MigrationTool from '../utils/migrationTool';

interface MigrationModalProps {
  opened: boolean;
  onClose: () => void;
}

export default function MigrationModal({ opened, onClose }: MigrationModalProps) {
  const [migrationTool] = useState(() => new MigrationTool());
  const [preview, setPreview] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [migrationResult, setMigrationResult] = useState<any>(null);
  const [currentStep, setCurrentStep] = useState<'preview' | 'migrating' | 'complete'>('preview');

  useEffect(() => {
    if (opened) {
      // Get migration preview when modal opens
      const previewData = migrationTool.getMigrationPreview();
      setPreview(previewData);
      setCurrentStep('preview');
      setMigrationResult(null);
    }
  }, [opened, migrationTool]);

  const handleMigration = async () => {
    setIsLoading(true);
    setCurrentStep('migrating');
    
    try {
      const result = await migrationTool.migrateToBackend();
      setMigrationResult(result);
      setCurrentStep('complete');
      
      if (result.success) {
        notifications.show({
          title: 'Migration Successful',
          message: result.message,
          color: 'green',
          icon: <IconCheck size="1rem" />,
        });
        
        // Optionally clear localStorage after successful migration
        // migrationTool.clearLocalStorage();
      } else {
        notifications.show({
          title: 'Migration Failed',
          message: result.message,
          color: 'red',
          icon: <IconAlertTriangle size="1rem" />,
        });
      }
    } catch (error) {
      console.error('Migration error:', error);
      notifications.show({
        title: 'Migration Error',
        message: 'An unexpected error occurred during migration',
        color: 'red',
        icon: <IconAlertTriangle size="1rem" />,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearLocalStorage = () => {
    migrationTool.clearLocalStorage();
    notifications.show({
      title: 'localStorage Cleared',
      message: 'Local data has been cleared successfully',
      color: 'blue',
    });
    onClose();
  };

  const renderPreview = () => {
    if (!preview) return null;

    if (!preview.hasData) {
      return (
        <Alert
          icon={<IconDatabase size="1rem" />}
          title="No Data Found"
          color="blue"
        >
          No data found in localStorage to migrate. All your data is already in the backend database.
        </Alert>
      );
    }

    return (
      <Stack gap="md">
        <Alert
          icon={<IconAlertTriangle size="1rem" />}
          title="Data Migration Available"
          color="yellow"
        >
          We found data in your browser's localStorage that can be migrated to the backend database for better reliability and persistence.
        </Alert>

        <Text size="sm" fw={600}>Found the following data to migrate:</Text>
        
        <List spacing="xs" size="sm">
          {preview.summary.manualEntries > 0 && (
            <List.Item>
              <Group gap="xs">
                <Badge variant="light" color="blue" size="sm">
                  {preview.summary.manualEntries}
                </Badge>
                <Text size="sm">Manual spending entries</Text>
              </Group>
            </List.Item>
          )}
          
          {preview.summary.hasCreditDebt && (
            <List.Item>
              <Group gap="xs">
                <Badge variant="light" color="orange" size="sm">
                  1
                </Badge>
                <Text size="sm">Credit debt configuration</Text>
              </Group>
            </List.Item>
          )}
          
          {preview.summary.hasAccountBalance && (
            <List.Item>
              <Group gap="xs">
                <Badge variant="light" color="green" size="sm">
                  1
                </Badge>
                <Text size="sm">Main account balance setting</Text>
              </Group>
            </List.Item>
          )}
          
          {preview.summary.salaryIncreases > 0 && (
            <List.Item>
              <Group gap="xs">
                <Badge variant="light" color="purple" size="sm">
                  {preview.summary.salaryIncreases}
                </Badge>
                <Text size="sm">Planned salary increases</Text>
              </Group>
            </List.Item>
          )}
        </List>

        <Text size="xs" c="dimmed">
          After successful migration, your data will be safely stored in the backend database and will persist across devices and browser sessions.
        </Text>
      </Stack>
    );
  };

  const renderMigrating = () => (
    <Stack gap="md" align="center">
      <Progress value={100} animated size="lg" style={{ width: '100%' }} />
      <Text size="lg" fw={600}>Migrating your data...</Text>
      <Text size="sm" c="dimmed">Please wait while we transfer your data to the backend database.</Text>
    </Stack>
  );

  const renderComplete = () => {
    if (!migrationResult) return null;

    const { success, message, migrated } = migrationResult;

    return (
      <Stack gap="md">
        <Alert
          icon={success ? <IconCheck size="1rem" /> : <IconAlertTriangle size="1rem" />}
          title={success ? "Migration Complete!" : "Migration Failed"}
          color={success ? "green" : "red"}
        >
          {message}
        </Alert>

        {success && (
          <>
            <Text size="sm" fw={600}>Migration Summary:</Text>
            <List spacing="xs" size="sm">
              {migrated.manualEntries > 0 && (
                <List.Item>
                  <Group gap="xs">
                    <IconCheck size="1rem" style={{ color: 'var(--mantine-color-green-6)' }} />
                    <Text size="sm">{migrated.manualEntries} manual entries</Text>
                  </Group>
                </List.Item>
              )}
              
              {migrated.creditDebt && (
                <List.Item>
                  <Group gap="xs">
                    <IconCheck size="1rem" style={{ color: 'var(--mantine-color-green-6)' }} />
                    <Text size="sm">Credit debt configuration</Text>
                  </Group>
                </List.Item>
              )}
              
              {migrated.accountBalance && (
                <List.Item>
                  <Group gap="xs">
                    <IconCheck size="1rem" style={{ color: 'var(--mantine-color-green-6)' }} />
                    <Text size="sm">Account balance setting</Text>
                  </Group>
                </List.Item>
              )}
              
              {migrated.salaryIncreases > 0 && (
                <List.Item>
                  <Group gap="xs">
                    <IconCheck size="1rem" style={{ color: 'var(--mantine-color-green-6)' }} />
                    <Text size="sm">{migrated.salaryIncreases} salary increases</Text>
                  </Group>
                </List.Item>
              )}
            </List>

            <Alert
              icon={<IconAlertTriangle size="1rem" />}
              title="Clear localStorage?"
              color="blue"
            >
              <Text size="sm" mb="sm">
                Your data has been successfully migrated to the backend. You can now safely clear the localStorage data to free up browser storage.
              </Text>
              <Button
                size="sm"
                color="blue"
                variant="light"
                onClick={handleClearLocalStorage}
              >
                Clear localStorage
              </Button>
            </Alert>
          </>
        )}
      </Stack>
    );
  };

  const getModalContent = () => {
    switch (currentStep) {
      case 'preview':
        return renderPreview();
      case 'migrating':
        return renderMigrating();
      case 'complete':
        return renderComplete();
      default:
        return null;
    }
  };

  const getActionButtons = () => {
    switch (currentStep) {
      case 'preview':
        return (
          <Group justify="flex-end">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            {preview?.hasData && (
              <Button
                leftSection={<IconUpload size="1rem" />}
                onClick={handleMigration}
                loading={isLoading}
                color="blue"
              >
                Migrate to Backend
              </Button>
            )}
          </Group>
        );
      case 'migrating':
        return null;
      case 'complete':
        return (
          <Group justify="flex-end">
            <Button onClick={onClose}>
              Close
            </Button>
          </Group>
        );
      default:
        return null;
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Data Migration Tool"
      size="md"
      closeOnClickOutside={currentStep !== 'migrating'}
      closeOnEscape={currentStep !== 'migrating'}
    >
      <Stack gap="lg">
        {getModalContent()}
        {getActionButtons()}
      </Stack>
    </Modal>
  );
}