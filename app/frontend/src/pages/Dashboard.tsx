/**
 * Member home. Shows the authoritative USD balance, the member's own currency
 * when they are outside the United States, and the shortcuts to move money.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownToLine,
  ArrowUpRight,
  Clock3,
  Eye,
  EyeOff,
  Globe2,
  Plus,
  RefreshCw,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { AppShell, EmptyState, ErrorState, Skeleton, USER_NAV } from '@/components/AppShell';
import {
  Account,
  BRAND,
  Transaction,
  api,
  clearSession,
  currencyOf,
  enableDeviceNotifications,
  errorText,
  getToken,
  isAuthError,
  localMoney,
  money,
  reportLoadPerformance,
  shortDate,
  showsLocalCurrency,
} from '@/lib/portal';

function StatusChip({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string }> = {
    completed: { label: 'Completed', className: 'bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]' },
    pending: { label: 'In progress', className: 'bg-[hsl(var(--pending))]/15 text-[hsl(var(--pending))]' },
    declined: { label: 'Declined', className: 'bg-destructive/15 text-destructive' },
  };
  const entry = map[status] || { label: status, className: 'bg-secondary text-secondary-foreground' };
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', entry.className)}>
      {entry.label}
    </span>
  );
}

export function TransactionRow({
  transaction,
  onClick,
}: {
  transaction: Transaction;
  onClick?: () => void;
}) {
  const outgoing = transaction.kind === 'withdrawal' || transaction.kind === 'adjustment';
  const Icon =
    transaction.status === 'declined'
      ? XCircle
      : transaction.status === 'pending'
        ? Clock3
        : outgoing
          ? ArrowUpRight
          : TrendingUp;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        'surface flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors duration-150',
        onClick && 'active:bg-secondary/50 hover:md:bg-secondary/30'
      )}
    >
      <span
        className={cn(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
          outgoing ? 'bg-secondary text-foreground' : 'bg-[hsl(var(--success))]/15 text-[hsl(var(--success))]'
        )}
      >
        <Icon className="h-4.5 w-4.5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{transaction.note || transaction.method}</p>
        <p className="truncate text-xs text-muted-foreground">
          {shortDate(transaction.created_at)} · {transaction.reference}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn('num text-sm font-semibold', outgoing ? 'text-foreground' : 'text-[hsl(var(--success))]')}>
          {outgoing ? '−' : '+'}
          {money(transaction.amount)}
        </p>
        <div className="mt-1 flex justify-end">
          <StatusChip status={transaction.status} />
        </div>
      </div>
    </button>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [pending, setPending] = useState(0);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  const load = useCallback(
    async (silent = false) => {
      if (!getToken()) {
        navigate('/', { replace: true });
        return;
      }
      if (silent) setRefreshing(true);
      try {
        const data = await api.dashboard();
        if (data.account.role === 'admin') {
          navigate('/console', { replace: true });
          return;
        }
        setAccount(data.account);
        setPending(data.pending_total || 0);
        setTransactions(data.transactions || []);
        setError('');
      } catch (err) {
        if (isAuthError(err)) {
          clearSession();
          navigate('/', { replace: true });
          return;
        }
        setError(errorText(err, 'We could not load your account right now.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [navigate]
  );

  useEffect(() => {
    void api.track('/dashboard').catch(() => undefined);
    reportLoadPerformance('/dashboard');
    void load();
    void enableDeviceNotifications();
    const timer = window.setInterval(() => void load(true), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const balance = account?.balance ?? 0;
  const available = Math.max(0, balance - pending);
  const view = currencyOf(account);
  const dual = showsLocalCurrency(account);

  return (
    <AppShell
      title={loading ? 'Loading…' : `Hi, ${account?.username || ''}`}
      subtitle={`${BRAND} account`}
      nav={USER_NAV}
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
        <div className="space-y-5">
          <Skeleton className="h-[190px] w-full rounded-lg" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-[52px] rounded-lg" />
            <Skeleton className="h-[52px] rounded-lg" />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-[74px] w-full rounded-lg" />
            <Skeleton className="h-[74px] w-full rounded-lg" />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}

          <section className="balance-panel relative overflow-hidden rounded-lg border border-border/60 px-5 py-6">
            <div className="flex items-center justify-between">
              <p className="micro-label">Total balance</p>
              <button
                type="button"
                onClick={() => setHidden((value) => !value)}
                aria-label={hidden ? 'Show balance' : 'Hide balance'}
                className="text-muted-foreground transition-colors duration-150 hover:md:text-foreground"
              >
                {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="num mt-2 text-[34px] font-semibold leading-none tracking-tight">
              {hidden ? '••••••' : money(balance)}
            </p>
            {dual ? (
              <p className="num mt-2 flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                <Globe2 className="h-3.5 w-3.5" />
                {hidden ? '••••••' : `${localMoney(balance, view)} ${view.code}`}
              </p>
            ) : null}
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-white/10 pt-4">
              <div>
                <p className="micro-label">Available now</p>
                <p className="num mt-1 text-sm font-medium">{hidden ? '••••' : money(available)}</p>
                {dual ? (
                  <p className="num mt-0.5 text-[11px] text-muted-foreground">
                    {hidden ? '••••' : localMoney(available, view)}
                  </p>
                ) : null}
              </div>
              <div>
                <p className="micro-label">Being processed</p>
                <p className="num mt-1 text-sm font-medium text-[hsl(var(--pending))]">
                  {hidden ? '••••' : money(pending)}
                </p>
                {dual ? (
                  <p className="num mt-0.5 text-[11px] text-muted-foreground">
                    {hidden ? '••••' : localMoney(pending, view)}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <Button
              onClick={() => navigate('/deposit')}
              variant="secondary"
              className="h-[52px] justify-center gap-2 text-[15px] font-semibold"
            >
              <Plus className="h-4.5 w-4.5" />
              Add funds
            </Button>
            <Button
              onClick={() => navigate('/withdraw')}
              className="h-[52px] justify-center gap-2 text-[15px] font-semibold"
            >
              <ArrowDownToLine className="h-4.5 w-4.5" />
              Cash out
            </Button>
          </div>

          <section className="surface px-4 py-3.5">
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              {dual
                ? `Amounts are held in US dollars. The ${view.code} figure is a live guide so you always know what your balance is worth at home.`
                : 'Amounts are held and paid out in US dollars.'}
            </p>
          </section>

          <section>
            <p className="micro-label mb-3">Activity</p>
            {transactions.length === 0 ? (
              <EmptyState
                title="Nothing here yet"
                description="Your reward credits, deposits and cash outs will appear in this list as they happen."
              />
            ) : (
              <div className="space-y-2.5">
                {transactions.map((transaction) => (
                  <TransactionRow
                    key={transaction.id}
                    transaction={transaction}
                    onClick={
                      transaction.kind === 'withdrawal'
                        ? () => navigate(`/withdraw/status/${transaction.id}`)
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}