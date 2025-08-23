import { useState } from 'react';
import { Paper, Text, Group, Stack, Button, Modal } from '@mantine/core';
import { IconQrcode, IconDeviceMobile } from '@tabler/icons-react';
import QRCode from 'react-qr-code';

interface QRCodeGeneratorProps {
  baseUrl?: string;
}

export default function QRCodeGenerator({ baseUrl }: QRCodeGeneratorProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [mobileUrl, setMobileUrl] = useState('');
  const [isGeneratingToken, setIsGeneratingToken] = useState(false);

  // Generate mobile token and URL when modal opens
  const generateMobileUrl = async () => {
    setIsGeneratingToken(true);
    
    try {
      // Generate a mobile token from the desktop session
      const response = await fetch('/api/auth/mobile-token', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      
      if (response.ok) {
        const { mobileToken } = await response.json();
        
        // Generate the base URL
        const getServerUrl = () => {
          if (baseUrl) return baseUrl;
          
          const isDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
          
          if (isDev) {
            return `http://192.168.1.92:5175`;
          } else {
            return `${window.location.protocol}//${window.location.host}`;
          }
        };
        
        const serverUrl = getServerUrl();
        const urlWithToken = `${serverUrl}/mobile-statements?token=${mobileToken}`;
        setMobileUrl(urlWithToken);
      } else {
        console.error('Failed to generate mobile token');
        // Fallback to basic URL without token
        const serverUrl = baseUrl || `http://192.168.1.92:5175`;
        setMobileUrl(`${serverUrl}/mobile-statements`);
      }
    } catch (error) {
      console.error('Error generating mobile token:', error);
      // Fallback to basic URL without token
      const serverUrl = baseUrl || `http://192.168.1.92:5175`;
      setMobileUrl(`${serverUrl}/mobile-statements`);
    } finally {
      setIsGeneratingToken(false);
    }
  };

  const handleShowQR = () => {
    setIsModalOpen(true);
    generateMobileUrl();
  };

  return (
    <>
      <Paper p="md" radius="md" withBorder bg="blue.0">
        <Group justify="space-between" mb="sm">
          <div>
            <Text size="md" fw={600} mb="xs">📱 Mobile Access</Text>
            <Text size="sm" c="dimmed">
              Scan QR code to access mobile bank statement processor
            </Text>
          </div>
          <Button
            leftSection={<IconQrcode size="1rem" />}
            variant="light"
            color="blue"
            onClick={handleShowQR}
            size="sm"
            loading={isGeneratingToken}
          >
            Show QR Code
          </Button>
        </Group>
        
        <Group gap="xs">
          <IconDeviceMobile size="1rem" style={{ color: 'var(--mantine-color-blue-6)' }} />
          <Text size="xs" c="dimmed">
            Use your phone to capture bank statements on-the-go
          </Text>
        </Group>
      </Paper>

      <Modal
        opened={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Mobile Bank Statement Processor"
        size="md"
        centered
      >
        <Stack gap="lg" align="center">
          <div style={{ 
            background: 'white', 
            padding: '16px', 
            borderRadius: '8px',
            boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
          }}>
            <QRCode
              size={200}
              style={{ height: "auto", maxWidth: "100%", width: "100%" }}
              value={mobileUrl}
              viewBox="0 0 256 256"
            />
          </div>
          
          <Stack gap="sm" align="center">
            <Text size="lg" fw={600} ta="center">
              Scan with your phone's camera
            </Text>
            <Text size="sm" c="dimmed" ta="center">
              Or visit: <Text component="span" size="sm" ff="monospace">{mobileUrl}</Text>
            </Text>
          </Stack>

          <Stack gap="xs">
            <Text size="sm" fw={500}>Features:</Text>
            <Text size="sm" c="dimmed">• Upload bank statement photos</Text>
            <Text size="sm" c="dimmed">• Automatic transaction extraction with OCR</Text>
            <Text size="sm" c="dimmed">• Duplicate detection prevents double entries</Text>
            <Text size="sm" c="dimmed">• Live screen recording for real-time processing</Text>
          </Stack>
        </Stack>
      </Modal>
    </>
  );
}