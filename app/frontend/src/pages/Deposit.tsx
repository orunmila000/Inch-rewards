/**
 * Add funds. Lists every destination support has published — bank, Cash App,
 * PayPal, Bitcoin — with copy-to-clipboard and a clear three-step explanation
 * of how the balance is updated once the transfer lands.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, Headphones, Info, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { AppShell, EmptyState, ErrorState, Skeleton, USER_NAV } from '@/components/AppShell';
import MethodIcon from '@/components/MethodIcon';
import {
  ASSETS,
  BRAND,
  PayoutMethod,
  api,
  clearSession,
  errorText,
  getToken,
  isAuthError,
  reportLoadPerformance,
} from '@/lib/portal';

export default function Deposit() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [methods, setMethods] = useState<PayoutMethod[]>([]);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!getToken()) {
      navigate('/', { replace: true });
      return;
    }
    try {
      const data = await api.methods();
      setMethods(data.deposit_methods || []);
      setError('');
    } catch (err) {
      if (isAuthError(err)) {
        clearSession();
        navigate('/', { replace: true });
        return;
      }
      setError(errorText(err, 'We could not load the deposit details.'));
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    void api.track('/deposit').catch(() => undefined);
    reportLoadPerformance('/deposit');
    void load();
  }, [load]);

  const copy = async (method: PayoutMethod) => {
    if (!method.address_value) return;
    try {
      await navigator.clipboard.writeText(method.address_value);
      setCopiedId(method.id);
      toast.success(`${method.address_label || method.name} copied.`);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error('Copy is blocked in this browser. Select the text manually.');
    }
  };

  const withAddress = methods.filter((method) => method.address_value);

  return (
    <AppShell
      title="Add funds"
      subtitle={`Top up your ${BRAND} balance`}
      nav={USER_NAV}
      showBack
      backTo="/dashboard"
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-[140px] w-full rounded-lg" />
          <Skeleton className="h-3 w-36" />
          <Skeleton className="h-[64px] w-full rounded-lg" />
          <Skeleton className="h-[64px] w-full rounded-lg" />
          <Skeleton className="h-[64px] w-full rounded-lg" />
        </div>
      ) : (
        <div className="space-y-5">
          {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}

          <section className="surface flex items-center gap-4 px-4 py-4">
            <img
              src={ASSETS.deposit}
              alt=""
              loading="lazy"
              className="h-16 w-16 shrink-0 rounded-lg object-cover opacity-90"
            />
            <div>
              <h2 className="text-base">Every transfer is checked and credited</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Send your payment to one of the destinations below and share the receipt in chat. Once
                the payment is confirmed, your balance updates automatically and you get a
                notification — no extra steps.
              </p>
            </div>
          </section>

          {withAddress.length === 0 ? (
            <EmptyState
              title="Deposit details are being refreshed"
              description="No funding destination is published right now. Message our team and an agent will send you the current details straight away."
              action={
                <Button variant="secondary" onClick={() => navigate('/support')}>
                  Message support
                </Button>
              }
            />
          ) : (
            <section>
              <p className="micro-label mb-3">Choose how you want to pay</p>
              <Accordion type="single" collapsible className="space-y-2.5">
                {withAddress.map((method) => (
                  <AccordionItem
                    key={method.id}
                    value={String(method.id)}
                    className="surface overflow-hidden border-b"
                  >
                    <AccordionTrigger className="px-4 py-3.5 text-sm font-semibold hover:no-underline">
                      <span className="flex items-center gap-3">
                        <MethodIcon name={method.name} kind={method.kind} iconKey={method.icon_key} />
                        {method.name}
                      </span>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4">
                      <p className="micro-label mb-1.5">
                        {method.address_label || 'Payment destination'}
                      </p>
                      <div className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2.5">
                        <span className="num min-w-0 flex-1 break-all text-sm font-medium">
                          {method.address_value}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copy(method)}
                          aria-label="Copy payment destination"
                          className="shrink-0 text-muted-foreground transition-colors duration-150 hover:md:text-foreground"
                        >
                          {copiedId === method.id ? (
                            <Check className="h-4 w-4 text-[hsl(var(--success))]" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {method.instructions ? (
                        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                          {method.instructions}
                        </p>
                      ) : null}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </section>
          )}

          <section className="rounded-lg border border-border bg-card px-4 py-4">
            <div className="mb-2 flex items-center gap-2">
              <Info className="h-4 w-4 text-primary" />
              <p className="micro-label !text-primary">How it works</p>
            </div>
            <ol className="space-y-2 text-[13px] leading-relaxed text-muted-foreground">
              <li>1. Send the amount you want to add to the destination above.</li>
              <li>2. Open chat and attach a screenshot of your payment receipt.</li>
              <li>
                3. Once your payment is confirmed, your balance updates and you receive a
                notification.
              </li>
            </ol>
            <Button className="mt-4 h-11 w-full gap-2 font-semibold" onClick={() => navigate('/support')}>
              <Headphones className="h-4 w-4" />
              Share my receipt
            </Button>
          </section>

          <div className="flex items-start gap-2.5 px-1">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Only use the destinations shown inside {BRAND}. Our team will never ask you to send
              money anywhere else.
            </p>
          </div>
        </div>
      )}
    </AppShell>
  );
}