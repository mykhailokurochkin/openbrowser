import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Eye,
  Globe,
  Loader2,
  Monitor,
  PanelRightClose,
  PanelRightOpen,
  Redo2,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  Undo2,
  Wrench,
} from 'lucide-react';
import type { CatalogData, DashboardData, PlannerData, Space, ToolEvent } from '../types';
import { CatalogView } from './views/CatalogView';
import { DashboardView } from './views/DashboardView';
import { PlannerView } from './views/PlannerView';

interface CanvasStageProps {
  space: Space;
  isStreaming: boolean;
  liveToolEvents: ToolEvent[];
  chatOpen: boolean;
  onToggleChat: () => void;
  onSelectSnapshot: (index: number) => void;
  onSendAction: (action: string, payload?: unknown) => void;
  onStarterPrompt: (prompt: string) => void;
}

const STARTER_PROMPTS = [
  {
    icon: '🍕',
    title: 'Вибір піци з кількох сайтів',
    prompt:
      'Хочу замовити піцу. Якщо треба — спочатку уточни місто чи вподобання, а потім збери реальні варіанти з 2–3 піцерій у красивий інтерфейс із перемикачем сайтів, фото, фільтрами та кошиком.',
  },
  {
    icon: '💻',
    title: 'Пошук б/у MacBook Pro',
    prompt:
      'Хочу купити б/у MacBook Pro M3 Pro в Україні. Знайди реальні пропозиції на різних сайтах і зроби зручний інтерфейс для порівняння цін, стану та характеристик.',
  },
  {
    icon: '📊',
    title: 'Трекер бюджету з графіками',
    prompt:
      'Створи преміальний інтерактивний дашборд для трекінгу місячного бюджету з графіком витрат на Chart.js, категоріями, додаванням записів і цілями.',
  },
  {
    icon: '✈️',
    title: 'Планувальник вікенду',
    prompt:
      'Сплануй поїздку на вихідні: уточни напрямок і бюджет, а потім збери інтерактивний планувальник маршруту з чеклістом, калькулятором бюджету і реальними локаціями.',
  },
];

function buildIframeDocument(rawHtml: string): string {
  const headAssets = `
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap" rel="stylesheet" />
<script src="https://cdn.tailwindcss.com"></script>
<script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.x.x/dist/cdn.min.js"></script>
<script src="https://unpkg.com/lucide@latest"></script>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js"></script>
<script>
  window.workspace = {
    sendAction: function(action, payload) {
      window.parent.postMessage({ type: 'workspace_action', action: String(action), payload: payload }, '*');
    }
  };
  window.onerror = function(message, source, lineno) {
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
  // Graceful fallback for any broken external product images
  window.addEventListener('error', function(e) {
    var el = e.target;
    if (el && el.tagName === 'IMG' && !el.dataset.fallbackApplied) {
      el.dataset.fallbackApplied = '1';
      var label = (el.alt || 'OpenBrowser').slice(0, 28).replace(/[<>&"]/g, '');
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">' +
        '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#09090b"/></linearGradient></defs>' +
        '<rect width="640" height="400" fill="url(#g)"/>' +
        '<text x="50%" y="50%" fill="#a1a1aa" font-family="Inter,sans-serif" font-size="18" text-anchor="middle" dy=".3em">' + label + '</text></svg>';
      el.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
  }, true);

  // Auto-render Lucide icons on load and whenever DOM updates dynamically
  function renderLucideIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch (e) {}
    }
  }
  document.addEventListener('DOMContentLoaded', function() {
    renderLucideIcons();
    var observer = new MutationObserver(function() { renderLucideIcons(); });
    if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  });
  window.addEventListener('load', renderLucideIcons);
</script>
<style>
  * { scrollbar-width: thin; scrollbar-color: #27272a transparent; }
  body {
    background-color: #09090b;
    color: #f4f4f5;
    font-family: 'Inter', ui-sans-serif, system-ui, -apple-system, sans-serif;
    margin: 0;
    min-height: 100vh;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3, h4 { font-family: 'Plus Jakarta Sans', 'Inter', sans-serif; }
</style>`;

  const trimmed = rawHtml.trim();
  const hasFullHtml = /<html[\s>]/i.test(trimmed);

  if (hasFullHtml) {
    if (/<head[\s>]/i.test(trimmed)) {
      return trimmed.replace(/<head([^>]*)>/i, `<head$1>${headAssets}`);
    }
    return `${headAssets}${trimmed}`;
  }

  return `<!doctype html>
<html lang="uk" class="dark">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${headAssets}
</head>
<body class="p-6 md:p-8">
${trimmed}
</body>
</html>`;
}

export function CanvasStage({
  space,
  isStreaming,
  liveToolEvents,
  chatOpen,
  onToggleChat,
  onSelectSnapshot,
  onSendAction,
  onStarterPrompt,
}: CanvasStageProps) {
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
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
      {/* Top Browser Omnibar */}
      <header className="h-12 shrink-0 border-b border-zinc-800/80 px-4 flex items-center justify-between gap-3 bg-zinc-950/90 backdrop-blur">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-2 w-2 rounded-full bg-indigo-500 shrink-0 shadow-[0_0_8px_rgba(99,102,241,0.8)]" />
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-800/90 max-w-md min-w-0">
            <span className="text-[11px] font-mono text-zinc-500 shrink-0">openbrowser://</span>
            <h1 className="text-xs font-medium text-zinc-100 truncate">
              {activeSnapshot?.title || space.title}
            </h1>
            {space.snapshots.length > 0 && (
              <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                v{space.activeSnapshotIndex + 1}/{space.snapshots.length}
              </span>
            )}
          </div>
          {isStreaming && (
            <span className="inline-flex items-center gap-1.5 text-xs text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-2.5 py-0.5 rounded-full">
              <Sparkles className="w-3 h-3 animate-pulse" />
              Агент будує UI...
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
                onClick={() => setViewport((v) => (v === 'desktop' ? 'mobile' : 'desktop'))}
                title={viewport === 'desktop' ? 'Mobile view' : 'Desktop view'}
                className={`p-1.5 rounded-lg transition ${
                  viewport === 'mobile'
                    ? 'bg-indigo-500/20 text-indigo-300'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70'
                }`}
              >
                {viewport === 'desktop' ? (
                  <Monitor className="w-4 h-4" />
                ) : (
                  <Smartphone className="w-4 h-4" />
                )}
              </button>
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
      <div className="flex-1 relative min-h-0 flex justify-center bg-zinc-950 overflow-hidden">
        {/* Live Thinking HUD when morphing an existing UI */}
        {activeSnapshot && isStreaming && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-4 py-2 rounded-full bg-zinc-900/90 backdrop-blur-md border border-indigo-500/40 shadow-[0_0_30px_rgba(99,102,241,0.25)]">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400 shrink-0" />
            <span className="text-xs font-medium text-zinc-100 max-w-xs truncate">
              {liveToolEvents.length > 0
                ? liveToolEvents[liveToolEvents.length - 1].summary ||
                  (liveToolEvents[liveToolEvents.length - 1].name === 'search_web'
                    ? `Шукаю: ${String(liveToolEvents[liveToolEvents.length - 1].args?.query || '')}`
                    : liveToolEvents[liveToolEvents.length - 1].name === 'fetch_page'
                      ? `Читаю сайт...`
                      : liveToolEvents[liveToolEvents.length - 1].name === 'render_ui'
                        ? 'Оновлюю інтерфейс...'
                        : 'Обробляю...')
                : 'Агент думає над оновленням UI...'}
            </span>
          </div>
        )}

        {!activeSnapshot && isStreaming ? (
          /* Full-Stage Live Thinking Canvas before first UI arrives */
          <div className="h-full w-full flex flex-col items-center justify-center p-8 relative">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.12),transparent_60%)] pointer-events-none" />
            <div className="max-w-xl w-full space-y-6 relative z-10">
              <div className="flex flex-col items-center text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center shadow-[0_0_30px_rgba(99,102,241,0.2)]">
                  <Sparkles className="w-6 h-6 text-indigo-400 animate-pulse" />
                </div>
                <h2 className="text-xl font-semibold text-zinc-100">
                  OpenBrowser збирає інтерфейс...
                </h2>
                <p className="text-xs text-zinc-400">
                  Агент в реальному часі шукає реальні сайти, витягує продукти й фото та будує сцену
                </p>
              </div>

              {/* Live Tool Timeline Cards */}
              <div className="space-y-2">
                {liveToolEvents.length === 0 ? (
                  <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center gap-3 text-xs text-zinc-300">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
                    <span>Аналізую запит і планую кроки...</span>
                  </div>
                ) : (
                  liveToolEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className={`p-3.5 rounded-2xl border flex items-center gap-3 text-xs transition-all ${
                        ev.status === 'running'
                          ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-100'
                          : 'bg-zinc-900/70 border-zinc-800 text-zinc-300'
                      }`}
                    >
                      {ev.status === 'running' ? (
                        <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
                      ) : ev.name === 'search_web' ? (
                        <Search className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : ev.name === 'fetch_page' ? (
                        <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      <span className="truncate">
                        {ev.summary ||
                          (ev.name === 'search_web'
                            ? `Шукаю в мережі: ${String(ev.args?.query || '')}`
                            : ev.name === 'fetch_page'
                              ? `Читаю сторінку: ${String(ev.args?.url || '')}`
                              : ev.name === 'render_ui'
                                ? `Генерую UI: ${String(ev.args?.title || '')}`
                                : ev.name)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {/* Shimmering Wireframe Skeleton Preview */}
              <div className="grid grid-cols-3 gap-3 pt-2 opacity-60">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="rounded-2xl bg-zinc-900/80 border border-zinc-800/80 p-3 space-y-2.5 animate-pulse"
                  >
                    <div className="h-20 rounded-xl bg-zinc-800/80" />
                    <div className="h-3 w-3/4 rounded bg-zinc-800" />
                    <div className="h-2.5 w-1/2 rounded bg-zinc-800/60" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : !activeSnapshot ? (
          <div className="h-full w-full overflow-y-auto flex flex-col items-center justify-center p-8">
            <div className="max-w-2xl w-full space-y-8">
              <div className="text-center space-y-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-medium">
                  <Sparkles className="w-3.5 h-3.5" />
                  AI Generative Browser
                </div>
                <h2 className="text-3xl font-semibold tracking-tight text-zinc-100">
                  Що відкриємо в OpenBrowser?
                </h2>
                <p className="text-sm text-zinc-400 max-w-lg mx-auto">
                  Агент уточнить деталі, пройдеться по реальних сайтах і збере один чистий
                  інтерактивний інтерфейс із перемикачем сайтів, фото та фільтрами.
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
          <pre className="h-full w-full overflow-auto p-5 text-xs font-mono text-zinc-300 bg-zinc-950 leading-relaxed">
            <code>
              {activeSnapshot.kind && activeSnapshot.kind !== 'html' && activeSnapshot.data
                ? JSON.stringify(activeSnapshot.data, null, 2)
                : activeSnapshot.html}
            </code>
          </pre>
        ) : (
          <div
            className={`h-full transition-all duration-300 ${
              viewport === 'mobile'
                ? 'w-[410px] my-3 rounded-3xl border border-zinc-800 overflow-hidden shadow-2xl'
                : 'w-full'
            }`}
          >
            {activeSnapshot.kind === 'catalog' && activeSnapshot.data ? (
              <CatalogView
                key={`${activeSnapshot.id}-${reloadNonce}`}
                data={activeSnapshot.data as CatalogData}
                onSendAction={onSendAction}
                onPrompt={onStarterPrompt}
              />
            ) : activeSnapshot.kind === 'dashboard' && activeSnapshot.data ? (
              <DashboardView
                key={`${activeSnapshot.id}-${reloadNonce}`}
                data={activeSnapshot.data as DashboardData}
                onPrompt={onStarterPrompt}
              />
            ) : activeSnapshot.kind === 'planner' && activeSnapshot.data ? (
              <PlannerView
                key={`${activeSnapshot.id}-${reloadNonce}`}
                data={activeSnapshot.data as PlannerData}
                onPrompt={onStarterPrompt}
              />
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
        )}
      </div>
    </div>
  );
}
