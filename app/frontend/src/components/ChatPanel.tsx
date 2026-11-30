/**
 * Live chat surface shared by the member screen and the support console.
 * Renders text and image messages, uploads attachments, and opens any picture
 * full size in a lightbox so both sides can read receipts and screenshots.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, ImagePlus, Loader2, Maximize2, SendHorizonal, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { ASSETS, ChatMessage, errorText, resolveImageUrl, shortTime, uploadMedia } from '@/lib/portal';

/** Full-screen viewer: tap any attachment to read it at normal, large size. */
function Lightbox({ url, onClose }: { url: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Attachment preview"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/92 p-4 backdrop-blur-sm"
    >
      <img
        src={url}
        alt="Attachment full size"
        onClick={(event) => event.stopPropagation()}
        className="max-h-[86vh] max-w-full rounded-lg object-contain shadow-2xl"
      />
      <div className="absolute right-4 top-4 flex gap-2">
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
          aria-label="Open original image"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur transition-colors duration-150 hover:md:bg-white/25"
        >
          <Download className="h-5 w-5" />
        </a>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur transition-colors duration-150 hover:md:bg-white/25"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <p className="absolute bottom-5 left-0 right-0 text-center text-xs text-white/70">
        Tap anywhere to close
      </p>
    </div>
  );
}

function ChatImage({ objectKey, onOpen }: { objectKey: string; onOpen: (url: string) => void }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    resolveImageUrl(objectKey)
      .then((value) => {
        if (cancelled) return;
        if (value) setUrl(value);
        else setFailed(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [objectKey]);

  if (failed) {
    return (
      <div className="flex h-32 w-48 items-center justify-center rounded-lg bg-black/20 text-xs text-muted-foreground">
        Image unavailable
      </div>
    );
  }

  if (!url) {
    return <div className="h-32 w-48 animate-pulse rounded-lg bg-black/25" />;
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(url)}
      aria-label="View image full size"
      className="group relative block overflow-hidden rounded-lg"
    >
      <img
        src={url}
        alt="Shared attachment"
        loading="lazy"
        decoding="async"
        className="max-h-56 w-full max-w-[220px] object-cover transition-transform duration-200 group-hover:md:scale-[1.03]"
      />
      <span className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur">
        <Maximize2 className="h-3.5 w-3.5" />
      </span>
    </button>
  );
}

interface ChatPanelProps {
  /** 'user' when the member is typing, 'support' inside the console. */
  viewer: 'user' | 'support';
  messages: ChatMessage[];
  loading: boolean;
  disabled?: boolean;
  disabledHint?: string;
  emptyTitle: string;
  emptyDescription: string;
  onSend: (body: string, imageKey: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  heightClass?: string;
}

export default function ChatPanel({
  viewer,
  messages,
  loading,
  disabled,
  disabledHint,
  emptyTitle,
  emptyDescription,
  onSend,
  onRefresh,
  heightClass = 'h-[calc(100vh-236px)]',
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [sending, setSending] = useState(false);
  const [lightbox, setLightbox] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pickFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    if (!selected.type.startsWith('image/')) {
      toast.error('Attach an image file.');
      return;
    }
    if (selected.size > 8 * 1024 * 1024) {
      toast.error('Images must be under 8 MB.');
      return;
    }
    setFile(selected);
  };

  const send = useCallback(async () => {
    const body = draft.trim();
    if (!body && !file) return;
    setSending(true);
    try {
      let imageKey = '';
      if (file) imageKey = await uploadMedia(file, 'chat');
      await onSend(body, imageKey);
      setDraft('');
      setFile(null);
      await onRefresh();
    } catch (error) {
      toast.error(errorText(error, 'Your message did not send.'));
    } finally {
      setSending(false);
    }
  }, [draft, file, onRefresh, onSend]);

  return (
    <div className="flex flex-col">
      <div
        ref={scrollRef}
        className={cn('app-scroll overflow-y-auto rounded-lg border border-border bg-card p-3', heightClass)}
      >
        {loading && messages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <img
              src={ASSETS.support}
              alt=""
              loading="lazy"
              className="mb-4 h-24 w-24 rounded-xl object-cover opacity-70"
            />
            <p className="text-sm font-semibold">{emptyTitle}</p>
            <p className="mt-1.5 max-w-[32ch] text-xs leading-relaxed text-muted-foreground">
              {emptyDescription}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {messages.map((message) => {
              const mine = message.sender === viewer;
              return (
                <div key={message.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                  <div
                    className={cn(
                      'max-w-[80%] rounded-2xl px-3.5 py-2.5',
                      mine
                        ? 'rounded-br-md bg-primary text-primary-foreground'
                        : 'rounded-bl-md bg-secondary text-secondary-foreground'
                    )}
                  >
                    {!mine ? (
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {message.sender === 'support' ? 'Support' : 'Member'}
                      </p>
                    ) : null}
                    {message.image_key ? (
                      <div className="mb-1.5">
                        <ChatImage objectKey={message.image_key} onOpen={setLightbox} />
                      </div>
                    ) : null}
                    {message.body ? (
                      <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed">
                        {message.body}
                      </p>
                    ) : null}
                    <p
                      className={cn(
                        'mt-1 text-[10px]',
                        mine ? 'text-primary-foreground/70' : 'text-muted-foreground'
                      )}
                    >
                      {shortTime(message.created_at)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {preview ? (
        <div className="mt-3 flex items-center gap-3 rounded-lg border border-border bg-card p-2.5">
          <img src={preview} alt="Attachment preview" className="h-14 w-14 rounded-md object-cover" />
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{file?.name}</p>
          <button
            type="button"
            onClick={() => setFile(null)}
            aria-label="Remove attachment"
            className="text-muted-foreground transition-colors duration-150 hover:md:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {disabled ? (
        <p className="mt-3 rounded-lg border border-border bg-secondary/40 px-4 py-3 text-center text-xs text-muted-foreground">
          {disabledHint || 'This conversation is closed.'}
        </p>
      ) : (
        <div className="mt-3 flex items-center gap-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickFile} />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Attach image"
            disabled={sending}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground transition-colors duration-150 active:bg-secondary/70 disabled:opacity-50 hover:md:bg-secondary/80"
          >
            <ImagePlus className="h-4.5 w-4.5" />
          </button>
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            placeholder="Write a message…"
            disabled={sending}
            className="h-11 flex-1 text-base"
          />
          <Button
            type="button"
            onClick={() => void send()}
            disabled={sending || (!draft.trim() && !file)}
            aria-label="Send message"
            className="h-11 w-11 shrink-0 rounded-full p-0"
          >
            {sending ? (
              <Loader2 className="h-4.5 w-4.5 animate-spin" />
            ) : (
              <SendHorizonal className="h-4.5 w-4.5" />
            )}
          </Button>
        </div>
      )}

      {lightbox ? <Lightbox url={lightbox} onClose={() => setLightbox('')} /> : null}
    </div>
  );
}