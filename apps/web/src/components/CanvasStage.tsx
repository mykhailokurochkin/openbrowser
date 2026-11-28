import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Code2,
  Eye,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  RefreshCw,
  Sparkles,
  Undo2,
  Wrench,
} from 'lucide-react';
import type { Space } from '../types';

interface CanvasStageProps {
  space: Space;
  isStreaming: boolean;
  chatOpen: boolean;
  onToggleChat: () => void;
  onSelectSnapshot: (index: number) => void;
  onSendAction: (action: string, payload?: unknown) => void;
  onStarterPrompt: (prompt: string) => void;
}

const STARTER_PROMPTS = [
  {
    icon: '🍕',
    title: 'Вибір піци з доставкою',
    prompt:
      'Знайди в інтернеті популярні піцерії в Києві, збери кілька реальних варіантів піц і зроби інтерактивний інтерфейс для вибору піци з фільтрами (інгредієнти, ціна) та кошиком.',
  },
  {
    icon: '💻',
    title: 'Порівняння ноутбуків',
    prompt:
      'Зроби інтерактивний дашборд для порівняння MacBook Air M3, ThinkPad X1 Carbon та ASUS Zenbook 14 з фільтрами за ціною, вагою і автономністю.',
  },
  {
    icon: '📊',
    title: 'Трекер бюджету і звичок',
    prompt:
      'Створи мінімалістичний інтерактивний воркспейс для трекінгу місячного бюджету та щоденних звичок з додаванням записів і візуалізацією прогресу.',
  },
  {
    icon: '✈️',
    title: 'Планувальник вікенду',
    prompt:
      'Збери інтерактивний планувальник поїздки на вихідні в Карпати: маршрут по днях, чекліст речей, калькулятор бюджету і кнопку підібрати житло.',
  },
];

function buildIframeDocument(rawHtml: string): string {
  const bridgeScript = `
<script>
  window.workspace = {
    sendAction: function(action, payload) {
      window.parent.postMessage({ type: 'workspace_action', action: String(action), payload: payload }, '*');
    }
  };
  window.onerror = function(message, source, lineno, colno) {
    window.parent.postMessage({
      type: 'workspace_error',
      error: String(message) + (lineno ? ' (line ' + lineno + ')' : '')
    }, '*');
  };
  window.addEventListener('unhandledrejection', function(event) {
    window.parent.postMessage({
      type: 'workspace_error',
      error: 'Unhandled Promise Rejection: ' + String(event.reason)
    }, '*');
  });
</script>`;

  const trimmed = rawHtml.trim();
  const hasFullHtml = /<html[\s>]/i.test(trimmed);

  if (hasFullHtml) {
    const tailwindTag = /cdn\.tailwindcss\.com/i.test(trimmed)
      ? ''
      : '<script src="https://cdn.tailwindcss.com"></script>';
    if (/<head[\s>]/i.test(trimmed)) {
      return trimmed.replace(/<head([^>]*)>/i, `<head$1>${tailwindTag}${bridgeScript}`);
    }
    return `${tailwindTag}${bridgeScript}${trimmed}`;
  }

  return `<!doctype html>
<html lang="uk" class="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="https://cdn.tailwindcss.com"></script>
  ${bridgeScript}
  <style>
    body {
      background-color: #09090b;
      color: #f4f4f5;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      padding: 24px;
    }
  </style>
</head>
<body>
${trimmed}
</body>
</html>`;
}

export function CanvasStage({
  space,
  isStreaming,
  chatOpen,
  onToggleChat,
  onSelectSnapshot,
  onSendAction,
  onStarterPrompt,
}: CanvasStageProps) {
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [iframeError, setIframeError] = useState<string | null>(null);

  const activeSnapshot =
    space.activeSnapshotIndex >= 0 ? space.snapshots[space.activeSnapshotIndex] : undefined;

  useEffect(() => {
    setIframeError(null);
  }, [activeSnapshot?.id, space.id, reloadNonce]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'workspace_action' && typeof data.action === 'string') {
        onSendAction(data.action, data.payload);
      } else if (data.type === 'workspace_error' && typeof data.error === 'string') {
        setIframeError(data.error);
      }
    }
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onSendAction]);

  const srcDoc = useMemo(
    () => (activeSnapshot ? buildIframeDocument(activeSnapshot.html) : ''),
    [activeSnapshot]
  );

  const canUndo = space.activeSnapshotIndex > 0;
  const canRedo =
    space.activeSnapshotIndex >= 0 && space.activeSnapshotIndex < space.snapshots.length - 1;

  return (
    <div className="flex flex-1 flex-col min-w-0 bg-zinc-950">
      {/* Top Toolbar */}
      <header className="h-12 shrink-0 border-b border-zinc-800/80 px-4 flex items-center justify-between gap-3 bg-zinc-950/90 backdrop-blur">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-2 w-2 rounded-full bg-indigo-500 shrink-0" />
          <h1 className="text-sm font-medium text-zinc-100 truncate">
            {activeSnapshot?.title || space.title}
          </h1>
          {space.snapshots.length > 0 && (
            <span className="text-xs text-zinc-500 font-mono shrink-0">
              v{space.activeSnapshotIndex + 1}/{space.snapshots.length}
            </span>
          )}
          {isStreaming && (
            <span className="inline-flex items-center gap-1.5 text-xs text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded-full">
              <Sparkles className="w-3 h-3 animate-pulse" />
              Агент працює...
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {space.snapshots.length > 0 && (
            <>
              <button
                onClick={() => canUndo && onSelectSnapshot(space.activeSnapshotIndex - 1)}
                disabled={!canUndo}
                title="Undo UI"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 disabled:opacity-30 disabled:pointer-events-none transition"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => canRedo && onSelectSnapshot(space.activeSnapshotIndex + 1)}
                disabled={!canRedo}
                title="Redo UI"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 disabled:opacity-30 disabled:pointer-events-none transition"
              >
                <Redo2 className="w-4 h-4" />
              </button>
              <div className="w-px h-4 bg-zinc-800 mx-1" />
              <button
                onClick={() => setReloadNonce((n) => n + 1)}
                title="Reload canvas"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode((m) => (m === 'preview' ? 'code' : 'preview'))}
                title={viewMode === 'preview' ? 'View HTML code' : 'View live preview'}
                className={`p-1.5 rounded-lg transition ${
                  viewMode === 'code'
                    ? 'bg-indigo-500/20 text-indigo-300'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70'
                }`}
              >
                {viewMode === 'preview' ? (
                  <Code2 className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
              <div className="w-px h-4 bg-zinc-800 mx-1" />
            </>
          )}
          <button
            onClick={onToggleChat}
            title={chatOpen ? 'Hide chat panel' : 'Show chat panel'}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition"
          >
            {chatOpen ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PanelRightOpen className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Runtime JS Error Banner */}
      {iframeError && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 flex items-center justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
            <span className="truncate font-mono">{iframeError}</span>
          </div>
          <button
            onClick={() => {
              onSendAction('fix_ui_error', { error: iframeError });
              setIframeError(null);
            }}
            disabled={isStreaming}
            className="shrink-0 inline-flex items-center gap-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 px-2.5 py-1 rounded-md font-medium transition disabled:opacity-50"
          >
            <Wrench className="w-3.5 h-3.5" />
            Виправити через AI
          </button>
        </div>
      )}

      {/* Stage Body */}
      <div className="flex-1 relative min-h-0">
        {!activeSnapshot ? (
          <div className="h-full overflow-y-auto flex flex-col items-center justify-center p-8">
            <div className="max-w-2xl w-full space-y-8">
              <div className="text-center space-y-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5" />
                  Generative Workspace
                </div>
                <h2 className="text-3xl font-semibold tracking-tight text-zinc-100">
                  Що побудуємо на сцені?
                </h2>
                <p className="text-sm text-zinc-400 max-w-lg mx-auto">
                  Напиши задачу в чат справа — агент сам знайде дані в інтернеті й збере
                  інтерактивний інтерфейс спеціально під твій запит.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    onClick={() => onStarterPrompt(item.prompt)}
                    disabled={isStreaming}
                    className="group text-left p-4 rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-800/80 hover:border-indigo-500/40 transition disabled:opacity-50"
                  >
                    <div className="flex items-center gap-2.5 mb-1.5">
                      <span className="text-lg">{item.icon}</span>
                      <span className="text-sm font-medium text-zinc-100 group-hover:text-indigo-300 transition">
                        {item.title}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : viewMode === 'code' ? (
          <pre className="h-full overflow-auto p-5 text-xs font-mono text-zinc-300 bg-zinc-950 leading-relaxed">
            <code>{activeSnapshot.html}</code>
          </pre>
        ) : (
          <iframe
            key={`${activeSnapshot.id}-${reloadNonce}`}
            title={activeSnapshot.title}
            srcDoc={srcDoc}
            sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
            className="w-full h-full border-0 bg-zinc-950"
          />
        )}
      </div>
    </div>
  );
}
