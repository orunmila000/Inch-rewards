/**
 * Support console. It lives on the same shell as the member app and is only
 * reachable with support credentials. Members never see this route.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  BellRing,
  CheckCircle2,
  Clock3,
  Gauge,
  Globe2,
  KeyRound,
  Loader2,
  MessagesSquare,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Trash2,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  AppShell,
  EmptyState,
  ErrorState,
  NavItem,
  SectionSkeleton,
  Skeleton,
} from '@/components/AppShell';
import ChatPanel from '@/components/ChatPanel';
import MethodIcon from '@/components/MethodIcon';
import {
  Account,
  BRAND,
  ChatMessage,
  ChatThread,
  ConsoleOverview,
  METHOD_ICON_LIBRARY,
  PayoutMethod,
  Transaction,
  api,
  clearSession,
  enableDeviceNotifications,
  errorText,
  getToken,
  isAuthError,
  money,
  relativeTime,
  reportLoadPerformance,
  shortDate,
  uploadMedia,
} from '@/lib/portal';

type TabKey = 'chats' | 'users' | 'visitors' | 'withdrawals' | 'methods' | 'settings';

const CONSOLE_NAV: NavItem[] = [
  { label: 'Chats', to: '/console?tab=chats', icon: 'inbox' },
  { label: 'Members', to: '/console?tab=users', icon: 'users' },
  { label: 'Payouts', to: '/console?tab=withdrawals', icon: 'cashout' },
  { label: 'Settings', to: '/console?tab=settings', icon: 'shield' },
];

const EMPTY_METHOD: Partial<PayoutMethod> & { name: string } = {
  name: '',
  kind: 'custom',
  field_label: 'Account details',
  field_hint: '',
  address_label: '',
  address_value: '',
  instructions: '',
  icon_key: '',
  deposit_enabled: true,
  withdraw_enabled: true,
  enabled: true,
  sort_order: 0,
};

function StatCard({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Users }) {
  return (
    <div className="surface px-3.5 py-3">
      <div className="mb-1.5 flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 text-primary" />
        <p className="micro-label">{label}</p>
      </div>
      <p className="num text-lg font-semibold leading-none">{value}</p>
    </div>
  );
}

export default function Console() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey) || 'chats';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<ConsoleOverview | null>(null);

  // chat
  const [activeThread, setActiveThread] = useState<ChatThread | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const lastIdRef = useRef(0);

  // balances
  const [balanceTarget, setBalanceTarget] = useState<Account | null>(null);
  const [balanceMode, setBalanceMode] = useState<'set' | 'credit' | 'debit'>('credit');
  const [balanceAmount, setBalanceAmount] = useState('');
  const [balanceNote, setBalanceNote] = useState('');
  const [balanceSaving, setBalanceSaving] = useState(false);

  // payouts
  const [payoutTarget, setPayoutTarget] = useState<Transaction | null>(null);
  const [payoutStatus, setPayoutStatus] = useState('pending');
  const [payoutMessage, setPayoutMessage] = useState('');
  const [payoutSaving, setPayoutSaving] = useState(false);

  // methods
  const [methodDraft, setMethodDraft] = useState<(Partial<PayoutMethod> & { name: string }) | null>(null);
  const [methodSaving, setMethodSaving] = useState(false);
  const [iconUploading, setIconUploading] = useState(false);
  const iconInputRef = useRef<HTMLInputElement | null>(null);

  // settings
  const [feeAmount, setFeeAmount] = useState('');
  const [feeMessage, setFeeMessage] = useState('');
  const [feeSaving, setFeeSaving] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [engaging, setEngaging] = useState(false);

  // broadcast
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);

  const setTab = (next: TabKey) => {
    setActiveThread(null);
    setParams({ tab: next });
  };

  const load = useCallback(
    async (silent = false) => {
      if (!getToken()) {
        navigate('/', { replace: true });
        return;
      }
      if (silent) setRefreshing(true);
      try {
        const overview = await api.consoleOverview();
        setData(overview);
        setFeeAmount((current) => current || overview.support_fee.amount.toFixed(2));
        setFeeMessage((current) => current || overview.support_fee.message);
        setError('');
      } catch (err) {
        if (isAuthError(err)) {
          clearSession();
          navigate('/', { replace: true });
          return;
        }
        setError(errorText(err, 'The console could not load.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [navigate]
  );

  useEffect(() => {
    void api.track('/console').catch(() => undefined);
    reportLoadPerformance('/console');
    void load();
    void enableDeviceNotifications();
    const timer = window.setInterval(() => void load(true), 12000);
    return () => window.clearInterval(timer);
  }, [load]);

  const openThread = async (thread: ChatThread) => {
    setActiveThread(thread);
    setChatLoading(true);
    setMessages([]);
    try {
      const result = await api.consoleThread(thread.id);
      setActiveThread(result.thread);
      setMessages(result.messages || []);
      lastIdRef.current = (result.messages || []).reduce((max, item) => Math.max(max, item.id), 0);
    } catch (err) {
      toast.error(errorText(err, 'We could not open that conversation.'));
    } finally {
      setChatLoading(false);
    }
  };

  const pollThread = useCallback(async () => {
    if (!activeThread) return;
    try {
      const result = await api.chatPoll(lastIdRef.current, activeThread.id);
      if (result.messages?.length) {
        setMessages((current) => {
          const seen = new Set(current.map((item) => item.id));
          const fresh = result.messages.filter((item) => !seen.has(item.id));
          return fresh.length ? [...current, ...fresh] : current;
        });
        lastIdRef.current = result.messages.reduce(
          (max, item) => Math.max(max, item.id),
          lastIdRef.current
        );
      }
    } catch {
      /* transient */
    }
  }, [activeThread]);

  useEffect(() => {
    if (!activeThread) return;
    const timer = window.setInterval(() => void pollThread(), 4000);
    return () => window.clearInterval(timer);
  }, [activeThread, pollThread]);

  const sendReply = async (body: string, imageKey: string) => {
    if (!activeThread) return;
    const result = await api.consoleReply(activeThread.id, body, imageKey);
    setMessages((current) => [...current, result.message]);
    lastIdRef.current = Math.max(lastIdRef.current, result.message.id);
  };

  const toggleThread = async () => {
    if (!activeThread) return;
    const reopen = activeThread.status === 'closed';
    try {
      const result = await api.consoleCloseThread(activeThread.id, reopen);
      setActiveThread(result.thread);
      toast.success(reopen ? 'Conversation reopened.' : 'Conversation closed.');
      void load(true);
    } catch (err) {
      toast.error(errorText(err, 'We could not update that conversation.'));
    }
  };

  const saveBalance = async () => {
    if (!balanceTarget) return;
    const amount = Number(balanceAmount);
    if (!Number.isFinite(amount) || amount < 0) {
      toast.error('Enter a valid amount.');
      return;
    }
    setBalanceSaving(true);
    try {
      await api.consoleBalance(balanceTarget.id, balanceMode, amount, balanceNote);
      toast.success('Balance updated.');
      setBalanceTarget(null);
      setBalanceAmount('');
      setBalanceNote('');
      await load(true);
    } catch (err) {
      toast.error(errorText(err, 'The balance could not be updated.'));
    } finally {
      setBalanceSaving(false);
    }
  };

  const savePayout = async () => {
    if (!payoutTarget) return;
    setPayoutSaving(true);
    try {
      await api.consoleWithdrawal(payoutTarget.id, payoutStatus, payoutMessage);
      toast.success('Request updated.');
      setPayoutTarget(null);
      setPayoutMessage('');
      await load(true);
    } catch (err) {
      toast.error(errorText(err, 'The request could not be updated.'));
    } finally {
      setPayoutSaving(false);
    }
  };

  const uploadIcon = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !methodDraft) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Choose an image file.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error('Icons must be under 4 MB.');
      return;
    }
    setIconUploading(true);
    try {
      const key = await uploadMedia(file, 'icons');
      setMethodDraft({ ...methodDraft, icon_key: key });
      toast.success('Icon uploaded. Save to publish it.');
    } catch (err) {
      toast.error(errorText(err, 'The icon could not be uploaded.'));
    } finally {
      setIconUploading(false);
    }
  };

  const saveMethod = async () => {
    if (!methodDraft || !methodDraft.name.trim()) {
      toast.error('Give the option a name.');
      return;
    }
    setMethodSaving(true);
    try {
      await api.consoleMethod(methodDraft);
      toast.success('Option saved.');
      setMethodDraft(null);
      await load(true);
    } catch (err) {
      toast.error(errorText(err, 'The option could not be saved.'));
    } finally {
      setMethodSaving(false);
    }
  };

  const removeMethod = async (method: PayoutMethod) => {
    try {
      await api.consoleDeleteMethod(method.id);
      toast.success(`${method.name} removed.`);
      await load(true);
    } catch (err) {
      toast.error(errorText(err, 'The option could not be removed.'));
    }
  };

  const saveFee = async () => {
    const amount = Number(feeAmount);
    if (!Number.isFinite(amount) || amount < 0) {
      toast.error('Enter a valid fee amount.');
      return;
    }
    setFeeSaving(true);
    try {
      const result = await api.consoleFee(amount, feeMessage);
      setFeeAmount(result.support_fee.amount.toFixed(2));
      setFeeMessage(result.support_fee.message);
      toast.success('Members now see the updated fee.');
      await load(true);
    } catch (err) {
      toast.error(errorText(err, 'The fee could not be saved.'));
    } finally {
      setFeeSaving(false);
    }
  };

  const savePassword = async () => {
    if (newPassword.trim().length < 8) {
      toast.error('Use at least 8 characters for the new password.');
      return;
    }
    setPasswordSaving(true);
    try {
      await api.consolePassword(currentPassword, newPassword.trim());
      setCurrentPassword('');
      setNewPassword('');
      toast.success('Password changed. Use it the next time you sign in.');
    } catch (err) {
      toast.error(errorText(err, 'The password could not be changed.'));
    } finally {
      setPasswordSaving(false);
    }
  };

  const runEngagement = async () => {
    setEngaging(true);
    try {
      const result = await api.consoleEngage();
      toast.success(
        result.nudged > 0
          ? `Reminder sent to ${result.nudged} quiet member${result.nudged === 1 ? '' : 's'}.`
          : 'No members are due a reminder right now.'
      );
    } catch (err) {
      toast.error(errorText(err, 'The reminder sweep could not run.'));
    } finally {
      setEngaging(false);
    }
  };

  const sendBroadcast = async () => {
    if (!broadcastTitle.trim() || !broadcastBody.trim()) {
      toast.error('Add both a title and a message.');
      return;
    }
    setBroadcasting(true);
    try {
      const result = await api.consoleBroadcast(broadcastTitle.trim(), broadcastBody.trim());
      toast.success(`Sent to ${result.delivered_devices} of ${result.registered_devices} devices.`);
      setBroadcastTitle('');
      setBroadcastBody('');
    } catch (err) {
      toast.error(errorText(err, 'The announcement could not be sent.'));
    } finally {
      setBroadcasting(false);
    }
  };

  const toggleAccount = async (account: Account) => {
    const next = account.status === 'blocked' ? 'active' : 'blocked';
    try {
      await api.consoleAccountStatus(account.id, next);
      toast.success(next === 'blocked' ? 'Account placed on hold.' : 'Account reactivated.');
      await load(true);
    } catch (err) {
      toast.error(errorText(err, 'The account could not be updated.'));
    }
  };

  if (activeThread) {
    return (
      <AppShell
        title={activeThread.username || 'Conversation'}
        subtitle={activeThread.status === 'closed' ? 'Closed' : 'Open'}
        nav={CONSOLE_NAV}
        actions={
          <Button size="sm" variant="secondary" className="h-9" onClick={() => void toggleThread()}>
            {activeThread.status === 'closed' ? 'Reopen' : 'Close'}
          </Button>
        }
      >
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setActiveThread(null)}
            className="flex items-center gap-1.5 text-xs font-medium text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to inbox
          </button>
          <ChatPanel
            viewer="support"
            messages={messages}
            loading={chatLoading}
            disabled={activeThread.status === 'closed'}
            disabledHint="Reopen this conversation to reply."
            emptyTitle="No messages yet"
            emptyDescription="Start the conversation. You can attach an image and the member can view it full size."
            onSend={sendReply}
            onRefresh={pollThread}
            heightClass="h-[calc(100vh-300px)]"
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Support console"
      subtitle={`${BRAND} operations`}
      nav={CONSOLE_NAV}
      actions={
        <button
          type="button"
          onClick={() => void load(true)}
          aria-label="Refresh"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground transition-colors duration-150 active:bg-secondary/70 hover:md:bg-secondary/80"
        >
          <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
        </button>
      }
    >
      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-[72px] rounded-lg" />
            <Skeleton className="h-[72px] rounded-lg" />
            <Skeleton className="h-[72px] rounded-lg" />
            <Skeleton className="h-[72px] rounded-lg" />
          </div>
          <SectionSkeleton rows={4} />
        </div>
      ) : (
        <div className="space-y-5">
          {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}

          {data ? (
            <div className="grid grid-cols-2 gap-3">
              <StatCard label="Members" value={String(data.stats.users)} icon={Users} />
              <StatCard label="Unread chats" value={String(data.stats.unread_chats)} icon={MessagesSquare} />
              <StatCard label="Open payouts" value={String(data.stats.pending_withdrawals)} icon={Clock3} />
              <StatCard label="Held balance" value={money(data.stats.total_balance)} icon={Wallet} />
            </div>
          ) : null}

          <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)}>
            <TabsList className="grid w-full grid-cols-3 gap-1">
              <TabsTrigger value="chats" className="text-xs">
                Chats
              </TabsTrigger>
              <TabsTrigger value="users" className="text-xs">
                Members
              </TabsTrigger>
              <TabsTrigger value="visitors" className="text-xs">
                Visitors
              </TabsTrigger>
            </TabsList>
            <TabsList className="mt-1.5 grid w-full grid-cols-3 gap-1">
              <TabsTrigger value="withdrawals" className="text-xs">
                Payouts
              </TabsTrigger>
              <TabsTrigger value="methods" className="text-xs">
                Options
              </TabsTrigger>
              <TabsTrigger value="settings" className="text-xs">
                Settings
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {tab === 'chats' ? (
            <section className="space-y-2.5">
              {!data?.threads.length ? (
                <EmptyState
                  title="No conversations yet"
                  description="When a member sends a message it appears here instantly."
                />
              ) : (
                data.threads.map((thread) => (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => void openThread(thread)}
                    className="surface flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors duration-150 active:bg-secondary/50 hover:md:bg-secondary/30"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                      <MessagesSquare className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">{thread.username}</p>
                        {thread.status === 'closed' ? (
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                            Closed
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {thread.last_message || 'No messages yet'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[11px] text-muted-foreground">
                        {relativeTime(thread.last_message_at)}
                      </p>
                      {thread.unread_support > 0 ? (
                        <span className="mt-1 inline-flex min-w-[20px] justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                          {thread.unread_support}
                        </span>
                      ) : null}
                    </div>
                  </button>
                ))
              )}
            </section>
          ) : null}

          {tab === 'users' ? (
            <section className="space-y-2.5">
              {!data?.accounts.length ? (
                <EmptyState title="No members yet" description="New accounts appear here as they open." />
              ) : (
                data.accounts.map((account) => (
                  <div key={account.id} className="surface px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold">{account.username}</p>
                          {account.status === 'blocked' ? (
                            <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] text-destructive">
                              On hold
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {account.country || 'No country set'} · {account.currency || 'USD'} ·{' '}
                          {account.last_ip || 'unknown IP'}
                        </p>
                      </div>
                      <p className="num shrink-0 text-sm font-semibold">{money(account.balance)}</p>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-9 flex-1 gap-1.5 text-xs"
                        onClick={() => {
                          setBalanceTarget(account);
                          setBalanceMode('credit');
                          setBalanceAmount('');
                          setBalanceNote('');
                        }}
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Balance
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-9 flex-1 gap-1.5 text-xs"
                        onClick={() => void toggleAccount(account)}
                      >
                        <Ban className="h-3.5 w-3.5" />
                        {account.status === 'blocked' ? 'Reactivate' : 'Hold'}
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </section>
          ) : null}

          {tab === 'visitors' ? (
            <section className="space-y-2.5">
              {!data?.visitors.length ? (
                <EmptyState title="No visits recorded" description="Every app open is logged here by IP." />
              ) : (
                data.visitors.map((visitor) => (
                  <div key={visitor.id} className="surface flex items-center gap-3 px-4 py-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
                      <Globe2 className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="num truncate text-sm font-medium">{visitor.ip_address}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {visitor.username || 'Guest'} · {visitor.event} · {visitor.path}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="num text-sm font-semibold">{visitor.visit_count}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {relativeTime(visitor.last_seen_at)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </section>
          ) : null}

          {tab === 'withdrawals' ? (
            <section className="space-y-2.5">
              {!data?.withdrawals.length ? (
                <EmptyState
                  title="No cash out requests"
                  description="Member requests land here for review the moment they are submitted."
                />
              ) : (
                data.withdrawals.map((tx) => (
                  <div key={tx.id} className="surface px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <span
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
                          tx.status === 'completed'
                            ? 'bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]'
                            : tx.status === 'declined'
                              ? 'bg-destructive/15 text-destructive'
                              : 'bg-[hsl(var(--pending))]/15 text-[hsl(var(--pending))]'
                        )}
                      >
                        {tx.status === 'completed' ? (
                          <CheckCircle2 className="h-4.5 w-4.5" />
                        ) : tx.status === 'declined' ? (
                          <XCircle className="h-4.5 w-4.5" />
                        ) : (
                          <Clock3 className="h-4.5 w-4.5" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {tx.username} · {money(tx.amount)}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {tx.method} · {tx.destination}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {shortDate(tx.created_at)} · {tx.reference}
                        </p>
                      </div>
                    </div>
                    {tx.support_message ? (
                      <p className="mt-2.5 rounded-lg bg-secondary/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                        {tx.support_message}
                      </p>
                    ) : null}
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-3 h-9 w-full gap-1.5 text-xs"
                      onClick={() => {
                        setPayoutTarget(tx);
                        setPayoutStatus(tx.status);
                        setPayoutMessage(tx.support_message || '');
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Review request
                    </Button>
                  </div>
                ))
              )}
            </section>
          ) : null}

          {tab === 'methods' ? (
            <section className="space-y-3">
              <Button
                className="h-11 w-full gap-2 font-semibold"
                onClick={() => setMethodDraft({ ...EMPTY_METHOD })}
              >
                <Plus className="h-4 w-4" />
                Add an option
              </Button>
              <p className="px-1 text-xs leading-relaxed text-muted-foreground">
                Each option can appear on the deposit screen, the cash out screen, or both. The icon you
                set here is shown in both places.
              </p>
              {!data?.methods.length ? (
                <EmptyState
                  title="No options configured"
                  description="Add Bank Transfer, Cash App, PayPal or Bitcoin so members can move money."
                />
              ) : (
                data.methods.map((method) => (
                  <div key={method.id} className="surface px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <MethodIcon name={method.name} kind={method.kind} iconKey={method.icon_key} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold">{method.name}</p>
                          {!method.enabled ? (
                            <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                              Hidden
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {method.address_value || method.field_label}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {method.deposit_enabled ? (
                            <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] text-accent-foreground">
                              Deposit
                            </span>
                          ) : null}
                          {method.withdraw_enabled ? (
                            <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] text-accent-foreground">
                              Cash out
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-9 flex-1 gap-1.5 text-xs"
                        onClick={() => setMethodDraft({ ...method })}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-9 gap-1.5 px-3 text-xs text-destructive"
                        onClick={() => void removeMethod(method)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </section>
          ) : null}

          {tab === 'settings' ? (
            <section className="space-y-4">
              <div className="surface px-4 py-4">
                <div className="mb-3 flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-primary" />
                  <p className="micro-label !text-primary">Support fee members see</p>
                </div>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="fee-amount">Amount in US dollars</Label>
                    <Input
                      id="fee-amount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={feeAmount}
                      onChange={(event) => setFeeAmount(event.target.value)}
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fee-message">Message shown on the cash out and status screens</Label>
                    <Textarea
                      id="fee-message"
                      rows={5}
                      value={feeMessage}
                      onChange={(event) => setFeeMessage(event.target.value)}
                    />
                  </div>
                  <Button
                    className="h-11 w-full font-semibold"
                    disabled={feeSaving}
                    onClick={() => void saveFee()}
                  >
                    {feeSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Save fee
                  </Button>
                </div>
              </div>

              <div className="surface px-4 py-4">
                <div className="mb-3 flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-primary" />
                  <p className="micro-label !text-primary">Change your password</p>
                </div>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="current-password">Current password</Label>
                    <Input
                      id="current-password"
                      type="password"
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      autoComplete="current-password"
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="new-password">New password</Label>
                    <Input
                      id="new-password"
                      type="password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      autoComplete="new-password"
                      className="h-11"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Takes effect immediately on the live app. Use at least 8 characters.
                  </p>
                  <Button
                    className="h-11 w-full font-semibold"
                    disabled={passwordSaving}
                    onClick={() => void savePassword()}
                  >
                    {passwordSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Update password
                  </Button>
                </div>
              </div>

              <div className="surface px-4 py-4">
                <div className="mb-3 flex items-center gap-2">
                  <BellRing className="h-4 w-4 text-primary" />
                  <p className="micro-label !text-primary">Notifications and announcements</p>
                </div>
                <p className="mb-3 text-xs leading-relaxed text-muted-foreground">
                  {data?.stats.devices || 0} device{data?.stats.devices === 1 ? '' : 's'} are registered
                  for push. Quiet members are reminded automatically after five days — you can also run
                  the sweep now.
                </p>
                <Button
                  variant="secondary"
                  className="h-11 w-full gap-2 font-medium"
                  disabled={engaging}
                  onClick={() => void runEngagement()}
                >
                  {engaging ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
                  Remind quiet members now
                </Button>
                <div className="mt-4 space-y-3 border-t border-border pt-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="broadcast-title">Announcement title</Label>
                    <Input
                      id="broadcast-title"
                      value={broadcastTitle}
                      onChange={(event) => setBroadcastTitle(event.target.value)}
                      placeholder="Scheduled maintenance"
                      className="h-11"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="broadcast-body">Message</Label>
                    <Textarea
                      id="broadcast-body"
                      rows={4}
                      value={broadcastBody}
                      onChange={(event) => setBroadcastBody(event.target.value)}
                      placeholder="Tell every member what is happening."
                    />
                  </div>
                  <Button
                    className="h-11 w-full gap-2 font-semibold"
                    disabled={broadcasting}
                    onClick={() => void sendBroadcast()}
                  >
                    {broadcasting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Send to every member
                  </Button>
                </div>
              </div>

              <div className="surface px-4 py-4">
                <div className="mb-3 flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-primary" />
                  <p className="micro-label !text-primary">Load performance</p>
                </div>
                {!data?.performance.metrics.length ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    No samples yet. Real load times from member devices appear here automatically.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.performance.metrics.map((row) => (
                      <div
                        key={row.metric}
                        className="flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium">
                            {row.metric === 'first_paint_ms'
                              ? 'First paint'
                              : row.metric === 'dom_ready_ms'
                                ? 'Ready to use'
                                : row.metric}
                          </p>
                          <p className="text-[11px] text-muted-foreground">{row.samples} samples</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="num text-sm font-semibold">{Math.round(row.average_ms)} ms</p>
                          <p className="text-[11px] text-muted-foreground">
                            worst {Math.round(row.worst_ms)} ms
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ) : null}
        </div>
      )}

      {/* balance dialog */}
      <Dialog open={Boolean(balanceTarget)} onOpenChange={(open) => !open && setBalanceTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Adjust {balanceTarget?.username}&apos;s balance</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {(['credit', 'debit', 'set'] as const).map((mode) => (
                <Button
                  key={mode}
                  size="sm"
                  variant={balanceMode === mode ? 'default' : 'secondary'}
                  className="h-9 text-xs capitalize"
                  onClick={() => setBalanceMode(mode)}
                >
                  {mode}
                </Button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="balance-amount">Amount in US dollars</Label>
              <Input
                id="balance-amount"
                type="number"
                min="0"
                step="0.01"
                value={balanceAmount}
                onChange={(event) => setBalanceAmount(event.target.value)}
                className="h-11"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="balance-note">Note shown in their activity</Label>
              <Input
                id="balance-note"
                value={balanceNote}
                onChange={(event) => setBalanceNote(event.target.value)}
                placeholder="Reward credited"
                className="h-11"
              />
            </div>
          </div>
          <DialogFooter>
            <Button className="w-full" disabled={balanceSaving} onClick={() => void saveBalance()}>
              {balanceSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save balance
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* payout dialog */}
      <Dialog open={Boolean(payoutTarget)} onOpenChange={(open) => !open && setPayoutTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Review {payoutTarget?.reference}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {(['pending', 'completed', 'declined'] as const).map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant={payoutStatus === status ? 'default' : 'secondary'}
                  className="h-9 text-xs capitalize"
                  onClick={() => setPayoutStatus(status)}
                >
                  {status}
                </Button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payout-message">Message to the member</Label>
              <Textarea
                id="payout-message"
                rows={4}
                value={payoutMessage}
                onChange={(event) => setPayoutMessage(event.target.value)}
                placeholder="Explain the next step or confirm the transfer."
              />
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Marking a request as completed debits the amount from the member&apos;s balance.
            </p>
          </div>
          <DialogFooter>
            <Button className="w-full" disabled={payoutSaving} onClick={() => void savePayout()}>
              {payoutSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* method dialog */}
      <Dialog open={Boolean(methodDraft)} onOpenChange={(open) => !open && setMethodDraft(null)}>
        <DialogContent className="max-h-[88vh] max-w-sm overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{methodDraft?.id ? 'Edit option' : 'New option'}</DialogTitle>
          </DialogHeader>
          {methodDraft ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="method-name">Name</Label>
                <Input
                  id="method-name"
                  value={methodDraft.name}
                  onChange={(event) => setMethodDraft({ ...methodDraft, name: event.target.value })}
                  placeholder="Bitcoin"
                  className="h-11"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Icon</Label>
                <div className="flex items-center gap-3">
                  <MethodIcon
                    name={methodDraft.name || 'Option'}
                    kind={methodDraft.kind || 'custom'}
                    iconKey={methodDraft.icon_key}
                    className="h-12 w-12"
                  />
                  <div className="flex-1 space-y-2">
                    <input
                      ref={iconInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={uploadIcon}
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-9 w-full text-xs"
                      disabled={iconUploading}
                      onClick={() => iconInputRef.current?.click()}
                    >
                      {iconUploading ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      Upload icon
                    </Button>
                    {methodDraft.icon_key ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-8 w-full text-[11px]"
                        onClick={() => setMethodDraft({ ...methodDraft, icon_key: '' })}
                      >
                        Use default icon
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  {METHOD_ICON_LIBRARY.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      title={item.label}
                      onClick={() => setMethodDraft({ ...methodDraft, icon_key: item.url })}
                      className={cn(
                        'h-10 w-10 overflow-hidden rounded-lg border-2 transition-colors duration-150',
                        methodDraft.icon_key === item.url ? 'border-primary' : 'border-transparent'
                      )}
                    >
                      <img src={item.url} alt={item.label} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="method-address-label">Destination label</Label>
                <Input
                  id="method-address-label"
                  value={methodDraft.address_label || ''}
                  onChange={(event) =>
                    setMethodDraft({ ...methodDraft, address_label: event.target.value })
                  }
                  placeholder="Bitcoin wallet address"
                  className="h-11"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="method-address">Destination members pay into</Label>
                <Textarea
                  id="method-address"
                  rows={3}
                  value={methodDraft.address_value || ''}
                  onChange={(event) =>
                    setMethodDraft({ ...methodDraft, address_value: event.target.value })
                  }
                  placeholder="bc1q…"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="method-field-label">Cash out field label</Label>
                <Input
                  id="method-field-label"
                  value={methodDraft.field_label || ''}
                  onChange={(event) =>
                    setMethodDraft({ ...methodDraft, field_label: event.target.value })
                  }
                  placeholder="Your wallet address"
                  className="h-11"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="method-field-hint">Field hint</Label>
                <Input
                  id="method-field-hint"
                  value={methodDraft.field_hint || ''}
                  onChange={(event) =>
                    setMethodDraft({ ...methodDraft, field_hint: event.target.value })
                  }
                  placeholder="Paste your receiving address"
                  className="h-11"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="method-instructions">Instructions</Label>
                <Textarea
                  id="method-instructions"
                  rows={3}
                  value={methodDraft.instructions || ''}
                  onChange={(event) =>
                    setMethodDraft({ ...methodDraft, instructions: event.target.value })
                  }
                  placeholder="Send only on the Bitcoin network."
                />
              </div>

              <div className="space-y-2.5 rounded-lg bg-secondary/50 px-3 py-3">
                <div className="flex items-center justify-between">
                  <Label htmlFor="method-deposit" className="text-xs">
                    Show on deposit screen
                  </Label>
                  <Switch
                    id="method-deposit"
                    checked={Boolean(methodDraft.deposit_enabled)}
                    onCheckedChange={(checked) =>
                      setMethodDraft({ ...methodDraft, deposit_enabled: checked })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="method-withdraw" className="text-xs">
                    Show on cash out screen
                  </Label>
                  <Switch
                    id="method-withdraw"
                    checked={Boolean(methodDraft.withdraw_enabled)}
                    onCheckedChange={(checked) =>
                      setMethodDraft({ ...methodDraft, withdraw_enabled: checked })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="method-enabled" className="text-xs">
                    Visible to members
                  </Label>
                  <Switch
                    id="method-enabled"
                    checked={Boolean(methodDraft.enabled)}
                    onCheckedChange={(checked) => setMethodDraft({ ...methodDraft, enabled: checked })}
                  />
                </div>
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button className="w-full" disabled={methodSaving} onClick={() => void saveMethod()}>
              {methodSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save option
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}