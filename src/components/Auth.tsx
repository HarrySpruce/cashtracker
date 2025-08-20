import { useState, useEffect } from 'react';
import { Container, Paper, Title, Text, TextInput, Button, List, Anchor, Alert, Stack, Group, Tabs, Divider } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconExternalLink, IconInfoCircle, IconShield, IconKey } from '@tabler/icons-react';
import { monzoApi } from '../services/monzoApi';

interface AuthProps {
  onAuthSuccess: () => void;
}

export default function Auth({ onAuthSuccess }: AuthProps) {
  const [accessToken, setAccessToken] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  // WARNING: These values are forced into the frontend for testing per user request.
  // Storing client secrets in frontend code is insecure. See the security note below.
  const [clientId, setClientId] = useState('oauth2client_0000AxN1xfwtfQi3EwsCBu');
  const [clientSecret, setClientSecret] = useState('mnzpub.ftYZe02S34F4m8ZVmUEAsgxFz0cQG+bM60T4HkP9P0cHI9bkoYeUH5k7MXhS3/iKEVWvAaAicbbJ1JevtEBkKQ==');
  const [redirectUri, setRedirectUri] = useState(`http://localhost:5175/api/oauth/callback`);
  const [authTab, setAuthTab] = useState('token');

  const handleTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      // Send the token to the backend to store in session
      const response = await fetch('/api/auth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ access_token: accessToken }),
      });

      if (!response.ok) {
        throw new Error('Failed to store access token');
      }

      // Test if the token works by fetching accounts
      await monzoApi.getAccounts();
      
      notifications.show({
        title: 'Success!',
        message: 'Connected to Monzo successfully',
        color: 'green',
      });
      onAuthSuccess();
    } catch (err) {
      notifications.show({
        title: 'Authentication Failed',
        message: err instanceof Error ? err.message : 'Failed to connect to Monzo',
        color: 'red',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleOAuthStart = () => {
    // Use the backend's secure OAuth start endpoint instead of frontend generation
    window.location.href = '/api/oauth/start';
  };

  // Handle OAuth callback - check for success from backend
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const authSuccess = urlParams.get('auth');
    const error = urlParams.get('error');

    if (error) {
      notifications.show({
        title: 'OAuth Error',
        message: urlParams.get('error_description') || 'OAuth authentication failed',
        color: 'red',
      });
      // Clean up URL
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }

    if (authSuccess === 'success') {
      // Backend handled OAuth successfully, check auth status
      checkAuthStatus();
      // Clean up URL
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const checkAuthStatus = async () => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/status');
      const data = await response.json();
      
      if (data.authenticated) {
        notifications.show({
          title: 'OAuth Success!',
          message: 'Connected to Monzo with full permissions',
          color: 'green',
        });
        onAuthSuccess();
      }
    } catch (err) {
      console.error('Error checking auth status:', err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Container size="xs" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center' }}>
      <Paper shadow="xl" p="xl" radius="lg" style={{ width: '100%' }}>
        <Stack align="center" gap="xl">
          <div style={{ textAlign: 'center' }}>
            <Title order={1} c="orange" mb="xs">MoneyMaxxer 5000</Title>
            <Text c="dimmed">Connect your Monzo account to get started</Text>
          </div>

          <Tabs value={authTab} onChange={(value) => setAuthTab(value || 'token')} style={{ width: '100%' }}>
            <Tabs.List grow>
              <Tabs.Tab value="token" leftSection={<IconKey size="0.9rem" />}>
                Access Token
              </Tabs.Tab>
              <Tabs.Tab value="oauth" leftSection={<IconShield size="0.9rem" />}>
                OAuth (Full Access)
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="token" pt="md">
              <Alert
                icon={<IconInfoCircle size="1rem" />}
                title="Personal Access Token"
                color="blue"
                variant="light"
                mb="md"
              >
                <Text size="sm" mb="xs">
                  Quick setup with limited permissions (read-only for pots).
                </Text>
                <List size="sm">
                  <List.Item>Go to Monzo Developer Console</List.Item>
                  <List.Item>Copy your personal access token</List.Item>
                  <List.Item>Paste it below</List.Item>
                </List>
              </Alert>

              <form onSubmit={handleTokenSubmit}>
                <Stack>
                  <TextInput
                    type="password"
                    label="Access Token"
                    placeholder="Enter your Monzo access token"
                    value={accessToken}
                    onChange={(e) => setAccessToken(e.target.value)}
                    required
                    size="md"
                  />
                  <Button
                    type="submit"
                    disabled={isLoading || !accessToken}
                    loading={isLoading}
                    color="blue"
                    size="md"
                    fullWidth
                  >
                    Connect with Token
                  </Button>
                </Stack>
              </form>
            </Tabs.Panel>

            <Tabs.Panel value="oauth" pt="md">
              <Alert
                icon={<IconShield size="1rem" />}
                title="OAuth Authentication"
                color="green"
                variant="light"
                mb="md"
              >
                <Text size="sm" mb="xs">
                  Full permissions including pot renaming via <Text span fw={600}>pots:write</Text> scope.
                </Text>
                <List size="sm">
                  <List.Item>Create an OAuth client in Monzo Console</List.Item>
                  <List.Item>Set redirect URI to: <Text span fw={500} size="xs">{redirectUri}</Text></List.Item>
                  <List.Item>Enter your client credentials below</List.Item>
                  <List.Item>Complete OAuth flow in Monzo app</List.Item>
                </List>
              </Alert>

              <Stack>
                <Alert
                  icon={<IconInfoCircle size="1rem" />}
                  title="Secure Backend OAuth"
                  color="blue"
                  variant="light"
                  mb="md"
                >
                  <Text size="sm" mb="xs">
                    OAuth credentials are securely stored on the backend. Set these in your Monzo Console:
                  </Text>
                  <List size="sm">
                    <List.Item><Text span fw={500}>Redirect URI:</Text> http://localhost:5175/api/oauth/callback</List.Item>
                    <List.Item><Text span fw={500}>Client ID:</Text> oauth2client_0000AxN1xfwtfQi3EwsCBu</List.Item>
                  </List>
                </Alert>
                
                <Button
                  onClick={handleOAuthStart}
                  disabled={isLoading}
                  loading={isLoading}
                  color="green"
                  size="md"
                  fullWidth
                  leftSection={<IconExternalLink size="1rem" />}
                >
                  Start OAuth Flow
                </Button>
              </Stack>
            </Tabs.Panel>
          </Tabs>

          <Divider mt="xl" />
          
          <Group justify="center" mt="md">
            <Anchor
              href="https://developers.monzo.com/"
              target="_blank"
              rel="noopener noreferrer"
              c="orange"
              size="sm"
            >
              Open Monzo Developer Console
              <IconExternalLink size="0.8rem" style={{ marginLeft: 4 }} />
            </Anchor>
          </Group>
        </Stack>
      </Paper>
    </Container>
  );
}