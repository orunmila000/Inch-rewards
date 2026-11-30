/**
 * Typed client for the 1inch Reward portal API plus session, currency, push and
 * format helpers. Every backend call goes through the web-sdk apiCall bridge.
 */
const TOKEN_KEY = 'reward.session.token';
const SEEN_NOTIFICATION_KEY = 'reward.notify.lastId';
const REGION_KEY = 'reward.region.country';

export const BRAND = '1inch Reward';
export const MEDIA_BUCKET = 'portal_media';

export type Role = 'user' | 'admin';

export interface Account {
  id: number;
  username: string;
  role: Role;
  balance: number;
  status: string;
  country: string;
  currency: string;
  currency_symbol: string;
  currency_rate: number;
  needs_region: boolean;
  created_at?: string | null;
  ip_address?: string;
  last_ip?: string;
  user_agent?: string;
  last_seen_at?: string | null;
}

export interface CountryOption {
  country: string;
  code: string;
  symbol: string;
  rate: number;
}

export interface SupportFee {
  amount: number;
  message: string;
}

export interface Transaction {
  id: number;
  account_id: number;
  reference: string;
  kind: 'income' | 'withdrawal' | 'deposit' | 'adjustment' | string;
  amount: number;
  status: 'completed' | 'pending' | 'declined' | string;
  method: string;
  destination: string;
  note: string;
  support_message: string;
  created_at?: string | null;
  updated_at?: string | null;
  username?: string;
}

export interface PayoutMethod {
  id: number;
  name: string;
  kind: string;
  field_label: string;
  field_hint: string;
  address_label: string;
  address_value: string;
  instructions: string;
  icon_key: string;
  deposit_enabled: boolean;
  withdraw_enabled: boolean;
  enabled: boolean;
  sort_order: number;
}

export interface ChatThread {
  id: number;
  account_id: number;
  username: string;
  status: string;
  last_message: string;
  last_message_at?: string | null;
  unread_support: number;
  unread_user: number;
  created_at?: string | null;
}

export interface ChatMessage {
  id: number;
  thread_id: number;
  sender: 'user' | 'support' | string;
  body: string;
  image_bucket: string;
  image_key: string;
  created_at?: string | null;
}

export interface AppNotification {
  id: number;
  audience: string;
  account_id: number;
  title: string;
  body: string;
  kind: string;
  is_read: boolean;
  link: string;
  created_at?: string | null;
}

export interface VisitorRow {
  id: number;
  ip_address: string;
  account_id: number;
  username: string;
  user_agent: string;
  event: string;
  path: string;
  visit_count: number;
  last_seen_at?: string | null;
}

export interface PerfMetricRow {
  metric: string;
  samples: number;
  average_ms: number;
  worst_ms: number;
}

export interface ConsoleOverview {
  stats: {
    users: number;
    open_chats: number;
    unread_chats: number;
    visitors: number;
    pending_withdrawals: number;
    total_balance: number;
    devices: number;
  };
  accounts: Account[];
  threads: ChatThread[];
  visitors: VisitorRow[];
  withdrawals: Transaction[];
  methods: PayoutMethod[];
  support_fee: SupportFee;
  performance: { metrics: PerfMetricRow[] };
  media_bucket: string;
  unread_notifications: number;
}

/* ------------------------------------------------------------------ */
/* session                                                             */
/* ------------------------------------------------------------------ */
export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setToken(token: string): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable — session stays in-memory for this tab */
  }
}

export function clearSession(): void {
  setToken('');
  try {
    localStorage.removeItem(SEEN_NOTIFICATION_KEY);
  } catch {
    /* ignore */
  }
}

/** Country chosen on the sign-in screen before an account exists. */
export function getPendingCountry(): string {
  try {
    return localStorage.getItem(REGION_KEY) || '';
  } catch {
    return '';
  }
}

export function setPendingCountry(country: string): void {
  try {
    if (country) localStorage.setItem(REGION_KEY, country);
    else localStorage.removeItem(REGION_KEY);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* transport                                                           */
/* ------------------------------------------------------------------ */
export function errorText(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const candidate = error as
    | { data?: { detail?: string }; response?: { data?: { detail?: string } }; message?: string }
    | undefined;
  return (
    candidate?.data?.detail ||
    candidate?.response?.data?.detail ||
    candidate?.message ||
    fallback
  );
}

export function isAuthError(error: unknown): boolean {
  const candidate = error as { status?: number; response?: { status?: number } } | undefined;
  const status = candidate?.status ?? candidate?.response?.status;
  return status === 401 || status === 403;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'https://inch-rewards-api.onrender.com').replace(/\\/+$/, '');

async function post<T>(path: string, data: Record<string, unknown> = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/v1/portal/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'omit',
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error('Could not connect to the account service. Please check your connection and try again.');
  }

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    const detail = payload && typeof payload.detail === 'string' ? payload.detail : `Account service returned HTTP ${response.status}.`;
    const error = new Error(detail) as Error & { status: number; data: unknown };
    error.status = response.status;
    error.data = payload;
    throw error;
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('The account service returned an invalid response. Please try again.');
  }
  return payload as T;
}

async function authed<T>(path: string, data: Record<string, unknown> = {}): Promise<T> {
  return post<T>(path, { ...data, token: getToken() });
}

/* ------------------------------------------------------------------ */
/* api surface                                                         */
/* ------------------------------------------------------------------ */
export const api = {
  bootstrap: () =>
    post<{
      brand: string;
      countries: CountryOption[];
      support_fee: SupportFee;
      vapid_public_key: string;
    }>('bootstrap'),

  track: (path: string) =>
    post<{ visitor: VisitorRow | null; vapid_public_key: string }>('track', {
      token: getToken() || null,
      path,
    }),

  access: (username: string, password: string, country: string) =>
    post<{ token: string; account: Account; created: boolean }>('access', {
      username,
      password,
      country,
    }),

  session: () =>
    authed<{ account: Account; unread_notifications: number; support_fee: SupportFee }>('session'),

  region: (country: string) => authed<{ account: Account }>('region', { country }),

  metric: (metric: string, value: number, path: string) =>
    post<{ recorded: boolean }>('metric', { token: getToken() || null, metric, value, path }),

  dashboard: () =>
    authed<{
      account: Account;
      transactions: Transaction[];
      methods: PayoutMethod[];
      deposit_methods: PayoutMethod[];
      support_fee: SupportFee;
      countries: CountryOption[];
      unread_notifications: number;
      pending_total: number;
    }>('dashboard'),

  methods: () =>
    authed<{
      methods: PayoutMethod[];
      deposit_methods: PayoutMethod[];
      support_fee: SupportFee;
    }>('methods'),

  withdraw: (method_id: number, amount: number, destination: string) =>
    authed<{ transaction: Transaction }>('withdraw', { method_id, amount, destination }),

  transaction: (transaction_id: number) =>
    authed<{ transaction: Transaction; support_fee: SupportFee; account: Account }>('transaction', {
      transaction_id,
    }),

  chatThread: () =>
    authed<{ thread: ChatThread; messages: ChatMessage[]; bucket: string }>('chat/thread'),

  chatPoll: (after_id: number, thread_id?: number) =>
    authed<{ messages: ChatMessage[]; thread?: ChatThread }>('chat/poll', {
      after_id,
      thread_id: thread_id ?? null,
    }),

  chatSend: (body: string, image_key = '') =>
    authed<{ message: ChatMessage }>('chat/send', { body, image_key }),

  notifications: () =>
    authed<{ notifications: AppNotification[]; unread: number }>('notifications'),

  markNotificationsRead: () => authed<{ marked: number }>('notifications/read'),

  registerPush: (endpoint: string, p256dh: string, auth: string) =>
    authed<{ registered: boolean }>('push/register', { endpoint, p256dh, auth }),

  consoleOverview: () => authed<ConsoleOverview>('console/overview'),

  consoleThread: (thread_id: number) =>
    authed<{ thread: ChatThread; messages: ChatMessage[]; bucket: string }>('console/thread', {
      thread_id,
    }),

  consoleReply: (thread_id: number, body: string, image_key = '') =>
    authed<{ message: ChatMessage }>('console/reply', { thread_id, body, image_key }),

  consoleCloseThread: (thread_id: number, reopen = false) =>
    authed<{ thread: ChatThread }>('console/thread/close', { thread_id, reopen }),

  consoleBalance: (account_id: number, mode: 'set' | 'credit' | 'debit', amount: number, note: string) =>
    authed<{ account: Account }>('console/balance', { account_id, mode, amount, note }),

  consoleWithdrawal: (transaction_id: number, status: string, support_message: string) =>
    authed<{ transaction: Transaction }>('console/withdrawal', {
      transaction_id,
      status,
      support_message,
    }),

  consoleMethod: (payload: Partial<PayoutMethod> & { name: string }) =>
    authed<{ method: PayoutMethod }>('console/method', payload as Record<string, unknown>),

  consoleDeleteMethod: (method_id: number) =>
    authed<{ deleted: boolean }>('console/method/delete', { method_id }),

  consoleBroadcast: (title: string, body: string) =>
    authed<{ delivered_devices: number; registered_devices: number }>('console/broadcast', {
      title,
      body,
    }),

  consoleAccountStatus: (account_id: number, status: 'active' | 'blocked') =>
    authed<{ account: Account }>('console/account_status', { account_id, status }),

  consoleFee: (amount: number, message: string) =>
    authed<{ support_fee: SupportFee }>('console/fee', { amount, message }),

  consolePassword: (current_password: string, new_password: string) =>
    authed<{ updated: boolean }>('console/password', { current_password, new_password }),

  consoleEngage: () =>
    authed<{ checked: number; nudged: number; skipped: boolean }>('console/engage'),

  consolePerformance: () => authed<{ metrics: PerfMetricRow[] }>('console/performance'),

  vapidKey: () => post<{ vapid_public_key: string }>('vapid_key'),
};

/* ------------------------------------------------------------------ */
/* storage helpers                                                     */
/* ------------------------------------------------------------------ */
export async function uploadMedia(file: File, folder = 'chat'): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-60);
  const objectKey = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
  const { upload_url } = await authed<{ upload_url: string; object_key: string }>(
    'media/upload_url',
    { object_key: objectKey },
  );
  if (!upload_url) throw new Error('The picture could not be uploaded. Please try again.');
  const res = await fetch(upload_url, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
  if (!res.ok) throw new Error('The picture could not be uploaded. Please try again.');
  return objectKey;
}

/** Kept for existing call sites; chat attachments live in the same bucket. */
export const uploadChatImage = (file: File) => uploadMedia(file, 'chat');

const imageUrlCache = new Map<string, string>();

export async function resolveImageUrl(objectKey: string): Promise<string> {
  if (!objectKey) return '';
  // Admin-supplied icons may already be absolute URLs.
  if (/^https?:\/\//i.test(objectKey)) return objectKey;
  const cached = imageUrlCache.get(objectKey);
  if (cached) return cached;
  const response = await authed<{ download_url: string }>('media/download_url', {
    object_key: objectKey,
  });
  const url = response?.download_url || '';
  if (url) imageUrlCache.set(objectKey, url);
  return url;
}

/* ------------------------------------------------------------------ */
/* push notifications                                                  */
/* ------------------------------------------------------------------ */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function bufferToBase64(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Registers this device for Web Push. Re-runs on every app open so the
 * subscription stays fresh and the server can reach a closed app for days.
 */
export async function enableDeviceNotifications(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (!('serviceWorker' in navigator)) return 'unsupported';

  let permission = Notification.permission;
  if (permission === 'default') permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  try {
    const registration = await navigator.serviceWorker.ready;
    if (!('pushManager' in registration)) return 'granted';

    const { vapid_public_key: key } = await api.vapidKey();
    let subscription = await registration.pushManager.getSubscription();

    if (!subscription && key) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      });
    }
    if (!subscription) return 'granted';

    const json = subscription.toJSON() as { keys?: { p256dh?: string; auth?: string } };
    const p256dh = json.keys?.p256dh || bufferToBase64(subscription.getKey('p256dh'));
    const auth = json.keys?.auth || bufferToBase64(subscription.getKey('auth'));
    // Re-post on every open: refreshes the row and keeps delivery alive.
    if (p256dh && auth) await api.registerPush(subscription.endpoint, p256dh, auth);
    return 'granted';
  } catch {
    return 'granted';
  }
}

/** Raise a device notification for items polled while the app is open. */
export async function raiseLocalNotification(item: AppNotification): Promise<void> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    const registration = await navigator.serviceWorker.ready;
    registration.active?.postMessage({
      type: 'LOCAL_NOTIFY',
      payload: { title: item.title, body: item.body, link: item.link, tag: `reward-${item.id}` },
    });
  } catch {
    /* notification is best-effort */
  }
}

export function getLastSeenNotificationId(): number {
  try {
    return Number(localStorage.getItem(SEEN_NOTIFICATION_KEY) || '0') || 0;
  } catch {
    return 0;
  }
}

export function setLastSeenNotificationId(id: number): void {
  try {
    localStorage.setItem(SEEN_NOTIFICATION_KEY, String(id));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* performance monitoring                                              */
/* ------------------------------------------------------------------ */
let metricsSent = false;

/** Sends one navigation-timing beacon per app load. Never blocks the UI. */
export function reportLoadPerformance(path: string): void {
  if (metricsSent) return;
  metricsSent = true;
  try {
    if (typeof performance === 'undefined' || !performance.getEntriesByType) return;
    window.setTimeout(() => {
      const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      const paint = performance
        .getEntriesByType('paint')
        .find((entry) => entry.name === 'first-contentful-paint');

      if (nav && nav.domContentLoadedEventEnd > 0) {
        void api.metric('dom_ready_ms', Math.round(nav.domContentLoadedEventEnd), path).catch(
          () => undefined
        );
      }
      if (paint) {
        void api.metric('first_paint_ms', Math.round(paint.startTime), path).catch(() => undefined);
      }
    }, 2500);
  } catch {
    /* metrics are best-effort */
  }
}

/* ------------------------------------------------------------------ */
/* currency + formatting                                               */
/* ------------------------------------------------------------------ */
export interface CurrencyView {
  code: string;
  symbol: string;
  rate: number;
}

export const USD_VIEW: CurrencyView = { code: 'USD', symbol: '$', rate: 1 };

export function currencyOf(account?: Account | null): CurrencyView {
  if (!account?.currency) return USD_VIEW;
  return {
    code: account.currency,
    symbol: account.currency_symbol || '$',
    rate: account.currency_rate || 1,
  };
}

/** True when the member should also see their own currency next to USD. */
export function showsLocalCurrency(account?: Account | null): boolean {
  const view = currencyOf(account);
  return Boolean(account?.country) && view.code !== 'USD';
}

/** Authoritative USD amount. */
export function money(value: number | undefined | null): string {
  const amount = Number(value || 0);
  return amount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** The same amount expressed in the member's own currency. */
export function localMoney(value: number | undefined | null, view: CurrencyView): string {
  const converted = Number(value || 0) * (view.rate || 1);
  const wholeUnits = converted >= 1000 || view.rate >= 100;
  const formatted = converted.toLocaleString('en-US', {
    minimumFractionDigits: wholeUnits ? 0 : 2,
    maximumFractionDigits: wholeUnits ? 0 : 2,
  });
  return `${view.symbol}${formatted}`;
}

/** "$1,234.00 · ₦1,900,360" for non-US members, plain USD otherwise. */
export function dualMoney(value: number | undefined | null, account?: Account | null): string {
  if (!showsLocalCurrency(account)) return money(value);
  return `${money(value)} · ${localMoney(value, currencyOf(account))}`;
}

export function shortDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function shortTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function relativeTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return shortDate(value);
}

export const ASSETS = {
  logo: 'https://mgx-backend-cdn.metadl.com/generate/images/1586971/2026-09-07/v7n7qlycak3a/app-icon-1inch-reward.png',
  authHero:
    'https://mgx-backend-cdn.metadl.com/generate/images/1586971/2026-09-07/v7n7rhacak5a/auth-hero-reward-network.png',
  deposit:
    'https://mgx-backend-cdn.metadl.com/generate/images/1586971/2026-09-07/v7n7rvqcak4q/deposit-secure-shield-illustration.png',
  support:
    'https://mgx-backend-cdn.metadl.com/generate/images/1586971/2026-09-07/v7n7seacak4a/support-live-chat-illustration.png',
};

/** Curated icons so every built-in method has artwork before an admin uploads one. */
export const METHOD_ICON_LIBRARY: { label: string; url: string }[] = [
  {
    label: 'Bank Transfer',
    url: 'https://mgx-backend-cdn.metadl.com/generate/images/1586971/2026-09-07/v7oalhycak3q/method-icon-bank-transfer.png',
  },
  {
    label: 'Bitcoin',
    url: 'https://mgx-backend-cdn.metadl.com/generate/images/1586971/2026-09-07/v7oambacak5q/method-icon-bitcoin.png',
  },
  {
    label: 'Cash App',
    url: 'https://mgx-backend-cdn.metadl.com/generate/images/1586971/2026-09-07/v7oampycak5a/method-icon-cash-app.png',
  },
  {
    label: 'PayPal',
    url: 'https://mgx-backend-cdn.metadl.com/generate/images/1586971/2026-09-07/v7oam4ycak4a/method-icon-digital-wallet.png',
  },
];

/** Best-effort artwork for a method that has no uploaded icon yet. */
export function fallbackMethodIcon(method: { name: string; kind: string }): string {
  const haystack = `${method.name} ${method.kind}`.toLowerCase();
  if (haystack.includes('bitcoin') || haystack.includes('btc') || haystack.includes('crypto')) {
    return METHOD_ICON_LIBRARY[1].url;
  }
  if (haystack.includes('cash app') || haystack.includes('cashapp')) {
    return METHOD_ICON_LIBRARY[2].url;
  }
  if (haystack.includes('paypal') || haystack.includes('wallet')) {
    return METHOD_ICON_LIBRARY[3].url;
  }
  if (haystack.includes('bank') || haystack.includes('transfer') || haystack.includes('wire')) {
    return METHOD_ICON_LIBRARY[0].url;
  }
  return '';
}