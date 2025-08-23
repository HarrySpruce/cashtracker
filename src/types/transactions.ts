import type { Transaction } from './monzo';

// Manual entry transaction shape (amount in pence, signed)
export type ManualEntryTransaction = {
  id: string;
  created: string;
  description: string;
  amount: number; // signed pence
  category: string; // normalized to 'manual_entry' typically
  isManualEntry: true;
  card: string; // Card type (amex_plat, amex_ba, barclays, etc.)
  // When a manual entry represents a credit card payment matched to a transfer
  isCreditPayment?: boolean;
  matchedTransferId?: string;
};

export type ReconciledPart = {
  id: string;
  source: string; // e.g., 'Manual Entry' | 'Monzo Transfer'
  amount: number; // signed pence
  description: string;
};

// Synthetic net-zero transaction that collapses a matched pair
export type ReconciledTransaction = {
  id: string;
  created: string;
  description: string;
  amount: 0; // always zero
  category: 'transfers';
  isReconciled: true;
  reconciledParts: ReconciledPart[];
};

// Unified type used across UI components
export type UnifiedTransaction = Transaction | ManualEntryTransaction | ReconciledTransaction;
