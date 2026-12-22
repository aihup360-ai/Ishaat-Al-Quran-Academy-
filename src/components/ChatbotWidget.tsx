import React, { useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { apiRequest } from '../api';
import type { AuthUser } from '../shared/types';

interface ChatMsg {
  role: 'user' | 'model';
  text: string;
}

interface ChatbotWidgetProps {
  user: AuthUser | null;
  whatsappContact: string;
  onContactSupport: () => void;
}

export const ChatbotWidget: React.FC<ChatbotWidgetProps> = ({
  user,
  whatsappContact,
  onContactSupport,
}) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'model',
      text: user
        ? `As-salamu alaykum ${user.fullName}. Ask me about classes, hourly fees, Quran reader, or Safepay in English, Urdu, or Roman Urdu.`
        : 'As-salamu alaykum! Ask me about our 3 free trial classes, 5 Quran subjects, hourly rates (PKR/USD), or the Holy Quran reader in English, Urdu, or Roman Urdu.',
    },
  ]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;

    const nextMessages: ChatMsg[] = [...messages, { role: 'user', text: trimmed }];
    setMessages(nextMessages);
    setInput('');
    setLoading(true);

    try {
      const res = await apiRequest<{ reply: string; provider: string }>(
        '/api/chatbot',
        {
          method: 'POST',
          body: JSON.stringify({
            message: trimmed,
            history: nextMessages.slice(-6),
          }),
        }
      );
      setMessages((prev) => [...prev, { role: 'model', text: res.reply }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text:
            (err as Error).message ||
            `Support is temporarily unavailable. Reach us on WhatsApp: ${whatsappContact}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 no-print">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Academy Support Assistant"
          className="inline-flex h-11 w-11 sm:h-auto sm:w-auto items-center justify-center sm:gap-2 rounded-full bg-emerald-800 sm:px-4 sm:py-3 text-sm font-semibold text-white shadow-lg hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-transform active:scale-95"
        >
          <MessageCircle className="h-5 w-5 sm:h-4 sm:w-4" />
          <span className="hidden sm:inline">Academy Support</span>
        </button>
      ) : (
        <div className="flex h-[460px] w-[350px] max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-stone-200 bg-white shadow-2xl dark:border-emerald-900 dark:bg-[#101C18]">
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3 dark:border-emerald-900">
            <div>
              <p className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100">
                Academy Support Assistant
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                English · اردو · Roman Urdu
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Support Assistant"
              className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-emerald-950"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'ml-auto bg-emerald-800 text-white'
                    : 'bg-stone-100 text-stone-800 dark:bg-[#0B1210] dark:text-stone-200'
                }`}
              >
                {m.text}
              </div>
            ))}
            {loading && (
              <div className="max-w-[70%] rounded-lg bg-stone-100 px-3 py-2 text-xs text-stone-500 dark:bg-[#0B1210]">
                Thinking...
              </div>
            )}
          </div>

          <div className="border-t border-stone-200 px-3 py-2 dark:border-emerald-900 flex items-center justify-between text-xs text-stone-500">
            <span>Need human help?</span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onContactSupport();
              }}
              className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
            >
              Contact Admin / WhatsApp
            </button>
          </div>

          <form
            onSubmit={sendMessage}
            className="flex items-center gap-2 border-t border-stone-200 p-2.5 dark:border-emerald-900"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question..."
              className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm dark:border-emerald-900 dark:bg-[#0B1210]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send support message"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-800 text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
