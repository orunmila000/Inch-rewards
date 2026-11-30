/**
 * Post-confirmation screen. Support writes a message against the request and it
 * appears here, together with the live support fee, while it is being processed.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Clock3, Headphones, Info, MessageSquareQuote, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { AppShell, ErrorState, Skeleton, USER_NAV } from '@/components/AppShell';
import {
  Account,
  SupportFee,
  Transaction,
  api,
  clearSession,
  currencyOf,
  errorText,
  getToken,
  isAuthError,
  localMoney,
  money,
  shortDate,
  shortTime,
  showsLocalCurrency,
} from '@/lib/portal';

const STATUS_VIEW: Record<
  string,
  { icon: typeof Clock3; label: string; blurb: string; tone: string }
> = {
  pending: {
    icon: Clock3,
    label: 'Being processed',
    blurb: 'An agent is reviewing this request. You will be notified the moment it moves.',
    tone: 'text-[hsl(var(--pending))] bg-[hsl(var(--pending))]/12',
  },
  completed: {
    icon: CheckCircle2,
    label: 'Sent',
    blurb: 'This payout has been sent to the destination you provided.',
    tone: 'text-[hsl(var(--success))] bg-[hsl(var(--success))]/12',
  },
  declined: {
    icon: XCircle,
    label: 'Declined',
    blurb: 'This request was not approved. Our team can explain the next step.',
    tone: 'text-destructive bg-destructive/12',
  },
};

export default function WithdrawStatus() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [fee, setFee] = useState<SupportFee | null>(null);

  const load = useCallback(async () => {
    if (!getToken()) {
      navigate('/', { replace: true });
      return;
    }
    const numericId = Number(id);
    if (!numericId) {
      setError('We could not find that request.');
      setLoading(false);
      return;
    }
    try {
      const data = await api.transaction(numericId);
      setTransaction(data.transaction);
      setAccount(data.account);
      setFee(data.support_fee);
      setError('');
    } catch (err) {
      if (isAuthError(err)) {
        clearSession();
        navigate('/', { replace: true });
        return;
      }
      setError(errorText(err, 'We could not load that request.'));
    } finally {
      setLoading(false);
    }
  }, [id, navigate]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    return () => window.clearInterval(timer);
  }, [load]);

  const view = STATUS_VIEW[transaction?.status || 'pending'] || STATUS_VIEW.pending;
  const StatusIcon = view.icon;
  const currency = currencyOf(account);
  const dual = showsLocalCurrency(account);

  return (
    <AppShell
      title="Cash out status"
      subtitle={transaction?.reference || 'Request details'}
      nav={USER_NAV}
      showBack
      backTo="/dashboard"
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-[168px] w-full rounded-lg" />
          <Skeleton className="h-[128px] w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : transaction ? (
        <div className="space-y-5">
          <section className="surface flex flex-col items-center px-5 py-7 text-center">
            <span className={cn('mb-4 flex h-14 w-14 items-center justify-center rounded-full', view.tone)}>
              <StatusIcon className="h-7 w-7" />
            </span>
            <p className="num text-[28px] font-semibold leading-none">{money(transaction.amount)}</p>
            {dual ? (
              <p className="num mt-1.5 text-xs text-muted-foreground">
                {localMoney(transaction.amount, currency)} {currency.code}
              </p>
            ) : null}
            <p className="mt-3 text-sm font-semibold">{view.label}</p>
            <p className="mt-1.5 max-w-[34ch] text-xs leading-relaxed text-muted-foreground">
              {view.blurb}
            </p>
          </section>

          <section className="surface divide-y divide-border">
            <div className="flex items-center justify-between px-4 py-3.5">
              <p className="text-xs text-muted-foreground">Destination</p>
              <p className="text-sm font-medium">{transaction.method}</p>
            </div>
            <div className="flex items-start justify-between gap-4 px-4 py-3.5">
              <p className="shrink-0 text-xs text-muted-foreground">Sent to</p>
              <p className="num min-w-0 break-all text-right text-sm font-medium">
                {transaction.destination || '—'}
              </p>
            </div>
            <div className="flex items-center justify-between px-4 py-3.5">
              <p className="text-xs text-muted-foreground">Reference</p>
              <p className="num text-sm font-medium">{transaction.reference}</p>
            </div>
            <div className="flex items-center justify-between px-4 py-3.5">
              <p className="text-xs text-muted-foreground">Requested</p>
              <p className="text-sm font-medium">
                {shortDate(transaction.created_at)} · {shortTime(transaction.created_at)}
              </p>
            </div>
          </section>

          {transaction.support_message ? (
            <section className="rounded-lg border border-primary/30 bg-primary/5 px-4 py-4">
              <div className="mb-2 flex items-center gap-2">
                <MessageSquareQuote className="h-4 w-4 text-primary" />
                <p className="micro-label !text-primary">Message from our team</p>
              </div>
              <p className="text-[13px] leading-relaxed">{transaction.support_message}</p>
            </section>
          ) : null}

          {fee && transaction.status !== 'declined' ? (
            <section className="rounded-lg border border-border bg-card px-4 py-4">
              <div className="mb-1.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Info className="h-4 w-4 text-primary" />
                  <p className="micro-label !text-primary">Support fee</p>
                </div>
                <p className="num text-sm font-semibold">{money(fee.amount)}</p>
              </div>
              <p className="text-[13px] leading-relaxed text-muted-foreground">{fee.message}</p>
            </section>
          ) : null}

          <Button
            className="h-12 w-full gap-2 text-base font-semibold"
            onClick={() => navigate('/support')}
          >
            <Headphones className="h-4.5 w-4.5" />
            Contact support
          </Button>
        </div>
      ) : null}
    </AppShell>
  );
}