/**
 * Cash out flow: pick a destination -> enter amount and details -> review ->
 * the status screen. The support fee shown here is the live value support
 * staff maintain, so members always read the current terms before confirming.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Globe2, Info, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { AppShell, EmptyState, ErrorState, Skeleton, USER_NAV } from '@/components/AppShell';
import MethodIcon from '@/components/MethodIcon';
import {
  Account,
  PayoutMethod,
  SupportFee,
  api,
  clearSession,
  currencyOf,
  errorText,
  getToken,
  isAuthError,
  localMoney,
  money,
  reportLoadPerformance,
  showsLocalCurrency,
} from '@/lib/portal';

type Step = 'method' | 'details' | 'confirm';

export default function Withdraw() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [methods, setMethods] = useState<PayoutMethod[]>([]);
  const [account, setAccount] = useState<Account | null>(null);
  const [fee, setFee] = useState<SupportFee | null>(null);
  const [balance, setBalance] = useState(0);
  const [pending, setPending] = useState(0);
  const [step, setStep] = useState<Step>('method');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [destination, setDestination] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!getToken()) {
      navigate('/', { replace: true });
      return;
    }
    try {
      const data = await api.dashboard();
      if (data.account.role === 'admin') {
        navigate('/console', { replace: true });
        return;
      }
      setMethods(data.methods || []);
      setAccount(data.account);
      setFee(data.support_fee);
      setBalance(data.account.balance);
      setPending(data.pending_total || 0);
      setError('');
    } catch (err) {
      if (isAuthError(err)) {
        clearSession();
        navigate('/', { replace: true });
        return;
      }
      setError(errorText(err, 'We could not load your cash out options.'));
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    void api.track('/withdraw').catch(() => undefined);
    reportLoadPerformance('/withdraw');
    void load();
  }, [load]);

  const available = Math.max(0, balance - pending);
  const view = currencyOf(account);
  const dual = showsLocalCurrency(account);
  const selected = useMemo(
    () => methods.find((method) => method.id === selectedId) || null,
    [methods, selectedId]
  );
  const numericAmount = Number(amount || 0);

  const goToDetails = (method: PayoutMethod) => {
    setSelectedId(method.id);
    setDestination('');
    setAmount('');
    setFormError('');
    setStep('details');
  };

  const validateDetails = () => {
    if (!selected) return false;
    if (!numericAmount || numericAmount <= 0) {
      setFormError('Enter the amount you want to cash out.');
      return false;
    }
    if (numericAmount > available) {
      setFormError(`You can cash out up to ${money(available)} right now.`);
      return false;
    }
    if (!destination.trim()) {
      setFormError(`Enter your ${(selected.field_label || 'account details').toLowerCase()}.`);
      return false;
    }
    setFormError('');
    return true;
  };

  const confirm = async () => {
    if (!selected) return;
    setSubmitting(true);
    try {
      const data = await api.withdraw(selected.id, numericAmount, destination.trim());
      toast.success('Your cash out request is in.');
      navigate(`/withdraw/status/${data.transaction.id}`, { replace: true });
    } catch (err) {
      if (isAuthError(err)) {
        clearSession();
        navigate('/', { replace: true });
        return;
      }
      setFormError(errorText(err, 'We could not submit your request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const subtitle =
    step === 'method'
      ? 'Where should the money go?'
      : step === 'details'
        ? selected?.name || 'Enter your details'
        : 'Check and confirm';

  return (
    <AppShell
      title="Cash out"
      subtitle={subtitle}
      nav={USER_NAV}
      showBack
      backTo={step === 'method' ? '/dashboard' : undefined}
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-[84px] w-full rounded-lg" />
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-[68px] w-full rounded-lg" />
          <Skeleton className="h-[68px] w-full rounded-lg" />
          <Skeleton className="h-[68px] w-full rounded-lg" />
        </div>
      ) : (
        <div className="space-y-5">
          {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}

          <section className="surface px-4 py-4">
            <p className="micro-label">Available to cash out</p>
            <p className="num mt-1.5 text-2xl font-semibold leading-none">{money(available)}</p>
            {dual ? (
              <p className="num mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Globe2 className="h-3 w-3" />
                {localMoney(available, view)} {view.code}
              </p>
            ) : null}
            {pending > 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {money(pending)} is already being processed.
              </p>
            ) : null}
          </section>

          {step === 'method' ? (
            methods.length === 0 ? (
              <EmptyState
                title="No cash out options right now"
                description="Our team is updating the available destinations. Message support and an agent will arrange your payout directly."
                action={
                  <Button variant="secondary" onClick={() => navigate('/support')}>
                    Message support
                  </Button>
                }
              />
            ) : (
              <section>
                <p className="micro-label mb-3">Choose a destination</p>
                <div className="space-y-2.5">
                  {methods.map((method) => (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => goToDetails(method)}
                      className="surface flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors duration-150 active:bg-secondary/50 hover:md:bg-secondary/30"
                    >
                      <MethodIcon name={method.name} kind={method.kind} iconKey={method.icon_key} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{method.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {method.field_hint || method.field_label || 'Enter your details next'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )
          ) : null}

          {step === 'details' && selected ? (
            <section className="space-y-4">
              <div className="surface flex items-center gap-3 px-4 py-3.5">
                <MethodIcon name={selected.name} kind={selected.kind} iconKey={selected.icon_key} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{selected.name}</p>
                  <p className="text-xs text-muted-foreground">Selected destination</p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('method')}
                  className="shrink-0 text-xs font-medium text-primary"
                >
                  Change
                </button>
              </div>

              <div className="space-y-2">
                <Label htmlFor="amount">Amount in US dollars</Label>
                <Input
                  id="amount"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                  className="h-12 text-base"
                />
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    {dual && numericAmount > 0
                      ? `About ${localMoney(numericAmount, view)} ${view.code}`
                      : `Up to ${money(available)}`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setAmount(String(available.toFixed(2)))}
                    className="text-xs font-medium text-primary"
                  >
                    Use full amount
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="destination">{selected.field_label || 'Account details'}</Label>
                <Input
                  id="destination"
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  placeholder={selected.field_hint || 'Enter your details'}
                  className="h-12 text-base"
                />
                {selected.instructions ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {selected.instructions}
                  </p>
                ) : null}
              </div>

              {formError ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3">
                  <p className="text-sm text-destructive-foreground">{formError}</p>
                </div>
              ) : null}

              <Button
                className="h-12 w-full text-base font-semibold"
                onClick={() => {
                  if (validateDetails()) setStep('confirm');
                }}
              >
                Review request
              </Button>
            </section>
          ) : null}

          {step === 'confirm' && selected ? (
            <section className="space-y-4">
              <div className="surface divide-y divide-border">
                <div className="flex items-center justify-between px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Amount</p>
                  <div className="text-right">
                    <p className="num text-sm font-semibold">{money(numericAmount)}</p>
                    {dual ? (
                      <p className="num text-[11px] text-muted-foreground">
                        {localMoney(numericAmount, view)} {view.code}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center justify-between px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Destination</p>
                  <p className="text-sm font-medium">{selected.name}</p>
                </div>
                <div className="flex items-start justify-between gap-4 px-4 py-3.5">
                  <p className="shrink-0 text-xs text-muted-foreground">
                    {selected.field_label || 'Details'}
                  </p>
                  <p className="num min-w-0 break-all text-right text-sm font-medium">
                    {destination}
                  </p>
                </div>
                <div className="flex items-center justify-between px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Remaining balance</p>
                  <p className="num text-sm font-medium">{money(available - numericAmount)}</p>
                </div>
              </div>

              {fee ? (
                <div className="rounded-lg border border-border bg-card px-4 py-4">
                  <div className="mb-1.5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Info className="h-4 w-4 text-primary" />
                      <p className="micro-label !text-primary">Support fee</p>
                    </div>
                    <p className="num text-sm font-semibold">{money(fee.amount)}</p>
                  </div>
                  <p className="text-[13px] leading-relaxed text-muted-foreground">{fee.message}</p>
                </div>
              ) : null}

              {formError ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3">
                  <p className="text-sm text-destructive-foreground">{formError}</p>
                </div>
              ) : null}

              <div className="space-y-2.5">
                <Button
                  className="h-12 w-full gap-2 text-base font-semibold"
                  disabled={submitting}
                  onClick={() => void confirm()}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Submitting…
                    </>
                  ) : (
                    <>
                      <Check className="h-4.5 w-4.5" />
                      Confirm cash out
                    </>
                  )}
                </Button>
                <Button
                  variant="secondary"
                  className={cn('h-11 w-full font-medium')}
                  disabled={submitting}
                  onClick={() => setStep('details')}
                >
                  Go back and edit
                </Button>
              </div>
            </section>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}