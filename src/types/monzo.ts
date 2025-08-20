export interface Account {
  id: string;
  closed: boolean;
  created: string;
  description: string;
  type: string;
  currency: string;
  country_code: string;
  owners: Array<{
    user_id: string;
    preferred_name: string;
    preferred_first_name: string;
  }>;
  account_number: string;
  sort_code: string;
  payment_details: {
    locale_uk: {
      account_number: string;
      sort_code: string;
    };
  };
}

export interface Merchant {
  id: string;
  group_id: string;
  created: string;
  name: string;
  logo: string;
  emoji: string;
  category: string;
  online: boolean;
  atm: boolean;
  address: {
    short_formatted: string;
    formatted: string;
    address: string;
    city: string;
    region: string;
    country: string;
    postcode: string;
    latitude: number;
    longitude: number;
  };
  updated: string;
  metadata: Record<string, unknown>;
  disable_feedback: boolean;
}

export interface Transaction {
  id: string;
  created: string;
  description: string;
  amount: number;
  fees: Record<string, unknown>;
  currency: string;
  merchant: Merchant | null;
  notes: string;
  metadata: Record<string, unknown>;
  labels: string[] | null;
  account_balance: number;
  attachments: Array<{
    id: string;
    user_id: string;
    external_id: string;
    file_url: string;
    file_type: string;
    created: string;
  }>;
  international: Record<string, unknown> | null;
  category: string;
  categories: Record<string, number>;
  is_load: boolean;
  settled: string;
  local_amount: number;
  local_currency: string;
  updated: string;
  account_id: string;
  user_id: string;
  counterparty: Record<string, unknown>;
  scheme: string;
  dedupe_id: string;
  originator: boolean;
  include_in_spending: boolean;
  can_be_excluded_from_breakdown: boolean;
  can_be_made_subscription: boolean;
  can_split_the_bill: boolean;
  can_add_to_tab: boolean;
  amount_is_pending: boolean;
  atm_fees_detailed: Record<string, unknown> | null;
  parent_account_id: string;
  can_match_transactions_in_categorization: boolean;
}

export interface TransactionsResponse {
  transactions: Transaction[];
}

export interface AccountsResponse {
  accounts: Account[];
}

export interface AuthTokenResponse {
  access_token: string;
  client_id: string;
  expires_in: number;
  refresh_token: string;
  scope: string;
  token_type: string;
  user_id: string;
}

export interface Pot {
  id: string;
  name: string;
  style: string;
  balance: number;
  currency: string;
  goal_amount?: number;
  type: string;
  product_id: string;
  current_account_id: string;
  cover_image_url: string;
  isa_wrapper?: string;
  round_up: boolean;
  round_up_multiplier?: number;
  is_tax_pot: boolean;
  created: string;
  updated: string;
  deleted: boolean;
  locked: boolean;
  charity_id?: string;
  available_for_bills: boolean;
  toggle_savings?: boolean;
}

export interface PotsResponse {
  pots: Pot[];
}

export interface MonzoApiError {
  code: string;
  message: string;
  params?: Record<string, unknown>;
}

