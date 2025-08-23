import { useState, useCallback, useEffect } from 'react';
import {
  Container,
  Title,
  Text,
  Button,
  Group,
  Stack,
  Card,
  Badge,
  Alert,
  Progress,
  FileInput,
  Tabs,
  List,
  Paper,
  Select,
  ScrollArea
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconCamera,
  IconUpload,
  IconCheck,
  IconAlertTriangle,
  IconVideo,
  IconScan
} from '@tabler/icons-react';
import { createWorker } from 'tesseract.js';

interface ExtractedTransaction {
  id: string;
  date: string;
  description: string;
  amount: number;
  confidence: number;
  isDuplicate?: boolean;
  existingId?: string; // ID of existing transaction this reconciles with
  isReconciliation?: boolean; // Whether this updates an existing transaction
}

interface ProcessingResult {
  success: boolean;
  transactions: ExtractedTransaction[];
  duplicatesFound: number;
  newTransactions: number;
}

export default function MobileStatements() {
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<ProcessingResult | null>(null);
  const [transactionStates, setTransactionStates] = useState<{[key: string]: 'pending' | 'approved' | 'rejected' | 'saved'}>({});
  const [selectedCard, setSelectedCard] = useState<string>('all');
  const [availableCards, setAvailableCards] = useState<string[]>([]);
  const [, setSelectedFiles] = useState<File[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [continuousCaptureActive, setContinuousCaptureActive] = useState(false);
  const [capturedImages, setCapturedImages] = useState<File[]>([]);
  const [debugMessages, setDebugMessages] = useState<string[]>([]);
  const [showDebugLog, setShowDebugLog] = useState(false);
  const [currentStep, setCurrentStep] = useState<string>('');

  // Helper to add debug messages visible in UI
  const addDebugMessage = useCallback((message: string) => {
    console.log(message);
    setDebugMessages(prev => [...prev.slice(-4), message]); // Keep last 5 messages
    setCurrentStep(message);
  }, []);

  // Card display name mapping
  const getCardDisplayName = useCallback((cardCode: string) => {
    const cardNames: { [key: string]: string } = {
      'amex_plat': 'American Express Platinum',
      'amex_ba': 'American Express BA',
      'amex_gold': 'American Express Gold',
      'barclays': 'Barclays',
      'barclays_premier': 'Barclays Premier',
      'tesco_bank': 'Tesco Bank',
      'nationwide': 'Nationwide',
      'monzo': 'Monzo',
      'hsbc': 'HSBC',
      'halifax': 'Halifax',
      'lloyds': 'Lloyds',
      'santander': 'Santander',
      'natwest': 'NatWest',
      'rbs': 'RBS',
      'manual': 'Manual Entries',
      'cash': 'Cash',
      'other': 'Other'
    };
    return cardNames[cardCode] || cardCode;
  }, []);

  // Fetch available cards from manual entries
  const fetchAvailableCards = useCallback(async () => {
    try {
      const response = await fetch('/api/user-data/manual-entries');
      if (response.ok) {
        const transactions = await response.json();
        const uniqueCards = [...new Set(transactions.map((t: any) => t.card).filter((card: string) => card && card.trim()))] as string[];
        setAvailableCards(uniqueCards.sort());
        addDebugMessage(`Found ${uniqueCards.length} unique cards: ${uniqueCards.join(', ')}`);
        
        // Debug: Show sample transactions for understanding data structure
        if (transactions.length > 0) {
          const sampleTx = transactions[0];
          addDebugMessage(`Sample transaction: ${JSON.stringify({ date: sampleTx.date, amount: sampleTx.amount, card: sampleTx.card, description: sampleTx.description?.substring(0, 30) })}`);
        }
      }
    } catch (error) {
      console.warn('Failed to fetch cards:', error);
      addDebugMessage('Failed to load card list');
    }
  }, [addDebugMessage]);

  // Load available cards on component mount
  useEffect(() => {
    fetchAvailableCards();
  }, [fetchAvailableCards]);

  // OCR Processing using Tesseract.js
  const processImageWithOCR = useCallback(async (imageFile: File): Promise<string> => {
    addDebugMessage(`Starting OCR for ${imageFile.name} (${Math.round(imageFile.size/1024)}KB)`);
    
    try {
      const worker = await createWorker('eng');
      addDebugMessage('Tesseract worker created, processing...');
      
      setProgress(30);
      const { data: { text } } = await worker.recognize(imageFile);
      addDebugMessage(`OCR completed. Extracted ${text.length} characters`);
      
      setProgress(60);
      await worker.terminate();
      
      return text;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      addDebugMessage(`❌ OCR failed: ${errorMsg}`);
      notifications.show({
        title: 'OCR Processing Failed',
        message: `Failed to process ${imageFile.name}: ${errorMsg}`,
        color: 'red',
      });
      throw error;
    }
  }, [addDebugMessage]);

  // Extract transactions from OCR text
  const extractTransactionsFromText = useCallback((text: string): ExtractedTransaction[] => {
    const lines = text.split('\n').filter(line => line.trim());
    addDebugMessage(`Analyzing ${lines.length} text lines for transactions`);
    
    const transactions: ExtractedTransaction[] = [];
    
    // SPECIAL HANDLING FOR AMEX FORMAT: Date on separate line above transaction
    // Look for pattern: "DD MMM" on one line, then transaction with amount on next line(s)
    let currentDateStr: string | null = null;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      
      // Check if this line is a date in "DD MMM" format
      const dateMatch = line.match(/^(\d{1,2})\s+([A-Za-z]{3})$/);
      if (dateMatch) {
        const [, dayStr, monthStr] = dateMatch;
        const day = parseInt(dayStr);
        const monthName = monthStr.toLowerCase();
        
        const monthMap: { [key: string]: number } = {
          jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
          jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
        };
        const month = monthMap[monthName];
        if (month !== undefined) {
          const currentYear = new Date().getFullYear();
          // Build ISO date string directly without Date object to avoid timezone issues
          currentDateStr = `${currentYear}-${(month + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
          addDebugMessage(`📅 Date extracted: "${line}" -> ${currentDateStr}`);
          continue;
        }
      }
      
      // Check if this line contains a transaction with amount
      const amountMatch = line.match(/(.+?)\s+£(\d{1,4}(?:\.\d{2})?)$/);
      if (amountMatch && currentDateStr) {
        const [, description, amountStr] = amountMatch;
        const amount = parseFloat(amountStr);
        
        if (!isNaN(amount) && description.trim().length > 3) {
          const transaction = {
            id: `extracted_${Date.now()}_${Math.random().toString(36).substr(2, 9)}_${transactions.length}`,
            date: currentDateStr,
            description: description.trim(),
            amount: -amount, // Amex statements typically show debits as positive
            confidence: 0.9
          };
          
          transactions.push(transaction);
          addDebugMessage(`✅ Extracted: ${transaction.date} | ${transaction.description} | £${Math.abs(transaction.amount)}`);
        }
      }
    }
    
    // If we found transactions using Amex format, return them
    if (transactions.length > 0) {
      addDebugMessage(`🎯 Successfully extracted ${transactions.length} transactions using Amex format`);
      return transactions;
    }
    
    // Fallback to original logic for other bank formats
    addDebugMessage(`📝 Amex format didn't work, trying standard patterns...`);
    
    // First, try to process the full text with newlines converted to spaces
    // This helps catch multi-line transactions like "8 aug\n\nPAYPAL *GITHUB OMC £11.26"
    const fullText = text.replace(/\n\s*\n/g, ' ').replace(/\n/g, ' ');
    addDebugMessage(`Full text (normalized): "${fullText.substring(0, 100)}${fullText.length > 100 ? '...' : ''}"`);
    
    // Enhanced patterns for various bank statement formats - improved to avoid capturing transaction IDs as amounts
    const transactionPatterns = [
      // Pattern: DD/MM/YY Description £Amount (amount must be preceded by £ symbol)
      /(\d{1,2}\/\d{1,2}\/(?:\d{2}|\d{4}))\s+(.+?)\s+£(\d{1,4}(?:\.\d{2})?)/gi,
      // Pattern: DD MMM YYYY Description £Amount
      /(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})\s+(.+?)\s+£(\d{1,4}(?:\.\d{2})?)/gi,
      // Pattern: DD MMM Description £Amount - for formats like "8 aug PAYPAL *GITHUB £11.26"
      /(\d{1,2}\s+[A-Za-z]{3})\s+(.+?)\s+£(\d{1,4}(?:\.\d{2})?)/gi,
      // Pattern: YYYY-MM-DD Description £Amount
      /(\d{4}-\d{2}-\d{2})\s+(.+?)\s+£(\d{1,4}(?:\.\d{2})?)/gi,
      // Pattern: DD-MM-YY Description £Amount
      /(\d{1,2}[-\.]\d{1,2}[-\.](?:\d{2}|\d{4}))\s+(.+?)\s+£(\d{1,4}(?:\.\d{2})?)/gi,
      // Pattern: Description ending with £Amount (simple format)
      /(.+?)\s+£(\d{1,4}(?:\.\d{2})?)/gi,
      // Pattern: £Amount at the very end of line
      /(.+?)\s*£(\d{1,4}(?:\.\d{2})?)$/gim
    ];

    // Process full text first (for multi-line transactions)
    for (const pattern of transactionPatterns) {
      const matches = [...fullText.matchAll(pattern)];
      
      for (const match of matches) {
        if (match.length >= 3) {
          let dateStr: string, description: string, amountStr: string;
          
          // Handle different pattern structures
          if (match.length === 3) {
            // Simple pattern: description, amount (no date - use today)
            [, description, amountStr] = match;
            dateStr = new Date().toISOString().split('T')[0]; // Use today's date
          } else if (match.length >= 4) {
            // Standard pattern: date, description, amount
            [, dateStr, description, amountStr] = match;
          } else {
            continue; // Skip if not enough groups
          }
          
          // Parse date
          let date: Date = new Date(); // Initialize with default value
          try {
            // Handle already formatted date string (from simple pattern)
            if (dateStr.includes('T') || dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
              date = new Date(dateStr);
            }
            // Try different date formats
            else if (dateStr.includes('/')) {
              const parts = dateStr.split('/');
              let day: number, month: number, year: number;
              
              if (parts.length === 3) {
                [day, month, year] = parts.map(p => parseInt(p));
                // Handle 2-digit years
                if (year < 100) {
                  year = year > 50 ? 1900 + year : 2000 + year;
                }
                date = new Date(year, month - 1, day);
              }
            } else if (dateStr.includes('-') || dateStr.includes('.')) {
              const separator = dateStr.includes('-') ? '-' : '.';
              const parts = dateStr.split(separator);
              let day: number, month: number, year: number;
              
              if (parts.length === 3) {
                [day, month, year] = parts.map(p => parseInt(p));
                // Handle 2-digit years
                if (year < 100) {
                  year = year > 50 ? 1900 + year : 2000 + year;
                }
                date = new Date(year, month - 1, day);
              }
            }
            // Handle "DD MMM" format (day month without year)
            else if (dateStr.match(/^\d{1,2}\s+[A-Za-z]{3}$/)) {
              const parts = dateStr.split(/\s+/);
              if (parts.length === 2) {
                const day = parseInt(parts[0]);
                const monthName = parts[1].toLowerCase();
                const monthMap: { [key: string]: number } = {
                  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
                  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
                };
                const month = monthMap[monthName];
                if (month !== undefined) {
                  // Use current year
                  const currentYear = new Date().getFullYear();
                  date = new Date(currentYear, month, day);
                }
              }
            } else {
              date = new Date(dateStr);
            }
            
            if (isNaN(date.getTime())) continue;
          } catch {
            continue;
          }

          // Parse amount
          const amount = parseFloat(amountStr);
          if (isNaN(amount)) continue;

          // Calculate confidence based on pattern match quality
          const confidence = Math.min(
            0.9,
            0.5 + (description.length > 10 ? 0.2 : 0) + (amount > 0 ? 0.2 : 0)
          );

          // Avoid duplicate extractions - check if we already have this exact transaction
          const isDuplicateExtraction = transactions.some(existing => 
            existing.date === date.toISOString().split('T')[0] && 
            Math.abs(existing.amount - amount) < 0.01 && 
            existing.description.toLowerCase().includes(description.toLowerCase().substring(0, 10))
          );
          
          if (!isDuplicateExtraction) {
            transactions.push({
              id: `extracted_${Date.now()}_${Math.random().toString(36).substr(2, 9)}_${transactions.length}`,
              date: date.toISOString().split('T')[0],
              description: description.trim(),
              amount: fullText.includes('CR') || fullText.includes('+') ? amount : -amount,
              confidence
            });
          }
        }
      }
    }

    // Then process individual lines (in case some patterns work better line-by-line)
    for (const line of lines) {
      for (const pattern of transactionPatterns) {
        const matches = [...line.matchAll(pattern)];
        
        for (const match of matches) {
          if (match.length >= 3) {
            let dateStr: string, description: string, amountStr: string;
            
            // Handle different pattern structures
            if (match.length === 3) {
              // Simple pattern: description, amount (no date - use today)
              [, description, amountStr] = match;
              dateStr = new Date().toISOString().split('T')[0]; // Use today's date
            } else if (match.length >= 4) {
              // Standard pattern: date, description, amount
              [, dateStr, description, amountStr] = match;
            } else {
              continue; // Skip if not enough groups
            }
            
            // Parse date
            let date: Date = new Date(); // Initialize with default value
            try {
              // Handle already formatted date string (from simple pattern)
              if (dateStr.includes('T') || dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
                date = new Date(dateStr);
              }
              // Try different date formats
              else if (dateStr.includes('/')) {
                const parts = dateStr.split('/');
                let day: number, month: number, year: number;
                
                if (parts.length === 3) {
                  [day, month, year] = parts.map(p => parseInt(p));
                  // Handle 2-digit years
                  if (year < 100) {
                    year = year > 50 ? 1900 + year : 2000 + year;
                  }
                  date = new Date(year, month - 1, day);
                }
              } else if (dateStr.includes('-') || dateStr.includes('.')) {
                const separator = dateStr.includes('-') ? '-' : '.';
                const parts = dateStr.split(separator);
                let day: number, month: number, year: number;
                
                if (parts.length === 3) {
                  [day, month, year] = parts.map(p => parseInt(p));
                  // Handle 2-digit years
                  if (year < 100) {
                    year = year > 50 ? 1900 + year : 2000 + year;
                  }
                  date = new Date(year, month - 1, day);
                }
              }
              // Handle "DD MMM" format (day month without year)
              else if (dateStr.match(/^\d{1,2}\s+[A-Za-z]{3}$/)) {
                const parts = dateStr.split(/\s+/);
                if (parts.length === 2) {
                  const day = parseInt(parts[0]);
                  const monthName = parts[1].toLowerCase();
                  const monthMap: { [key: string]: number } = {
                    jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
                    jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
                  };
                  const month = monthMap[monthName];
                  if (month !== undefined) {
                    // Use current year
                    const currentYear = new Date().getFullYear();
                    date = new Date(currentYear, month, day);
                  }
                }
              } else {
                date = new Date(dateStr);
              }
              
              if (isNaN(date.getTime())) continue;
            } catch {
              continue;
            }

            // Parse amount
            const amount = parseFloat(amountStr);
            if (isNaN(amount)) continue;

            // Calculate confidence based on pattern match quality
            const confidence = Math.min(
              0.9,
              0.5 + (description.length > 10 ? 0.2 : 0) + (amount > 0 ? 0.2 : 0)
            );

            // Avoid duplicate extractions - check if we already have this exact transaction
            const isDuplicateExtraction = transactions.some(existing => 
              existing.date === date.toISOString().split('T')[0] && 
              Math.abs(existing.amount - amount) < 0.01 && 
              existing.description.toLowerCase().includes(description.toLowerCase().substring(0, 10))
            );
            
            if (!isDuplicateExtraction) {
              transactions.push({
                id: `extracted_${Date.now()}_${Math.random().toString(36).substr(2, 9)}_${transactions.length}`,
                date: date.toISOString().split('T')[0],
                description: description.trim(),
                amount: line.includes('CR') || line.includes('+') ? amount : -amount,
                confidence
              });
            }
          }
        }
      }
    }

    if (transactions.length > 0) {
      addDebugMessage(`✅ Found ${transactions.length} transactions`);
      // Show first few transactions for debugging
      transactions.slice(0, 3).forEach((t, i) => {
        addDebugMessage(`${i + 1}. ${t.date} - ${t.description.substring(0, 30)}... £${Math.abs(t.amount)}`);
      });
    } else {
      // Show the actual extracted text for debugging
      addDebugMessage(`❌ No transactions found. Text sample (first 200 chars):`);
      addDebugMessage(`"${text.substring(0, 200)}${text.length > 200 ? '...' : ''}"`);
      
      // Show line analysis for debugging
      addDebugMessage(`Lines found: ${lines.length}`);
      lines.slice(0, 5).forEach((line, i) => {
        if (line.trim()) {
          addDebugMessage(`Line ${i + 1}: "${line.trim()}"`);
        }
      });
    }

    return transactions;
  }, [addDebugMessage]);

  // Check for duplicates and reconciliation opportunities
  const checkForDuplicates = useCallback(async (newTransactions: ExtractedTransaction[]): Promise<ExtractedTransaction[]> => {
    try {
      // Get existing transactions from backend
      const response = await fetch('/api/user-data/manual-entries');
      if (!response.ok) {
        throw new Error('Failed to fetch existing transactions');
      }
      
      let allTransactions = await response.json();
      
      // Debug: Show ALL £2.90 transactions before filtering
      const tflTransactions = allTransactions.filter((t: any) => Math.abs(t.amount) === 2.9);
      if (tflTransactions.length > 0) {
        addDebugMessage(`📋 ALL £2.90 transactions in database (${tflTransactions.length} total):`);
        tflTransactions.forEach((t: any, i: number) => {
          addDebugMessage(`    ${i+1}. Date: "${t.date}", Desc: "${t.description}", Card: ${t.card}, Amount: ${t.amount}`);
        });
      }
      
      let existingTransactions = allTransactions;
      
      // Filter by selected card if not 'all'
      if (selectedCard !== 'all') {
        existingTransactions = existingTransactions.filter((t: any) => t.card === selectedCard);
        addDebugMessage(`Filtering to ${selectedCard} card: ${existingTransactions.length} transactions`);
      } else {
        addDebugMessage(`Checking against all ${existingTransactions.length} existing transactions`);
      }
      
      
      // Process each new transaction for duplicates/reconciliation
      return newTransactions.map(transaction => {
        const matchingTransaction = existingTransactions.find((existing: any) => {
          const dateMatch = existing.date === transaction.date;
          
          // Convert amounts to same format for comparison (both in pounds, ignore signs)
          const existingAmountPounds = Math.abs(existing.amount);
          const transactionAmountPounds = Math.abs(transaction.amount);
          
          // Round to 2 decimal places to avoid floating point precision issues
          const existingRounded = Math.round(existingAmountPounds * 100) / 100;
          const transactionRounded = Math.round(transactionAmountPounds * 100) / 100;
          
          // Match amounts regardless of sign (debit/credit difference)
          const amountMatch = Math.abs(existingRounded - transactionRounded) < 0.02; // 2p tolerance
          
          
          
          // Only log matches that will be processed
          if (dateMatch && amountMatch) {
            addDebugMessage(`🎯 Match found: ${existing.date} "${existing.description}" £${existingRounded}`);
          }
          
          // For reconciliation, we only need date + amount match (description will be updated)
          return dateMatch && amountMatch;
        });
        
        if (matchingTransaction) {
          addDebugMessage(`🎯 Found matching transaction with ID: "${matchingTransaction.id}"`);
          addDebugMessage(`   - Date: ${matchingTransaction.date}, Amount: £${Math.abs(matchingTransaction.amount)}`);
          addDebugMessage(`   - Description: "${matchingTransaction.description}"`);
          
          // Since we found a date+amount match, this should ALWAYS be reconciliation
          const existingDesc = matchingTransaction.description.toLowerCase().replace(/^\[ocr\]\s*/, '');
          const newDesc = transaction.description.toLowerCase().replace(/^\[ocr\]\s*/, '');
          
          addDebugMessage(`  📝 Description comparison: "${existingDesc}" vs "${newDesc}"`);
          
          // Check if this is a manual entry (should always be reconciled with OCR data)
          const isManualEntry = existingDesc.includes('manual entry');
          const hasOCR = matchingTransaction.description.toLowerCase().includes('[ocr]');
          
          // For true duplicates, we need DATE + AMOUNT + DESCRIPTION to all match exactly
          // Just having the same description is not enough (multiple TFL transactions can exist on different dates)
          const isExactDuplicate = (
            matchingTransaction.date === transaction.date &&
            Math.abs(matchingTransaction.amount - transaction.amount) < 0.01 &&
            existingDesc === newDesc &&
            hasOCR // Already has OCR data
          );
          
          
          // Manual entries should ALWAYS be reconciled with OCR data
          if (isManualEntry) {
            addDebugMessage(`🔄 Reconciling manual entry: "${transaction.description}"`);
            return { 
              ...transaction, 
              isDuplicate: false, 
              isReconciliation: true, 
              existingId: matchingTransaction.id 
            };
          }
          // Only treat as duplicate if it's an EXACT duplicate (date+amount+description+already has OCR)
          else if (isExactDuplicate) {
            addDebugMessage(`❌ Duplicate found - ignoring`);
            return { ...transaction, isDuplicate: true };
          } else {
            // Regular reconciliation for date+amount match (different description or no OCR yet)
            addDebugMessage(`🔄 Reconciling: "${transaction.description}"`);
            return { 
              ...transaction, 
              isDuplicate: false, 
              isReconciliation: true, 
              existingId: matchingTransaction.id 
            };
          }
        } else {
          return { ...transaction, isDuplicate: false, isReconciliation: false };
        }
        
      });
    } catch (error) {
      console.warn('Failed to check for duplicates:', error);
      addDebugMessage(`❌ Duplicate check failed: ${error}`);
      return newTransactions;
    }
  }, [addDebugMessage, selectedCard]);

  // Save confirmed transactions to backend
  const saveConfirmedTransactions = useCallback(async (transactions: ExtractedTransaction[]): Promise<number> => {
    let savedCount = 0;
    
    for (const transaction of transactions) {
      // ABSOLUTELY DO NOT SAVE DUPLICATES
      if (transaction.isDuplicate) {
        addDebugMessage(`🚫 SKIPPING DUPLICATE: "${transaction.description}" - will not be saved`);
        continue;
      }
      
      try {
        if (transaction.isReconciliation && transaction.existingId) {
          // RECONCILIATION: Update existing transaction description only
          addDebugMessage(`🔄 RECONCILING: Updating transaction ${transaction.existingId} description`);
          addDebugMessage(`  📝 Request details:`);
          addDebugMessage(`    - URL: /api/user-data/manual-entries/${transaction.existingId}`);
          addDebugMessage(`    - Method: PUT`);
          addDebugMessage(`    - New description: "[OCR] ${transaction.description}"`);
          
          const newDescription = `[OCR] ${transaction.description}`;
          const requestBody = {
            description: newDescription
          };
          addDebugMessage(`    - Body JSON: ${JSON.stringify(requestBody)}`);
          addDebugMessage(`    - Description being sent: "${newDescription}"`);
          addDebugMessage(`    - Original transaction description: "${transaction.description}"`);
          addDebugMessage(`    - Target entry ID: ${transaction.existingId}`);
          
          const response = await fetch(`/api/user-data/manual-entries/${transaction.existingId}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestBody),
          });
          
          addDebugMessage(`  📡 Response status: ${response.status} ${response.statusText}`);
          
          if (response.ok) {
            const responseData = await response.text();
            addDebugMessage(`  📥 Response: ${responseData}`);
            savedCount++;
            addDebugMessage(`✅ Database updated: ID ${transaction.existingId} -> "[OCR] ${transaction.description}"`);
            
            // IMPORTANT: Verify the update actually worked by fetching the updated entry
            try {
              const verifyResponse = await fetch(`/api/user-data/manual-entries`, {
                method: 'GET',
                credentials: 'include',
              });
              
              if (verifyResponse.ok) {
                const allEntries = await verifyResponse.json();
                const updatedEntry = allEntries.find((e: any) => e.id === transaction.existingId);
                if (updatedEntry) {
                  addDebugMessage(`🔍 Verification: Entry ${transaction.existingId} now has description: "${updatedEntry.description}"`);
                } else {
                  addDebugMessage(`⚠️ Verification: Entry ${transaction.existingId} not found in database!`);
                }
              }
            } catch (verifyError) {
              addDebugMessage(`❌ Verification failed: ${verifyError}`);
            }
          } else {
            const errorText = await response.text();
            addDebugMessage(`❌ RECONCILIATION FAILED: ${transaction.existingId} - Status: ${response.status}, Error: ${errorText}`);
          }
        } else if (!transaction.isReconciliation) {
          // NEW TRANSACTION: Only create if it's genuinely new (not reconciliation, not duplicate)
          addDebugMessage(`➕ CREATING NEW: "${transaction.description}"`);
          
          const response = await fetch('/api/user-data/manual-entries', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              id: transaction.id,
              date: transaction.date,
              amount: Math.abs(transaction.amount),
              card: 'extracted',
              description: `[OCR] ${transaction.description}`,
            }),
          });
          
          if (response.ok) {
            savedCount++;
            addDebugMessage(`✅ CREATED: "${transaction.description}"`);
          } else {
            const errorText = await response.text();
            addDebugMessage(`❌ CREATE FAILED: "${transaction.description}" - ${errorText}`);
          }
        } else {
          addDebugMessage(`⚠️ UNEXPECTED STATE: Transaction is reconciliation but missing existingId`);
        }
      } catch (error) {
        console.error('Failed to save transaction:', error);
        addDebugMessage(`❌ SAVE ERROR: ${error}`);
      }
    }
    
    addDebugMessage(`📊 SUMMARY: ${savedCount} transactions processed`);
    return savedCount;
  }, [addDebugMessage]);

  // Process uploaded images
  const processImages = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    
    setIsProcessing(true);
    setProgress(0);
    setResults(null);
    setDebugMessages([]);
    setTransactionStates({}); // Reset transaction states
    addDebugMessage(`🔄 Processing ${files.length} file(s)`);

    try {
      let allTransactions: ExtractedTransaction[] = [];
      
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        addDebugMessage(`📁 File ${i + 1}/${files.length}: ${file.name}`);
        
        setProgress((i / files.length) * 30);
        
        // Process image with OCR
        const ocrText = await processImageWithOCR(file);
        
        // Extract transactions
        const transactions = extractTransactionsFromText(ocrText);
        
        allTransactions.push(...transactions);
        
        setProgress(30 + ((i + 1) / files.length) * 30);
      }

      // Check for duplicates
      setProgress(70);
      addDebugMessage('🔍 Checking for duplicates...');
      const transactionsWithDuplicates = await checkForDuplicates(allTransactions);
      
      // Show results for user review (don't auto-save)
      setProgress(90);
      
      const duplicatesFound = transactionsWithDuplicates.filter(t => t.isDuplicate).length;
      
      const newTransactions = transactionsWithDuplicates.filter(t => !t.isDuplicate).length;
      const reconciliations = transactionsWithDuplicates.filter(t => t.isReconciliation).length;
      
      setResults({
        success: true,
        transactions: transactionsWithDuplicates,
        duplicatesFound,
        newTransactions
      });
      
      // AUTO-RECONCILIATION: Automatically save reconciliation transactions
      const reconciliationTransactions = transactionsWithDuplicates.filter(t => t.isReconciliation && !t.isDuplicate);
      
      if (reconciliationTransactions.length > 0) {
        addDebugMessage(`🔄 Auto-reconciling ${reconciliationTransactions.length} transaction(s)...`);
        
        try {
          const savedCount = await saveConfirmedTransactions(reconciliationTransactions);
          
          if (savedCount > 0) {
            addDebugMessage(`✅ Auto-reconciled ${savedCount} transaction(s) successfully`);
            
            // Update transaction states to show they're saved
            const autoSavedStates: {[key: string]: 'saved'} = {};
            reconciliationTransactions.forEach(t => {
              autoSavedStates[t.id] = 'saved';
            });
            setTransactionStates(prev => ({ ...prev, ...autoSavedStates }));
            
            notifications.show({
              title: 'Auto-Reconciliation Complete',
              message: `Automatically updated ${savedCount} existing transaction(s) with OCR data`,
              color: 'green',
              icon: <IconCheck size={16} />,
            });
            
            // Backend database is updated - PC dashboard needs to refresh from SQL
            addDebugMessage(`✅ Backend database updated. PC dashboard will show changes on next refresh.`);
            
          } else {
            addDebugMessage(`⚠️ Auto-reconciliation returned 0 saved count - no transactions were actually updated`);
          }
        } catch (error) {
          addDebugMessage(`❌ Auto-reconciliation failed: ${error}`);
          // Don't show error notification, just log it - user can still manually save
        }
      }
      
      setProgress(100);
      addDebugMessage(`✅ Found ${newTransactions - reconciliations} new, ${reconciliations} updates, ${duplicatesFound} duplicates`);
      
      notifications.show({
        title: 'Processing Complete',
        message: `Found ${newTransactions - reconciliations} new transactions and ${reconciliations} updates. Review and confirm below.`,
        color: 'blue',
        icon: <IconCheck size={16} />,
      });
      
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error occurred';
      addDebugMessage(`❌ Processing failed: ${errorMsg}`);
      
      notifications.show({
        title: 'Processing Failed',
        message: errorMsg,
        color: 'red',
        icon: <IconAlertTriangle size={16} />,
      });
      
      setResults({
        success: false,
        transactions: [],
        duplicatesFound: 0,
        newTransactions: 0
      });
    } finally {
      setIsProcessing(false);
      setProgress(0);
    }
  }, [processImageWithOCR, extractTransactionsFromText, checkForDuplicates, addDebugMessage]);

  // Handle file selection
  const handleFileSelect = useCallback((files: File[] | null) => {
    if (files && files.length > 0) {
      setSelectedFiles(files);
      processImages(files);
    }
  }, [processImages]);

  // Check if device supports screen recording (desktop only)
  const supportsScreenRecording = useCallback(() => {
    const isDesktop = !(/iPhone|iPad|iPod|Android/i.test(navigator.userAgent));
    return isDesktop && !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  }, []);

  // Check if device supports iOS-style continuous capture
  const supportsContinuousCapture = useCallback(() => {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent);
  }, []);

  // Start screen recording (iOS Safari and desktop)
  const startScreenRecording = useCallback(async () => {
    setDebugMessages([]);
    addDebugMessage('🎥 Starting screen recording...');
    
    try {
      if (!supportsScreenRecording()) {
        addDebugMessage('❌ Screen recording not supported');
        notifications.show({
          title: 'Screen Recording Not Supported',
          message: 'Your browser does not support screen recording. Please use screenshot upload instead.',
          color: 'orange',
        });
        return;
      }
      
      addDebugMessage('📱 Requesting screen capture permission...');
      
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true, // Simplified - just request video
        audio: false // Don't need audio for transaction detection
      });
      
      addDebugMessage('✅ Screen recording permission granted');
      
      setIsRecording(true);
      
      // Set up stream end handler
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        console.log('Screen recording ended by user');
        setIsRecording(false);
        notifications.show({
          title: 'Recording Stopped',
          message: 'Screen recording was stopped. Processing any captured data...',
          color: 'blue',
        });
      });
      
      // iOS Safari specific setup
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
      const recordingDuration = isIOS ? 60000 : 30000; // iOS can handle longer recordings
      
      notifications.show({
        title: 'Recording Started',
        message: isIOS ? 
          'Open your banking app and scroll through transactions. Recording will auto-stop in 60 seconds.' :
          'Scroll through your banking app - transactions will be detected automatically',
        color: 'green',
        autoClose: isIOS ? 8000 : 5000,
      });
      
      // Process video frames for OCR (simplified implementation)
      // TODO: Implement actual frame capture and OCR processing
      
      // Auto-stop recording after timeout
      setTimeout(() => {
        if (stream.active) {
          stream.getTracks().forEach(track => track.stop());
          setIsRecording(false);
          
          notifications.show({
            title: 'Recording Complete',
            message: 'Processing captured transactions...',
            color: 'blue',
          });
        }
      }, recordingDuration);
      
    } catch (error: any) {
      console.error('Failed to start recording:', error);
      setIsRecording(false);
      
      // Provide specific error messages
      let errorMessage = 'Could not access screen recording';
      
      if (error.name === 'NotAllowedError') {
        errorMessage = 'Screen recording permission denied. Please allow screen recording and try again.';
      } else if (error.name === 'NotSupportedError') {
        errorMessage = 'Screen recording is not supported on this device or browser version.';
      } else if (error.name === 'NotFoundError') {
        errorMessage = 'No screen recording source available.';
      } else if (error.name === 'AbortError') {
        errorMessage = 'Screen recording was cancelled.';
      }
      
      addDebugMessage(`❌ Recording failed: ${errorMessage}`);
      
      notifications.show({
        title: 'Recording Failed',
        message: errorMessage,
        color: 'red',
        autoClose: false,
      });
    }
  }, [supportsScreenRecording, addDebugMessage]);

  // Start photo batch mode (iOS alternative)
  const startContinuousCapture = useCallback(() => {
    setDebugMessages([]);
    setCapturedImages([]);
    setContinuousCaptureActive(true);
    addDebugMessage('📱 Photo batch mode activated');
    addDebugMessage('Take screenshots while browsing your banking app');
    addDebugMessage('Upload multiple photos together for processing');
    
    notifications.show({
      title: 'Photo Batch Mode Active',
      message: 'Take screenshots of your banking app, then upload them below for processing.',
      color: 'blue',
      autoClose: 8000,
    });
  }, [addDebugMessage]);

  // Stop continuous capture and process images
  const stopContinuousCapture = useCallback(() => {
    setContinuousCaptureActive(false);
    addDebugMessage(`🔄 Processing ${capturedImages.length} captured images`);
    
    if (capturedImages.length > 0) {
      processImages(capturedImages);
    } else {
      addDebugMessage('❌ No images captured');
      notifications.show({
        title: 'No Images Captured',
        message: 'Please upload banking app screenshots to process transactions.',
        color: 'orange',
      });
    }
  }, [capturedImages, processImages, addDebugMessage]);

  // Handle continuous capture file upload
  const handleContinuousCaptureUpload = useCallback((files: File[] | null) => {
    if (files && files.length > 0) {
      setCapturedImages(prev => [...prev, ...files]);
      addDebugMessage(`📷 Added ${files.length} image(s). Total: ${capturedImages.length + files.length}`);
      
      notifications.show({
        title: 'Images Added',
        message: `Added ${files.length} images. Total: ${capturedImages.length + files.length}`,
        color: 'green',
        autoClose: 3000,
      });
    }
  }, [capturedImages.length, addDebugMessage]);

  // Cleanup extracted transactions
  const cleanupExtractedTransactions = useCallback(async () => {
    try {
      addDebugMessage('🧹 Cleaning up extracted transactions...');
      
      const response = await fetch('/api/user-data/manual-entries-cleanup-extracted', {
        method: 'DELETE',
        credentials: 'include',
      });
      
      if (response.ok) {
        const result = await response.json();
        addDebugMessage(`✅ Successfully deleted ${result.deleted} extracted transactions`);
        
        notifications.show({
          title: 'Cleanup Complete',
          message: `Deleted ${result.deleted} "Manual Entry (extracted)" transactions`,
          color: 'green',
        });
      } else {
        const error = await response.text();
        addDebugMessage(`❌ Cleanup failed: ${response.status} - ${error}`);
        
        notifications.show({
          title: 'Cleanup Failed',
          message: `Failed to delete extracted transactions: ${response.status}`,
          color: 'red',
        });
      }
    } catch (error) {
      addDebugMessage(`💥 Cleanup error: ${error}`);
      notifications.show({
        title: 'Cleanup Error',
        message: 'An error occurred while cleaning up transactions',
        color: 'red',
      });
    }
  }, [addDebugMessage]);

  // Handle individual transaction actions
  const handleTransactionAction = useCallback(async (transaction: ExtractedTransaction, action: 'approve' | 'reject' | 'save') => {
    if (action === 'save') {
      try {
        const savedCount = await saveConfirmedTransactions([transaction]);
        if (savedCount > 0) {
          setTransactionStates(prev => ({
            ...prev,
            [transaction.id]: 'saved'
          }));
          
          notifications.show({
            title: 'Transaction Saved',
            message: transaction.isReconciliation 
              ? `Updated existing transaction with "${transaction.description}"`
              : `Created new transaction: "${transaction.description}"`,
            color: 'green',
            autoClose: 3000,
          });
        }
      } catch (error) {
        notifications.show({
          title: 'Save Failed',
          message: `Failed to save "${transaction.description}"`,
          color: 'red',
        });
      }
    } else {
      setTransactionStates(prev => ({
        ...prev,
        [transaction.id]: action === 'approve' ? 'approved' : 'rejected'
      }));
    }
  }, [saveConfirmedTransactions]);

  // Save all approved transactions
  const handleSaveAllApproved = useCallback(async () => {
    if (!results) return;
    
    const approvedTransactions = results.transactions.filter(t => 
      !t.isDuplicate && transactionStates[t.id] === 'approved'
    );
    
    if (approvedTransactions.length === 0) {
      notifications.show({
        title: 'No Transactions Approved',
        message: 'Please approve some transactions first by clicking the checkmark buttons.',
        color: 'orange',
      });
      return;
    }
    
    try {
      const savedCount = await saveConfirmedTransactions(approvedTransactions);
      
      // Update states for saved transactions
      const newStates = { ...transactionStates };
      approvedTransactions.forEach(t => {
        newStates[t.id] = 'saved';
      });
      setTransactionStates(newStates);
      
      notifications.show({
        title: 'Transactions Saved',
        message: `Successfully processed ${savedCount} transactions.`,
        color: 'green',
      });
    } catch (error) {
      notifications.show({
        title: 'Save Failed',
        message: 'Failed to save approved transactions.',
        color: 'red',
      });
    }
  }, [results, transactionStates, saveConfirmedTransactions]);

  return (
    <Container size="sm" py="xl">
      <Stack gap="xl">
        {/* Header */}
        <Paper p="md" radius="md" withBorder bg="blue.0">
          <Group justify="space-between" mb="sm">
            <div>
              <Title order={2} c="blue">📱 Mobile Bank Statements</Title>
              <Text size="sm" c="dimmed">
                Upload banking app screenshots and extract transaction data
              </Text>
            </div>
            <IconScan size={32} style={{ color: 'var(--mantine-color-blue-6)' }} />
          </Group>
          
          {/* Card Selection Filter */}
          <Group gap="sm" mt="sm">
            <Text size="sm" fw={500}>Reconcile against:</Text>
            <Select
              value={selectedCard}
              onChange={(value) => setSelectedCard(value || 'all')}
              data={[
                { value: 'all', label: 'All Cards' },
                ...availableCards.map(card => ({
                  value: card,
                  label: getCardDisplayName(card)
                }))
              ]}
              size="sm"
              w={220}
              placeholder="Loading cards..."
            />
          </Group>
          
          {/* Cleanup Button */}
          <Group mt="md">
            <Button
              color="red"
              variant="light"
              size="sm"
              leftSection={<IconAlertTriangle size={16} />}
              onClick={cleanupExtractedTransactions}
            >
              Clean Up Extracted Transactions
            </Button>
            <Text size="xs" c="dimmed">
              Remove duplicate "Manual Entry (extracted)" transactions from database
            </Text>
          </Group>
        </Paper>

        {/* Processing Tabs */}
        <Tabs defaultValue="photos" orientation="horizontal">
          <Tabs.List grow>
            <Tabs.Tab value="photos" leftSection={<IconUpload size={16} />}>
              Screenshot Upload
            </Tabs.Tab>
            {supportsScreenRecording() && (
              <Tabs.Tab value="recording" leftSection={<IconVideo size={16} />}>
                Screen Recording
              </Tabs.Tab>
            )}
            {supportsContinuousCapture() && (
              <Tabs.Tab value="continuous" leftSection={<IconCamera size={16} />}>
                Photo Batch
              </Tabs.Tab>
            )}
          </Tabs.List>

          <Tabs.Panel value="photos" pt="md">
            <Stack gap="md">
              <Alert
                icon={<IconUpload size={16} />}
                title="Screenshot Processing"
                color="blue"
              >
                Upload screenshots from your banking apps or bank statement PDFs. 
                The system will automatically extract transaction data and avoid duplicates.
              </Alert>

              <FileInput
                placeholder="Select banking app screenshots"
                multiple
                accept="image/*"
                onChange={handleFileSelect}
                leftSection={<IconUpload size={16} />}
                disabled={isProcessing}
              />

              {isProcessing && (
                <Paper p="md" radius="md" withBorder>
                  <Group justify="space-between" mb="sm">
                    <Text size="sm" fw={600}>Processing images...</Text>
                    <Badge variant="light" color="blue">{Math.round(progress)}%</Badge>
                  </Group>
                  <Progress value={progress} animated size="md" />
                  
                  {currentStep && (
                    <Text size="xs" c="dimmed" mt="xs">
                      {currentStep}
                    </Text>
                  )}
                  
                  {debugMessages.length > 0 && (
                    <Stack gap="xs" mt="sm">
                      <Text size="xs" fw={600} c="dimmed">Debug Log:</Text>
                      {debugMessages.map((msg, i) => (
                        <Text key={i} size="xs" c="dimmed" ff="monospace">
                          {msg}
                        </Text>
                      ))}
                    </Stack>
                  )}
                </Paper>
              )}
            </Stack>
          </Tabs.Panel>

          {supportsScreenRecording() && (
            <Tabs.Panel value="recording" pt="md">
              <Stack gap="md">
                <Alert
                  icon={<IconVideo size={16} />}
                  title="Screen Recording"
                  color="green"
                >
                  Record your screen while scrolling through your banking app. 
                  Works on iOS Safari 15+ and desktop browsers.
                </Alert>

                <Group justify="center">
                  <Button
                    size="lg"
                    leftSection={<IconVideo size={20} />}
                    onClick={startScreenRecording}
                    disabled={isRecording}
                    color={isRecording ? 'red' : 'green'}
                    loading={isRecording}
                  >
                    {isRecording ? 'Recording...' : 'Start Screen Recording'}
                  </Button>
                </Group>

                {isRecording && (
                  <Alert
                    icon={<IconVideo size={16} />}
                    title="Recording Active"
                    color="green"
                  >
                    Screen recording is active. Open your banking app and scroll through transactions.
                    Recording will stop automatically or when you end it manually.
                  </Alert>
                )}
                
                {debugMessages.length > 0 && (
                  <Paper p="md" radius="md" withBorder>
                    <Stack gap="xs">
                      <Text size="xs" fw={600} c="dimmed">Debug Log:</Text>
                      {debugMessages.map((msg, i) => (
                        <Text key={i} size="xs" c="dimmed" ff="monospace">
                          {msg}
                        </Text>
                      ))}
                    </Stack>
                  </Paper>
                )}
                
                {!isRecording && (
                  <Alert
                    icon={<IconVideo size={16} />}
                    title="How it works"
                    color="blue"
                    variant="light"
                  >
                    <Stack gap="xs">
                      <Text size="sm">1. Tap "Start Screen Recording"</Text>
                      <Text size="sm">2. Choose "Entire Screen" or your banking app</Text>
                      <Text size="sm">3. Open your banking app and scroll through transactions</Text>
                      <Text size="sm">4. The system will automatically detect and extract transaction data</Text>
                    </Stack>
                  </Alert>
                )}
              </Stack>
            </Tabs.Panel>
          )}

          {supportsContinuousCapture() && (
            <Tabs.Panel value="continuous" pt="md">
              <Stack gap="md">
                <Alert
                  icon={<IconCamera size={16} />}
                  title="Photo Batch Mode"
                  color="orange"
                >
                  iOS optimized: Take multiple screenshots while browsing your banking app, 
                  then upload them all together for batch processing.
                </Alert>

                {!continuousCaptureActive ? (
                  <Group justify="center">
                    <Button
                      size="lg"
                      leftSection={<IconCamera size={20} />}
                      onClick={startContinuousCapture}
                      color="orange"
                    >
                      Start Photo Batch
                    </Button>
                  </Group>
                ) : (
                  <Stack gap="md">
                    <Alert
                      icon={<IconCamera size={16} />}
                      title="Batch Mode Active"
                      color="orange"
                    >
                      Photo batch mode is active. Take screenshots of your banking app and upload them below.
                    </Alert>

                    <Group justify="space-between">
                      <Text size="sm" fw={500}>
                        Captured Images: {capturedImages.length}
                      </Text>
                      <Button
                        size="sm"
                        color="green"
                        onClick={stopContinuousCapture}
                        disabled={capturedImages.length === 0}
                      >
                        Process {capturedImages.length} Images
                      </Button>
                    </Group>

                    <FileInput
                      placeholder="Add banking app screenshots"
                      multiple
                      accept="image/*"
                      onChange={handleContinuousCaptureUpload}
                      leftSection={<IconCamera size={16} />}
                      disabled={isProcessing}
                    />

                    {capturedImages.length > 0 && (
                      <Paper p="sm" withBorder>
                        <Text size="sm" fw={500} mb="xs">Recent captures:</Text>
                        <Group gap="xs">
                          {capturedImages.slice(-5).map((file, i) => (
                            <Badge key={i} variant="light" size="sm">
                              {file.name.substring(0, 15)}...
                            </Badge>
                          ))}
                          {capturedImages.length > 5 && (
                            <Badge variant="outline" size="sm">
                              +{capturedImages.length - 5} more
                            </Badge>
                          )}
                        </Group>
                      </Paper>
                    )}
                  </Stack>
                )}
                
                {debugMessages.length > 0 && (
                  <Paper p="md" radius="md" withBorder>
                    <Stack gap="xs">
                      <Text size="xs" fw={600} c="dimmed">Debug Log:</Text>
                      {debugMessages.map((msg, i) => (
                        <Text key={i} size="xs" c="dimmed" ff="monospace">
                          {msg}
                        </Text>
                      ))}
                    </Stack>
                  </Paper>
                )}

                <Alert
                  icon={<IconCamera size={16} />}
                  title="How it works"
                  color="blue"
                  variant="light"
                >
                  <Stack gap="xs">
                    <Text size="sm">1. Tap "Start Photo Batch"</Text>
                    <Text size="sm">2. Open your banking app</Text>
                    <Text size="sm">3. Take screenshots while browsing through transactions</Text>
                    <Text size="sm">4. Upload all screenshots using the camera button below</Text>
                    <Text size="sm">5. Tap "Process Images" to extract transactions</Text>
                  </Stack>
                </Alert>
              </Stack>
            </Tabs.Panel>
          )}
        </Tabs>

        {/* Results */}
        {results && (
          <Card withBorder radius="md" p="lg">
            <Stack gap="md">
              <Group justify="space-between">
                <Title order={3}>
                  {results.success ? '✅ Processing Complete' : '❌ Processing Failed'}
                </Title>
                <Group gap="xs">
                  <Badge variant="light" color="green">
                    {results.newTransactions} New
                  </Badge>
                  <Badge variant="light" color="orange">
                    {results.duplicatesFound} Duplicates
                  </Badge>
                </Group>
              </Group>

              {results.success && results.newTransactions > 0 && (
                <Group justify="center" gap="md">
                  <Button
                    leftSection={<IconCheck size={16} />}
                    onClick={handleSaveAllApproved}
                    color="green"
                    size="md"
                    disabled={Object.values(transactionStates).filter(state => state === 'approved').length === 0}
                  >
                    Save Approved ({Object.values(transactionStates).filter(state => state === 'approved').length})
                  </Button>
                </Group>
              )}

              {results.transactions.length > 0 && (
                <Stack gap="xs">
                  <Text size="sm" fw={600}>Extracted Transactions:</Text>
                  <Stack gap="sm">
                    {results.transactions.slice(0, 20).map((transaction) => {
                      const transactionState = transactionStates[transaction.id] || 'pending';
                      const isProcessable = !transaction.isDuplicate;
                      
                      return (
                        <Paper key={transaction.id} p="md" withBorder radius="md"
                               bg={transactionState === 'saved' ? 'green.0' : 
                                   transactionState === 'approved' ? 'blue.0' : 
                                   transactionState === 'rejected' ? 'gray.1' : 'white'}>
                          <Group justify="space-between">
                            <div style={{ flex: 1 }}>
                              <Group gap="xs" mb="xs">
                                <Text size="sm" fw={600}>
                                  {transaction.description}
                                </Text>
                                {transaction.isDuplicate && (
                                  <Badge size="xs" color="orange">Duplicate</Badge>
                                )}
                                {transaction.isReconciliation && (
                                  <Badge size="xs" color="blue">Will Update Existing</Badge>
                                )}
                                {transactionState === 'saved' && (
                                  <Badge size="xs" color="green">Saved</Badge>
                                )}
                              </Group>
                              <Group gap="md">
                                <Text size="xs" c="dimmed">
                                  {transaction.date}
                                </Text>
                                <Text size="sm" fw={600} c={transaction.amount > 0 ? 'green' : 'red'}>
                                  £{Math.abs(transaction.amount).toFixed(2)}
                                </Text>
                                <Text size="xs" c="dimmed">
                                  {Math.round(transaction.confidence * 100)}% confidence
                                </Text>
                              </Group>
                            </div>
                            
                            {isProcessable && transactionState !== 'saved' && (
                              <Group gap="xs">
                                {transactionState === 'pending' && (
                                  <>
                                    <Button
                                      size="xs"
                                      color="green"
                                      variant="light"
                                      onClick={() => handleTransactionAction(transaction, 'approve')}
                                    >
                                      ✓ Approve
                                    </Button>
                                    <Button
                                      size="xs"
                                      color="red"
                                      variant="light"
                                      onClick={() => handleTransactionAction(transaction, 'reject')}
                                    >
                                      ✗ Reject
                                    </Button>
                                    <Button
                                      size="xs"
                                      color="blue"
                                      onClick={() => handleTransactionAction(transaction, 'save')}
                                    >
                                      Save Now
                                    </Button>
                                  </>
                                )}
                                {transactionState === 'approved' && (
                                  <>
                                    <Button
                                      size="xs"
                                      color="blue"
                                      onClick={() => handleTransactionAction(transaction, 'save')}
                                    >
                                      Save Now
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="subtle"
                                      onClick={() => setTransactionStates(prev => ({ ...prev, [transaction.id]: 'pending' }))}
                                    >
                                      Undo
                                    </Button>
                                  </>
                                )}
                                {transactionState === 'rejected' && (
                                  <Button
                                    size="xs"
                                    variant="subtle"
                                    onClick={() => setTransactionStates(prev => ({ ...prev, [transaction.id]: 'pending' }))}
                                  >
                                    Undo Reject
                                  </Button>
                                )}
                              </Group>
                            )}
                            
                            {!isProcessable && (
                              <Stack gap="xs" align="flex-end">
                                <Text size="xs" c="dimmed" fs="italic">
                                  Duplicate - will be ignored
                                </Text>
                                <Text size="xs" c="orange.6" fw={500}>
                                  Will NOT be saved to database
                                </Text>
                              </Stack>
                            )}
                          </Group>
                        </Paper>
                      );
                    })}
                  </Stack>
                  {results.transactions.length > 20 && (
                    <Text size="xs" c="dimmed">
                      ... and {results.transactions.length - 20} more transactions
                    </Text>
                  )}
                </Stack>
              )}
            </Stack>
          </Card>
        )}

        {/* Instructions */}
        <Paper p="md" radius="md" withBorder bg="gray.0">
          <Stack gap="sm">
            <Text size="sm" fw={600}>💡 Tips for best results:</Text>
            <List spacing="xs" size="sm">
              <List.Item>Ensure good lighting and clear images</List.Item>
              <List.Item>Include the full transaction details (date, description, amount)</List.Item>
              <List.Item>Multiple photos of the same statement will be deduplicated automatically</List.Item>
              <List.Item>Banking app screenshots work better than photographed paper statements</List.Item>
              {supportsScreenRecording() && (
                <>
                  <List.Item>Screen recording works on desktop browsers</List.Item>
                  <List.Item>Choose "Entire Screen" when prompted for best compatibility</List.Item>
                </>
              )}
              {supportsContinuousCapture() && (
                <>
                  <List.Item>Photo Batch mode is optimized for iOS Safari</List.Item>
                  <List.Item>Take multiple screenshots while browsing, then upload them together</List.Item>
                  <List.Item>Use your device's screenshot feature for best quality</List.Item>
                </>
              )}
            </List>
          </Stack>
        </Paper>

        {/* Debug Log Viewer */}
        {debugMessages.length > 0 && (
          <Paper p="md" radius="md" withBorder>
            <Group justify="space-between" mb="sm">
              <Title order={4}>Debug Log ({debugMessages.length} messages)</Title>
              <Group>
                <Button
                  size="xs"
                  variant="light"
                  onClick={() => setShowDebugLog(!showDebugLog)}
                >
                  {showDebugLog ? 'Hide' : 'Show'} Log
                </Button>
                <Button
                  size="xs"
                  variant="light"
                  onClick={() => {
                    const logText = debugMessages.join('\n');
                    navigator.clipboard.writeText(logText);
                    notifications.show({
                      title: 'Copied',
                      message: 'Debug log copied to clipboard',
                      color: 'green',
                    });
                  }}
                >
                  Copy Log
                </Button>
              </Group>
            </Group>
            
            {showDebugLog && (
              <ScrollArea h={300}>
                <Stack gap="xs">
                  {debugMessages.map((message, index) => (
                    <Text key={index} size="xs" ff="monospace" c="dimmed">
                      {message}
                    </Text>
                  ))}
                </Stack>
              </ScrollArea>
            )}
          </Paper>
        )}
      </Stack>
    </Container>
  );
}