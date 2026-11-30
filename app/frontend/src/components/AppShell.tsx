/**
 * Shared shell for both audiences: sticky header with a back affordance, the
 * notification centre, and the bottom navigation. Support staff reuse the same
 * chrome, so nothing here ever says "admin" on a user surface.
 */
import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  BellRing,
  CircleUser,
  Headphones,
  Home,
  Loader2,
  ArrowDownToLine,
  Inbox,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import {
  ASSETS,
  AppNotification,
  BRAND,
  api,
  errorText,
  getLastSeenNotificationId,
  raiseLocalNotification,
  relativeTime,
  setLastSeenNotificationId,
} from '@/lib/portal';

export interface NavItem {
  label: string;
  to: string;
  icon: 'home' | 'cashout' | 'support' | 'profile' | 'inbox' | 'users' | 'shield';
  badge?: number;
}

const ICONS = {
  home: Home,
  cashout: ArrowDownToLine,
  support: Headphones,
  profile: CircleUser,
  inbox: Inbox,
  users: Users,
  shield: ShieldCheck,
};

interface AppShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  nav?: NavItem[];
  showBack?: boolean;
  backTo?: string;
  actions?: React.ReactNode;
  contentClassName?: string;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-muted/70', className)} />;
}

export function SectionSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="surface flex items-center gap-3 p-4">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  image,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  image?: string;
}) {
  return (
    <div className="surface flex flex-col items-center px-6 py-10 text-center">
      {image ? (
        <img src={image} alt="" className="mb-4 h-28 w-28 rounded-xl object-cover opacity-80" />
      ) : null}
      <h3 className="mb-1.5 text-base font-semibold">{title}</h3>
      <p className="mb-4 max-w-[34ch] text-sm leading-relaxed text-muted-foreground">{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4">
      <p className="text-sm font-medium text-destructive-foreground">{message}</p>
      {onRetry ? (
        <Button size="sm" variant="secondary" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function useNotificationCentre(enabled: boolean) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const data = await api.notifications();
      setItems(data.notifications || []);
      setUnread(data.unread || 0);

      const lastSeen = getLastSeenNotificationId();
      const fresh = (data.notifications || []).filter((item) => item.id > lastSeen);
      if (fresh.length) {
        setLastSeenNotificationId(Math.max(...fresh.map((item) => item.id)));
        if (lastSeen > 0) {
          fresh.slice(0, 3).forEach((item) => void raiseLocalNotification(item));
        }
      }
    } catch {
      /* keep the previous list, the poll retries shortly */
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8000);
    return () => window.clearInterval(timer);
  }, [enabled, refresh]);

  const markRead = useCallback(async () => {
    setLoading(true);
    try {
      await api.markNotificationsRead();
      setUnread(0);
      setItems((current) => current.map((item) => ({ ...item, is_read: true })));
    } catch (error) {
      console.warn(errorText(error));
    } finally {
      setLoading(false);
    }
  }, []);

  return { items, unread, loading, refresh, markRead };
}

export function AppShell({
  title,
  subtitle,
  children,
  nav,
  showBack,
  backTo,
  actions,
  contentClassName,
}: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const { items, unread, loading, markRead } = useNotificationCentre(true);

  const goBack = () => {
    if (backTo) navigate(backTo);
    else if (window.history.length > 1) navigate(-1);
    else navigate('/dashboard');
  };

  const openCentre = async () => {
    setOpen(true);
    if (unread > 0) await markRead();
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto flex min-h-screen w-full max-w-[480px] flex-col border-border/60 bg-background md:border-x">
        <header className="sticky top-0 z-30 border-b border-border/70 bg-background/95 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3">
            {showBack ? (
              <button
                type="button"
                onClick={goBack}
                aria-label="Go back"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground transition-colors duration-150 active:bg-secondary/70 hover:md:bg-secondary/80"
              >
                <ArrowLeft className="h-4.5 w-4.5" />
              </button>
            ) : (
              <img
                src={ASSETS.logo}
                alt={BRAND}
                className="h-9 w-9 shrink-0 rounded-xl object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold leading-tight">{title}</p>
              {subtitle ? (
                <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
              ) : null}
            </div>
            {actions}
            <button
              type="button"
              onClick={() => void openCentre()}
              aria-label="Notifications"
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground transition-colors duration-150 active:bg-secondary/70 hover:md:bg-secondary/80"
            >
              {unread > 0 ? <BellRing className="h-4.5 w-4.5" /> : <Bell className="h-4.5 w-4.5" />}
              {unread > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                  {unread > 9 ? '9+' : unread}
                </span>
              ) : null}
            </button>
          </div>
        </header>

        <main
          className={cn(
            'app-scroll flex-1 px-4 pb-28 pt-4',
            !nav?.length && 'pb-8',
            contentClassName
          )}
        >
          {children}
        </main>

        {nav?.length ? (
          <nav className="fixed bottom-0 z-30 w-full max-w-[480px] border-t border-border/70 bg-background/95 backdrop-blur">
            <div className="grid grid-cols-4">
              {nav.map((item) => {
                const Icon = ICONS[item.icon];
                const active =
                  location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
                return (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => navigate(item.to)}
                    className={cn(
                      'relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors duration-150',
                      active ? 'text-primary' : 'text-muted-foreground'
                    )}
                  >
                    <Icon className="h-5 w-5" />
                    {item.label}
                    {item.badge ? (
                      <span className="absolute right-[22%] top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                        {item.badge > 9 ? '9+' : item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </nav>
        ) : null}
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full max-w-sm p-0">
          <SheetHeader className="border-b border-border px-5 py-4">
            <SheetTitle className="flex items-center gap-2 text-base">
              Notifications
              {loading ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
            </SheetTitle>
          </SheetHeader>
          <ScrollArea className="h-[calc(100vh-72px)]">
            <div className="space-y-2 p-4">
              {items.length === 0 ? (
                <p className="px-1 py-8 text-center text-sm text-muted-foreground">
                  Nothing yet. Balance changes, cash out progress and support replies land here.
                </p>
              ) : (
                items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (item.link) navigate(item.link);
                    }}
                    className="w-full rounded-lg border border-border bg-card px-4 py-3 text-left transition-colors duration-150 active:bg-secondary/60 hover:md:bg-secondary/40"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold leading-snug">{item.title}</p>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {relativeTime(item.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                      {item.body}
                    </p>
                  </button>
                ))
              )}
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export const USER_NAV: NavItem[] = [
  { label: 'Home', to: '/dashboard', icon: 'home' },
  { label: 'Cash out', to: '/withdraw', icon: 'cashout' },
  { label: 'Support', to: '/support', icon: 'support' },
  { label: 'Profile', to: '/profile', icon: 'profile' },
];