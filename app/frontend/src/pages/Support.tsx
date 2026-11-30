/**
 * Member-facing live chat. This screen intentionally renders instantly with no
 * skeleton so reaching a person always feels immediate.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, ErrorState, USER_NAV } from '@/components/AppShell';
import ChatPanel from '@/components/ChatPanel';
import {
  ChatMessage,
  ChatThread,
  api,
  clearSession,
  errorText,
  getToken,
  isAuthError,
  reportLoadPerformance,
} from '@/lib/portal';

export default function Support() {
  const navigate = useNavigate();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const lastIdRef = useRef(0);

  const bootstrap = useCallback(async () => {
    if (!getToken()) {
      navigate('/', { replace: true });
      return;
    }
    try {
      const data = await api.chatThread();
      setThread(data.thread);
      setMessages(data.messages || []);
      lastIdRef.current = (data.messages || []).reduce((max, item) => Math.max(max, item.id), 0);
      setError('');
    } catch (err) {
      if (isAuthError(err)) {
        clearSession();
        navigate('/', { replace: true });
        return;
      }
      setError(errorText(err, 'We could not open the chat.'));
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  const poll = useCallback(async () => {
    if (!getToken()) return;
    try {
      const data = await api.chatPoll(lastIdRef.current);
      if (data.thread) setThread(data.thread);
      if (data.messages?.length) {
        setMessages((current) => {
          const seen = new Set(current.map((item) => item.id));
          const fresh = data.messages.filter((item) => !seen.has(item.id));
          return fresh.length ? [...current, ...fresh] : current;
        });
        lastIdRef.current = data.messages.reduce(
          (max, item) => Math.max(max, item.id),
          lastIdRef.current
        );
      }
    } catch {
      /* transient — the next tick retries */
    }
  }, []);

  useEffect(() => {
    void api.track('/support').catch(() => undefined);
    reportLoadPerformance('/support');
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const timer = window.setInterval(() => void poll(), 4000);
    return () => window.clearInterval(timer);
  }, [poll]);

  const send = async (body: string, imageKey: string) => {
    const data = await api.chatSend(body, imageKey);
    setMessages((current) => [...current, data.message]);
    lastIdRef.current = Math.max(lastIdRef.current, data.message.id);
  };

  return (
    <AppShell
      title="Support"
      subtitle={thread?.status === 'closed' ? 'Conversation closed' : 'An agent is online now'}
      nav={USER_NAV}
      showBack
      backTo="/dashboard"
    >
      <div className="space-y-4">
        {error ? <ErrorState message={error} onRetry={() => void bootstrap()} /> : null}
        <ChatPanel
          viewer="user"
          messages={messages}
          loading={loading}
          disabled={thread?.status === 'closed'}
          disabledHint="This conversation is closed. Send a new message and an agent will pick it up."
          emptyTitle="Say hello — we are here"
          emptyDescription="Ask about your balance, a deposit or a cash out. You can attach a screenshot and tap any picture to view it full size."
          onSend={send}
          onRefresh={poll}
        />
      </div>
    </AppShell>
  );
}