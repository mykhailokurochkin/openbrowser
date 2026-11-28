import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Globe,
  Layers,
  Loader2,
  Plus,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  createSpace,
  deleteSpace,
  fetchHealth,
  listSpaces,
  setSpaceSnapshot,
  streamChat,
} from './api';
import { CanvasStage } from './components/CanvasStage';
import { MemoryModal } from './components/MemoryModal';
import type { ChatMessage, HealthInfo, ProviderId, Space, ToolEvent } from './types';

const PROVIDER_STORAGE_KEY = 'openbrowser_provider_v2';

function loadStoredProvider(): ProviderId {
  try {
    const saved = localStorage.getItem(PROVIDER_STORAGE_KEY);
    if (saved === 'gemini' || saved === 'groq' || saved === 'openrouter') return saved;
  } catch {
    // ignore
  }
  return 'gemini';
}

function ToolBadge({ event }: { event: ToolEvent }) {
  const icon =
    event.status === 'running' ? (
      <Loader2 className="w-3 h-3 animate-spin text-indigo-400" />
    ) : event.status === 'error' ? (
      <XCircle className="w-3 h-3 text-rose-400" />
    ) : event.name === 'search_web' ? (
      <Search className="w-3 h-3 text-emerald-400" />
    ) : event.name === 'fetch_page' ? (
      <Globe className="w-3 h-3 text-sky-400" />
    ) : event.name === 'render_ui' ||
      event.name === 'render_catalog' ||
      event.name === 'render_dashboard' ||
      event.name === 'render_planner' ? (
      <Sparkles className="w-3 h-3 text-indigo-400" />
    ) : (
      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
    );

  const label =
    event.summary ||
    (event.name === 'search_web'
      ? `Шукаю: ${String(event.args?.query || '')}`
      : event.name === 'search_images'
        ? `Шукаю реальні фото: ${String(event.args?.tvShow || (Array.isArray(event.args?.queries) ? event.args.queries.slice(0, 2).join(', ') : ''))}`
        : event.name === 'search_places'
        ? `Шукаю реальні заклади: ${String(event.args?.city || '')}`
        : event.name === 'fetch_page'
        ? `Читаю: ${String(event.args?.url || '')}`
        : event.name === 'render_catalog'
          ? `Будую каталог: ${String(event.args?.title || '...')}`
          : event.name === 'render_dashboard'
            ? `Будую дашборд: ${String(event.args?.title || '...')}`
            : event.name === 'render_planner'
              ? `Будую план: ${String(event.args?.title || '...')}`
              : event.name === 'render_ui'
                ? `Будую UI: ${String(event.args?.title || '...')}`
                : event.name === 'ask_user'
                  ? 'Уточнюю деталі...'
                  : event.name);

  return (
    <div className="flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300">
      <span className="shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </div>
  );
}

function formatUserActionDisplay(content: string): string {
  if (!content.startsWith('[UI Action:')) return content;
  try {
    const actionMatch = content.match(/^\[UI Action:\s*([^\]]+)\]/);
    const action = actionMatch ? actionMatch[1].trim() : '';
    const jsonIdx = content.indexOf('Дані:');
    const payload = jsonIdx >= 0 ? JSON.parse(content.slice(jsonIdx + 5).trim()) : null;

    if (action === 'compare_selected' && Array.isArray(payload?.items)) {
      const names = payload.items.map((i: { title?: string }) => i.title).filter(Boolean);
      return `⚖️ Порівняти обрані: ${names.join(' vs ')}`;
    }
    if (action === 'inspect_item' && payload?.title) {
      return `🔍 Детальніше про: ${payload.title}`;
    }
    if (action === 'fix_ui_error') {
      return '🔧 Виправити помилку в інтерфейсі';
    }
  } catch {
    // fallback to raw
  }
  return content;
}

function FormattedChatText({ text, isUser }: { text: string; isUser: boolean }) {
  const display = isUser ? formatUserActionDisplay(text) : text;
  const lines = display.split('\n');

  const renderInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)]+\))/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (linkMatch) {
        return (
          <a
            key={idx}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-300 underline underline-offset-2 hover:text-indigo-200 break-all"
          >
            {linkMatch[1]}
          </a>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  return (
    <div className="space-y-1 break-words [overflow-wrap:anywhere]">
      {lines.map((line, i) => (
        <div key={i} className={line.trim() === '' ? 'h-1.5' : ''}>
          {renderInline(line)}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [provider, setProvider] = useState<ProviderId>(loadStoredProvider);
  const [chatOpen, setChatOpen] = useState(true);
  const [memoryOpen, setMemoryOpen] = useState(false);

  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [liveToolEvents, setLiveToolEvents] = useState<ToolEvent[]>([]);
  const [liveText, setLiveText] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const activeSpace = spaces.find((s) => s.id === activeSpaceId) || null;

  useEffect(() => {
    async function init() {
      try {
        const [h, list] = await Promise.all([fetchHealth(), listSpaces()]);
        setHealth(h);
        if (list.length > 0) {
          setSpaces(list);
          setActiveSpaceId(list[0].id);
        } else {
          const first = await createSpace('New Space');
          setSpaces([first]);
          setActiveSpaceId(first.id);
        }
      } catch {
        setErrorBanner('Не вдалося підключитися до сервера (перевір, чи запущено backend на :3001).');
      }
    }
    void init();
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSpace?.messages.length, liveToolEvents.length, liveText]);

  const handleChangeProvider = (next: ProviderId) => {
    setProvider(next);
    setErrorBanner(null);
    localStorage.setItem(PROVIDER_STORAGE_KEY, next);
  };

  const isCurrentSpaceEmpty = Boolean(
    activeSpace && activeSpace.messages.length === 0 && activeSpace.snapshots.length === 0
  );

  const handleCreateSpace = async () => {
    if (isCurrentSpaceEmpty) return;
    const existingEmpty = spaces.find(
      (s) => s.messages.length === 0 && s.snapshots.length === 0
    );
    if (existingEmpty) {
      setActiveSpaceId(existingEmpty.id);
      return;
    }
    const created = await createSpace('New Space');
    setSpaces((prev) => [created, ...prev]);
    setActiveSpaceId(created.id);
  };

  const handleDeleteSpace = async (id: string) => {
    await deleteSpace(id);
    setSpaces((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (activeSpaceId === id) {
        if (remaining.length > 0) {
          setActiveSpaceId(remaining[0].id);
        } else {
          void createSpace('New Space').then((fresh) => {
            setSpaces([fresh]);
            setActiveSpaceId(fresh.id);
          });
        }
      }
      return remaining;
    });
  };

  const handleSelectSnapshot = async (index: number) => {
    if (!activeSpace) return;
    const updated = await setSpaceSnapshot(activeSpace.id, index);
    setSpaces((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || !activeSpaceId || isStreaming) return;

      setErrorBanner(null);
      setInput('');
      setIsStreaming(true);
      setLiveToolEvents([]);
      setLiveText('');

      const optimisticUserMsg: ChatMessage = {
        id: `temp-${Date.now()}`,
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      };

      setSpaces((prev) =>
        prev.map((s) =>
          s.id === activeSpaceId ? { ...s, messages: [...s.messages, optimisticUserMsg] } : s
        )
      );

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        await streamChat({
          spaceId: activeSpaceId,
          message: trimmed,
          provider,
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === 'tool_start') {
              setLiveToolEvents((prev) => [
                ...prev,
                { id: event.id, name: event.name, args: event.args, status: 'running' },
              ]);
            } else if (event.type === 'tool_end') {
              setLiveToolEvents((prev) =>
                prev.map((t) =>
                  t.id === event.id
                    ? { ...t, status: event.status, summary: event.summary }
                    : t
                )
              );
            } else if (event.type === 'ui_updated') {
              setSpaces((prev) =>
                prev.map((s) => {
                  if (s.id !== activeSpaceId) return s;
                  const baseSnapshots =
                    s.activeSnapshotIndex >= 0 && s.activeSnapshotIndex < s.snapshots.length - 1
                      ? s.snapshots.slice(0, s.activeSnapshotIndex + 1)
                      : s.snapshots;
                  const nextSnapshots = [...baseSnapshots, event.snapshot];
                  return {
                    ...s,
                    title: event.spaceTitle,
                    snapshots: nextSnapshots,
                    activeSnapshotIndex: nextSnapshots.length - 1,
                  };
                })
              );
            } else if (event.type === 'text_delta') {
              setLiveText((prev) => prev + event.content);
            } else if (event.type === 'done') {
              setSpaces((prev) =>
                prev.map((s) =>
                  s.id === activeSpaceId
                    ? { ...s, messages: [...s.messages, event.message] }
                    : s
                )
              );
              setLiveToolEvents([]);
              setLiveText('');
            } else if (event.type === 'error') {
              setErrorBanner(event.message);
            }
          },
        });
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setErrorBanner(err instanceof Error ? err.message : String(err));
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [activeSpaceId, isStreaming, provider]
  );

  const handleCanvasAction = useCallback(
    (action: string, payload?: unknown) => {
      const payloadText = payload ? ` | Дані: ${JSON.stringify(payload)}` : '';
      void sendMessage(`[UI Action: ${action}]${payloadText}`);
    },
    [sendMessage]
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-zinc-950 text-zinc-100">
      {/* Left Sidebar: Spaces */}
      <aside className="w-60 shrink-0 border-r border-zinc-800/80 bg-zinc-950 flex flex-col">
        <div className="h-12 px-4 border-b border-zinc-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-indigo-600 flex items-center justify-center">
              <Layers className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-sm font-semibold tracking-tight">OpenBrowser</span>
          </div>
          <button
            onClick={handleCreateSpace}
            disabled={isCurrentSpaceEmpty}
            title={isCurrentSpaceEmpty ? 'Поточний Space вже порожній' : 'New Space'}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 disabled:opacity-30 disabled:pointer-events-none transition"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {spaces.map((space) => {
            const active = space.id === activeSpaceId;
            return (
              <div
                key={space.id}
                onClick={() => setActiveSpaceId(space.id)}
                className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-xl cursor-pointer text-xs transition ${
                  active
                    ? 'bg-zinc-800/90 text-zinc-100 font-medium'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                }`}
              >
                <span className="truncate">{space.title}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteSpace(space.id);
                  }}
                  title="Delete Space"
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-zinc-700/70 text-zinc-500 hover:text-rose-400 transition"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Bottom Controls: Provider Switcher + Memory */}
        <div className="p-2.5 border-t border-zinc-800/80 space-y-2">
          <div className="px-1">
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5 font-medium">
              <Zap className="w-3 h-3 text-indigo-400" />
              Провайдер AI
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
              <button
                type="button"
                onClick={() => handleChangeProvider('gemini')}
                className={`py-1.5 rounded-lg text-[11px] font-medium transition ${
                  provider === 'gemini'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Gemini
              </button>
              <button
                type="button"
                onClick={() => handleChangeProvider('openrouter')}
                className={`py-1.5 rounded-lg text-[11px] font-medium transition ${
                  provider === 'openrouter'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                OpenR
              </button>
              <button
                type="button"
                onClick={() => handleChangeProvider('groq')}
                className={`py-1.5 rounded-lg text-[11px] font-medium transition ${
                  provider === 'groq'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Groq
              </button>
            </div>
          </div>

          <button
            onClick={() => setMemoryOpen(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 transition"
          >
            <Brain className="w-4 h-4 text-zinc-500" />
            <span>Пам'ять і скіли</span>
          </button>
        </div>
      </aside>

      {/* Center Stage: Live Generative UI */}
      {activeSpace ? (
        <CanvasStage
          space={activeSpace}
          isStreaming={isStreaming}
          liveToolEvents={liveToolEvents}
          chatOpen={chatOpen}
          onToggleChat={() => setChatOpen((o) => !o)}
          onSelectSnapshot={handleSelectSnapshot}
          onSendAction={handleCanvasAction}
          onStarterPrompt={(prompt) => void sendMessage(prompt)}
        />
      ) : (
        <div className="flex-1 flex items-center justify-center text-sm text-zinc-500">
          Завантаження...
        </div>
      )}

      {/* Right Panel: Agent Chat */}
      {chatOpen && (
        <aside className="w-[370px] shrink-0 border-l border-zinc-800/80 bg-zinc-950 flex flex-col">
          <div className="h-12 px-4 border-b border-zinc-800/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span className="text-xs font-medium text-zinc-200">Агент</span>
            </div>
            <span className="text-[11px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded-md truncate max-w-[210px]">
              {provider === 'gemini'
                ? `Gemini · ${health?.providers.gemini.model || '3.5-flash-lite'}`
                : provider === 'groq'
                  ? `Groq · ${health?.providers.groq.model || 'gpt-oss-20b'}`
                  : `OpenRouter · ${health?.providers.openrouter.model || 'nemotron-3.5'}`}
            </span>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {activeSpace?.messages.map((msg, msgIndex) => {
              const isLatestAssistant =
                msg.role === 'assistant' && msgIndex === activeSpace.messages.length - 1;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1.5 ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {msg.toolEvents && msg.toolEvents.length > 0 && (
                    <div className="w-full space-y-1 mb-0.5">
                      {msg.toolEvents.map((ev) => (
                        <ToolBadge key={ev.id} event={ev} />
                      ))}
                    </div>
                  )}
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed break-words [overflow-wrap:anywhere] ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white rounded-br-sm'
                        : 'bg-zinc-900 border border-zinc-800 text-zinc-200 rounded-bl-sm'
                    }`}
                  >
                    <FormattedChatText text={msg.content} isUser={msg.role === 'user'} />
                  </div>
                  {msg.clarifyingQuestion && (
                    <div className="w-full flex flex-wrap gap-1.5 mt-1">
                      {msg.clarifyingQuestion.options.map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          disabled={!isLatestAssistant || isStreaming}
                          onClick={() => void sendMessage(opt.label)}
                          className={`text-left px-3 py-1.5 rounded-xl text-xs border transition ${
                            isLatestAssistant && !isStreaming
                              ? 'bg-indigo-500/10 hover:bg-indigo-500/20 border-indigo-500/30 hover:border-indigo-400/60 text-indigo-200 cursor-pointer'
                              : 'bg-zinc-900/50 border-zinc-800 text-zinc-500 cursor-default'
                          }`}
                        >
                          <span className="font-medium">{opt.label}</span>
                          {opt.description && (
                            <span className="block text-[10px] text-zinc-400 mt-0.5">
                              {opt.description}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Live streaming block */}
            {(isStreaming || liveToolEvents.length > 0 || liveText) && (
              <div className="flex flex-col items-start gap-1.5">
                {liveToolEvents.length > 0 && (
                  <div className="w-full space-y-1">
                    {liveToolEvents.map((ev) => (
                      <ToolBadge key={ev.id} event={ev} />
                    ))}
                  </div>
                )}
                {liveText ? (
                  <div className="max-w-[92%] rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs leading-relaxed break-words [overflow-wrap:anywhere] bg-zinc-900 border border-zinc-800 text-zinc-200">
                    <FormattedChatText text={liveText} isUser={false} />
                  </div>
                ) : (
                  isStreaming &&
                  liveToolEvents.length === 0 && (
                    <div className="inline-flex items-center gap-2 text-xs text-zinc-500 px-2 py-1">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                      Думаю...
                    </div>
                  )
                )}
              </div>
            )}

            {errorBanner && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-200 break-words [overflow-wrap:anywhere]">
                {errorBanner}
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-3 border-t border-zinc-800/80"
          >
            <div className="flex items-end gap-2 bg-zinc-900 border border-zinc-800 focus-within:border-indigo-500/60 rounded-2xl p-2 transition">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                rows={2}
                placeholder="Опиши інтерфейс або задачу..."
                className="flex-1 bg-transparent resize-none text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none px-1.5 py-1"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="p-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition shrink-0"
                  title="Stop"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-30 text-white transition shrink-0"
                  title="Send"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </form>
        </aside>
      )}

      {memoryOpen && <MemoryModal onClose={() => setMemoryOpen(false)} />}
    </div>
  );
}
