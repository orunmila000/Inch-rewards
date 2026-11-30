/**
 * Artwork for a deposit or cash out option. Resolves an admin-uploaded object
 * key, an absolute URL, or falls back to a curated icon so no option is blank.
 */
import { useEffect, useState } from 'react';
import { Banknote, Bitcoin, Building2, CircleDollarSign, Wallet } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fallbackMethodIcon, resolveImageUrl } from '@/lib/portal';

const GLYPHS = {
  bank: Building2,
  cashapp: CircleDollarSign,
  paypal: Wallet,
  bitcoin: Bitcoin,
  custom: Banknote,
} as const;

function pickGlyph(name: string, kind: string) {
  const haystack = `${name} ${kind}`.toLowerCase();
  if (haystack.includes('bitcoin') || haystack.includes('btc') || haystack.includes('crypto')) {
    return GLYPHS.bitcoin;
  }
  if (haystack.includes('cash app') || haystack.includes('cashapp')) return GLYPHS.cashapp;
  if (haystack.includes('paypal') || haystack.includes('wallet')) return GLYPHS.paypal;
  if (haystack.includes('bank') || haystack.includes('transfer') || haystack.includes('wire')) {
    return GLYPHS.bank;
  }
  return GLYPHS.custom;
}

interface MethodIconProps {
  name: string;
  kind: string;
  iconKey?: string;
  className?: string;
}

export default function MethodIcon({ name, kind, iconKey, className }: MethodIconProps) {
  const [url, setUrl] = useState(() => (iconKey ? '' : fallbackMethodIcon({ name, kind })));
  const [broken, setBroken] = useState(false);
  const Glyph = pickGlyph(name, kind);

  useEffect(() => {
    let cancelled = false;
    setBroken(false);

    if (!iconKey) {
      setUrl(fallbackMethodIcon({ name, kind }));
      return () => {
        cancelled = true;
      };
    }

    resolveImageUrl(iconKey)
      .then((value) => {
        if (cancelled) return;
        setUrl(value || fallbackMethodIcon({ name, kind }));
      })
      .catch(() => {
        if (!cancelled) setUrl(fallbackMethodIcon({ name, kind }));
      });

    return () => {
      cancelled = true;
    };
  }, [iconKey, kind, name]);

  const shell = cn(
    'flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl',
    className
  );

  if (url && !broken) {
    return (
      <span className={cn(shell, 'bg-secondary')}>
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span className={cn(shell, 'bg-accent text-accent-foreground')}>
      <Glyph className="h-4.5 w-4.5" />
    </span>
  );
}