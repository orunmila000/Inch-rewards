/**
 * Member profile: identity, country/currency preference, notification
 * permission and sign out. No internal identifiers are shown here.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, CircleUser, Globe2, Loader2, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AppShell, ErrorState, Skeleton, USER_NAV } from '@/components/AppShell';
import {
  Account,
  BRAND,
  CountryOption,
  api,
  clearSession,
  currencyOf,
  enableDeviceNotifications,
  errorText,
  getToken,
  isAuthError,
  localMoney,
  money,
  setPendingCountry,
  shortDate,
  showsLocalCurrency,
} from '@/lib/portal';

export default function Profile() {
  const navigate = useNavigate();
  const [account, setAccount] = useState<Account | null>(null);
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [enabling, setEnabling] = useState(false);
  const [savingRegion, setSavingRegion] = useState(false);
  const [pushState, setPushState] = useState<'granted' | 'denied' | 'default' | 'unsupported'>(
    typeof window !== 'undefined' && 'Notification' in window
      ? (Notification.permission as 'granted' | 'denied' | 'default')
      : 'unsupported'
  );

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
      setAccount(data.account);
      setCountries(data.countries || []);
      setError('');
    } catch (err) {
      if (isAuthError(err)) {
        clearSession();
        navigate('/', { replace: true });
        return;
      }
      setError(errorText(err, 'We could not load your profile.'));
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    void load();
  }, [load]);

  const view = currencyOf(account);
  const dual = showsLocalCurrency(account);
  const selectedCountry = useMemo(
    () => countries.find((option) => option.country === account?.country) || null,
    [countries, account]
  );

  const saveRegion = async (country: string) => {
    setSavingRegion(true);
    try {
      const data = await api.region(country);
      setAccount(data.account);
      setPendingCountry(country);
      toast.success(
        data.account.currency === 'USD'
          ? 'Amounts will show in US dollars.'
          : `Amounts will also show in ${data.account.currency}.`
      );
    } catch (err) {
      toast.error(errorText(err, 'We could not save your country.'));
    } finally {
      setSavingRegion(false);
    }
  };

  const turnOnNotifications = async () => {
    setEnabling(true);
    const result = await enableDeviceNotifications();
    setEnabling(false);
    if (result === 'granted') {
      setPushState('granted');
      toast.success('Device notifications are on.');
    } else if (result === 'denied') {
      setPushState('denied');
      toast.error('Notifications are blocked in your browser settings.');
    } else {
      setPushState('unsupported');
      toast.error('This browser cannot deliver device notifications.');
    }
  };

  const signOut = () => {
    clearSession();
    toast.success('Signed out.');
    navigate('/', { replace: true });
  };

  return (
    <AppShell
      title="Profile"
      subtitle="Your details and preferences"
      nav={USER_NAV}
      showBack
      backTo="/dashboard"
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-[120px] w-full rounded-lg" />
          <Skeleton className="h-[104px] w-full rounded-lg" />
          <Skeleton className="h-[104px] w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : account ? (
        <div className="space-y-5">
          <section className="surface flex items-center gap-4 px-4 py-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <CircleUser className="h-7 w-7" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{account.username}</p>
              <p className="text-xs text-muted-foreground">
                Member since {shortDate(account.created_at)}
              </p>
            </div>
          </section>

          <section className="surface px-4 py-4">
            <p className="micro-label">Current balance</p>
            <p className="num mt-1.5 text-2xl font-semibold leading-none">{money(account.balance)}</p>
            {dual ? (
              <p className="num mt-1.5 text-xs text-muted-foreground">
                {localMoney(account.balance, view)} {view.code}
              </p>
            ) : null}
          </section>

          <section className="surface px-4 py-4">
            <div className="mb-3 flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-primary" />
              <p className="micro-label !text-primary">Country and currency</p>
            </div>
            <Select
              value={account.country || ''}
              onValueChange={(value) => void saveRegion(value)}
              disabled={savingRegion}
            >
              <SelectTrigger className="h-12 text-base">
                <SelectValue placeholder="Choose your country" />
              </SelectTrigger>
              <SelectContent className="max-h-[320px]">
                {countries.map((option) => (
                  <SelectItem key={option.country} value={option.country}>
                    {option.country} · {option.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-2.5 flex items-center gap-1.5 text-xs leading-relaxed text-muted-foreground">
              {savingRegion ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
              {selectedCountry && selectedCountry.code !== 'USD'
                ? `Every amount is shown in US dollars and in ${selectedCountry.code} (${selectedCountry.symbol}).`
                : selectedCountry
                  ? 'Every amount is shown in US dollars.'
                  : 'Pick your country to see amounts in your own currency too.'}
            </p>
          </section>

          <section className="surface px-4 py-4">
            <div className="mb-2 flex items-center gap-2">
              <BellRing className="h-4 w-4 text-primary" />
              <p className="micro-label !text-primary">Notifications</p>
            </div>
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              {pushState === 'granted'
                ? `This device receives balance updates, cash out progress and support replies — even when ${BRAND} is closed.`
                : pushState === 'denied'
                  ? 'Notifications are blocked. Allow them for this site in your browser settings to receive updates.'
                  : 'Turn on notifications so your phone tells you when your balance or a payout changes.'}
            </p>
            {pushState !== 'granted' ? (
              <Button
                variant="secondary"
                className="mt-3 h-11 w-full gap-2 font-medium"
                disabled={enabling || pushState === 'unsupported'}
                onClick={() => void turnOnNotifications()}
              >
                <Smartphone className="h-4 w-4" />
                {enabling ? 'Turning on…' : 'Turn on notifications'}
              </Button>
            ) : null}
          </section>

          <div className="flex items-start gap-2.5 px-1">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Your balance and payout records are held securely on our servers. Only you and our
              support team can see them.
            </p>
          </div>

          <Button variant="secondary" className="h-12 w-full gap-2 font-medium" onClick={signOut}>
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      ) : null}
    </AppShell>
  );
}