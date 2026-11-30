/**
 * Shared entry screen. Everyone enters a name and a password here — the server
 * decides whether that resolves to a member account or the support console.
 * Members outside the United States also pick their country so every balance is
 * shown in USD and in their own currency.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BellRing,
  Check,
  Eye,
  EyeOff,
  Globe2,
  Headphones,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  UserRound,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ASSETS,
  BRAND,
  CountryOption,
  api,
  clearSession,
  enableDeviceNotifications,
  errorText,
  getPendingCountry,
  getToken,
  reportLoadPerformance,
  setPendingCountry,
  setToken,
} from '@/lib/portal';

const HIGHLIGHTS = [
  {
    icon: Wallet,
    title: 'Your balance, always current',
    body: 'Every reward credit, deposit and cash out is recorded on our servers and reflected the moment it changes.',
  },
  {
    icon: Globe2,
    title: 'Built for every country',
    body: 'Choose where you are and see your balance in US dollars alongside your own currency.',
  },
  {
    icon: Headphones,
    title: 'A real person, any hour',
    body: 'Message our support team directly in the app and share screenshots when it helps.',
  },
  {
    icon: BellRing,
    title: 'Never miss an update',
    body: 'Install the app and your phone stays informed about balances, payouts and replies.',
  },
];

export default function Index() {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState(getPendingCountry());
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [reveal, setReveal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      void api.track('/').catch(() => undefined);
      reportLoadPerformance('/');

      api
        .bootstrap()
        .then((data) => {
          if (!cancelled) setCountries(data.countries || []);
        })
        .catch(() => undefined);

      if (!getToken()) {
        if (!cancelled) setChecking(false);
        return;
      }
      try {
        const data = await api.session();
        if (cancelled) return;
        const account = data?.account;
        if (!account || (account.role !== 'admin' && account.role !== 'user')) {
          clearSession();
          setChecking(false);
          return;
        }
        navigate(account.role === 'admin' ? '/console' : '/dashboard', { replace: true });
      } catch {
        clearSession();
        if (!cancelled) setChecking(false);
      }
    };

    void boot();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const selectedCurrency = useMemo(
    () => countries.find((option) => option.country === country) || null,
    [countries, country]
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const name = username.trim();
    if (name.length < 2) {
      setError('Enter the name on your account (at least 2 characters).');
      return;
    }
    if (password.length < 4) {
      setError('Your password needs at least 4 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await api.access(name, password, country);
      if (!data?.token) {
        throw new Error('The sign-in service did not return a valid session. Please try again.');
      }

      // Do not trust the optional account object in the access response for routing.
      // Resolve the signed-in identity from the authenticated session endpoint instead.
      setToken(data.token);
      const session = await api.session();
      const account = session?.account;
      if (!account || (account.role !== 'admin' && account.role !== 'user')) {
        clearSession();
        throw new Error('Your account details could not be loaded. Please sign in again.');
      }

      setPendingCountry(country);
      void enableDeviceNotifications();
      toast.success(
        data.created
          ? `Account created. Welcome to ${BRAND}.`
          : `Welcome back, ${account.username || name}.`
      );
      navigate(account.role === 'admin' ? '/console' : '/dashboard', { replace: true });
    } catch (err) {
      setError(errorText(err, 'We could not open your account. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <img src={ASSETS.logo} alt={BRAND} className="h-14 w-14 rounded-2xl object-cover" />
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Opening {BRAND}…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <img
        src={ASSETS.authHero}
        alt=""
        fetchPriority="high"
        className="pointer-events-none absolute inset-x-0 top-0 h-[46vh] w-full object-cover opacity-40"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/40 via-background/85 to-background" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-[480px] flex-col px-6 pb-10 pt-14">
        <div className="mb-9">
          <img
            src={ASSETS.logo}
            alt={BRAND}
            className="mb-6 h-16 w-16 rounded-2xl object-cover shadow-sm"
          />
          <h1 className="mb-2">{BRAND}</h1>
          <p className="max-w-[34ch] text-[15px] leading-relaxed text-muted-foreground">
            The reward wallet trusted worldwide. Track your balance in your own currency, move money
            when you are ready, and talk to a real member of our team whenever you need one.
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="username">Your name</Label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your name"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                disabled={submitting}
                className="h-12 pl-10 text-base"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="password"
                type={reveal ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Set or enter your password"
                autoComplete="current-password"
                disabled={submitting}
                className="h-12 pl-10 pr-11 text-base"
              />
              <button
                type="button"
                onClick={() => setReveal((value) => !value)}
                aria-label={reveal ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors duration-150 hover:md:text-foreground"
              >
                {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              New here? Your name and password open the account immediately.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="country">Your country</Label>
            <Select value={country} onValueChange={setCountry} disabled={submitting}>
              <SelectTrigger id="country" className="h-12 text-base">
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
            <p className="text-xs leading-relaxed text-muted-foreground">
              {selectedCurrency && selectedCurrency.code !== 'USD'
                ? `You will see every amount in US dollars and in ${selectedCurrency.code} (${selectedCurrency.symbol}).`
                : selectedCurrency
                  ? 'You will see every amount in US dollars.'
                  : 'This sets the currency shown beside your balance. You can change it later in your profile.'}
            </p>
          </div>

          {error ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3">
              <p className="text-sm text-destructive-foreground">{error}</p>
            </div>
          ) : null}

          <Button type="submit" disabled={submitting} className="h-12 w-full text-base font-semibold">
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Opening your account…
              </>
            ) : (
              'Continue to my account'
            )}
          </Button>
        </form>

        <section className="mt-10 space-y-2.5">
          {HIGHLIGHTS.map((item) => (
            <div
              key={item.title}
              className="flex items-start gap-3 rounded-lg border border-border bg-card/70 px-4 py-3"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <item.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">{item.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{item.body}</p>
              </div>
            </div>
          ))}
        </section>

        <div className="mt-auto pt-8">
          <div className="flex items-start gap-2.5 rounded-lg border border-border bg-card/70 px-4 py-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Your balance and payout records are stored securely on our servers. Add {BRAND} to your
              home screen to keep it one tap away with notifications switched on.
            </p>
          </div>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
            <Check className="h-3 w-3 text-[hsl(var(--success))]" />
            Available worldwide · Support online now
          </p>
        </div>
      </div>
    </div>
  );
}