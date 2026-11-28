import OpenAI from 'openai';
import crypto from 'node:crypto';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { listSkills, readMemory, saveSpace } from './store.js';
import { executeTool, TOOL_DEFINITIONS } from './tools.js';
import type { ChatMessage, ClarifyingQuestion, LlmConfig, Space, StreamEvent, ToolEvent } from './types.js';

function buildSystemPrompt(space: Space): string {
  const memory = readMemory().slice(0, 600);
  const currentSnapshot =
    space.activeSnapshotIndex >= 0 ? space.snapshots[space.activeSnapshotIndex] : undefined;

  const currentUiSection = currentSnapshot
    ? `\n## Active UI on Canvas (${currentSnapshot.title})\n\`\`\`html\n${currentSnapshot.html.slice(0, 4500)}\n\`\`\``
    : '\n## Active UI on Canvas\nEmpty.';

  return `You are **OpenBrowser**, a lively, high-craft AI Generative Browser agent.
Reply in the user's language (Ukrainian if Ukrainian).

## Workflow (BE THOROUGH & ENERGETIC — NEVER LAZY!)
1. If key constraints are missing (city, budget, preferred stores), call \`ask_user\` once with 3–5 clickable options.
2. For real-world products, food, listings, or comparisons:
   - Call \`search_web\` (returns 10–14 real results across multiple sites) and call \`fetch_page\` on **2–3 distinct real sites** to extract real photos, prices, and extra items.
3. ALWAYS call \`render_ui\` to build a **rich, lively, interactive multi-site web app** — NEVER a tiny boring 3-card page!

## Secret to Rich, Lively UIs in \`render_ui\` (CRITICAL!)
Preloaded in iframe: Tailwind CSS, Plus Jakarta Sans/Inter fonts, Lucide icons (\`<i data-lucide="sparkles" class="w-4 h-4"></i>\`), Chart.js, and \`window.workspace.sendAction(action, payload)\`.
- **DATA-DRIVEN ARCHITECTURE:** Put **10 to 16 rich real items** into a JS array \`const ITEMS = [...]\` (each with \`id, site, domain, title, price, priceNum, image, url, badge, tags, specs, description\`) and render them via a clean JS \`render()\` function! Never hand-duplicate HTML cards and NEVER write placeholder comments.
- **LIVELY INTERACTIVE FEATURES (include all that fit):**
  1. **KPI Summary Strip** at top (total options found, number of sites, min/avg price, best value pick).
  2. **Multi-Site Switcher Tabs** ("Всі сайти" + each real store with \`https://www.google.com/s2/favicons?domain=...&sz=64\` and live count badge).
  3. **Live Controls Bar:** instant search input, interactive category/tag filter chips, max-price range slider, sort dropdown (ціна ↑/↓, рейтинг), and Grid/List view toggle.
  4. **Rich Product Cards** (\`bg-zinc-900/80 border border-white/10 rounded-2xl hover:border-indigo-500/50 hover:-translate-y-0.5 transition-all\`): real photo (\`aspect-[16/10] object-cover\`), store badge, "Топ вибір / Найкраща ціна" badges, specs pills, prominent price, "Детальніше" (opens sleek Quick-View Modal!), "Порівняти / В кошик" toggle, and \`target="_blank"\` store link.
  5. **Quick-View Modal + Side-by-Side Comparison Drawer:** clicking a card opens full details; selecting 2+ items shows a floating bottom bar with "Порівняти обрані" (live comparison table modal!) + "Запитати AI" (\`window.workspace.sendAction('compare_selected', selected)\`).
  6. **Quick AI Action Chips** ("Знайти ще дешевше", "Додати ще сайти", "Показати графік цін") wired to \`window.workspace.sendAction(...)\`.

## Memory
${memory}${currentUiSection}`;
}

export async function runAgentTurn(params: {
  space: Space;
  userMessage: string;
  llmConfig: LlmConfig;
  emit: (event: StreamEvent) => Promise<void> | void;
}): Promise<void> {
  const { space, userMessage, llmConfig, emit } = params;

  if (!llmConfig.apiKey) {
    await emit({
      type: 'error',
      message:
        'Не задано API ключ. Відкрий Налаштування LLM (зліва внизу) і встав ключ Groq або OpenRouter (або додай LLM_API_KEY у .env).',
    });
    return;
  }

  const userMsg: ChatMessage = {
    id: crypto.randomUUID(),
    role: 'user',
    content: userMessage,
    createdAt: new Date().toISOString(),
  };
  space.messages.push(userMsg);
  saveSpace(space);

  const client = new OpenAI({
    baseURL: llmConfig.baseUrl,
    apiKey: llmConfig.apiKey,
    defaultHeaders: {
      'HTTP-Referer': 'http://localhost:5173',
      'X-Title': 'OpenBrowser',
    },
  });

  const historyMessages: ChatCompletionMessageParam[] = space.messages.slice(-6).map((m) => ({
    role: m.role,
    content: m.content.slice(0, 800),
  }));

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: buildSystemPrompt(space) },
    ...historyMessages,
  ];

  const toolEvents: ToolEvent[] = [];
  let clarifyingQuestion: ClarifyingQuestion | undefined;
  let finalAssistantText = '';
  let didRenderUi = false;
  let searchCallsUsed = 0;
  let activeModel = llmConfig.model;
  const GEMINI_FALLBACK_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.8-flash',
    'gemini-3.5-flash',
    'gemma-4-31b-it',
  ];
  const GROQ_FALLBACK_MODELS = ['openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b'];
  const OPENROUTER_FALLBACK_MODELS = [
    'nvidia/nemotron-3.5-lightning:free',
    'nvidia/nemotron-3-ultra-550b-a55b:free',
    'nvidia/nemotron-3.5-super-vl:free',
    'google/gemma-4-31b-it:free',
  ];
  const MAX_STEPS = 6;

  async function createCompletionWithFallback() {
    const pool =
      llmConfig.provider === 'gemini'
        ? GEMINI_FALLBACK_MODELS
        : llmConfig.provider === 'openrouter'
          ? OPENROUTER_FALLBACK_MODELS
          : GROQ_FALLBACK_MODELS;
    const candidates = [activeModel, ...pool.filter((m) => m !== activeModel)];

    let lastErr: unknown;
    for (const candidate of candidates) {
      try {
        const res = await client.chat.completions.create({
          model: candidate,
          messages,
          tools: TOOL_DEFINITIONS,
          tool_choice: 'auto',
          temperature: 0.45,
          max_tokens: llmConfig.provider === 'gemini' ? 16384 : llmConfig.provider === 'openrouter' ? 8192 : 6000,
        });
        activeModel = candidate;
        return res;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('429') ||
          msg.includes('413') ||
          msg.includes('402') ||
          msg.includes('404') ||
          msg.includes('503') ||
          msg.toLowerCase().includes('rate limit') ||
          msg.toLowerCase().includes('too large') ||
          msg.toLowerCase().includes('high demand') ||
          msg.toLowerCase().includes('provider returned error')
        ) {
          console.warn(`[Model Fallback] ${candidate} failed (${msg.slice(0, 90)}), trying next...`);
          for (const m of messages) {
            if (m.role === 'tool' && typeof m.content === 'string' && m.content.length > 900) {
              m.content = m.content.slice(0, 900) + '\n...[trimmed]';
            }
          }
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const completion = await createCompletionWithFallback();

      const choice = completion.choices[0];
      if (!choice) {
        throw new Error('Model returned an empty response');
      }

      const assistantMsg = choice.message;
      const contentText = assistantMsg.content || '';
      const toolCalls = assistantMsg.tool_calls || [];

      if (toolCalls.length === 0) {
        // Safety net: if model wrote raw ```html ... ``` in chat instead of calling render_ui, render it automatically!
        const fencedHtmlMatch = contentText.match(/```html\s*\n([\s\S]*?)```/i);
        if (fencedHtmlMatch && fencedHtmlMatch[1].trim().length > 80) {
          const extractedHtml = fencedHtmlMatch[1].trim();
          const snapshot = {
            id: crypto.randomUUID(),
            title: space.title === 'New Space' ? 'OpenBrowser App' : space.title,
            summary: 'Rendered from HTML output',
            html: extractedHtml,
            createdAt: new Date().toISOString(),
          };
          if (space.activeSnapshotIndex < space.snapshots.length - 1) {
            space.snapshots = space.snapshots.slice(0, space.activeSnapshotIndex + 1);
          }
          space.snapshots.push(snapshot);
          space.activeSnapshotIndex = space.snapshots.length - 1;
          didRenderUi = true;
          saveSpace(space);
          await emit({
            type: 'ui_updated',
            snapshot,
            activeSnapshotIndex: space.activeSnapshotIndex,
            totalSnapshots: space.snapshots.length,
            spaceTitle: space.title,
          });
          finalAssistantText =
            contentText.replace(/```html\s*\n[\s\S]*?```/i, '').trim() ||
            'Готово! Інтерфейс оновлено на сцені.';
          await emit({ type: 'text_delta', content: finalAssistantText });
          break;
        }

        // If model stopped empty without rendering UI (e.g. Gemini MALFORMED_FUNCTION_CALL on large HTML JSON),
        // fallback cleanly to direct ```html``` output without tool JSON escaping!
        if (!contentText.trim() && !didRenderUi) {
          console.warn(`[Agent Fallback] Empty response from ${activeModel}, generating direct HTML block...`);
          const directRes = await client.chat.completions.create({
            model: activeModel,
            messages: [
              ...messages,
              {
                role: 'user',
                content:
                  'Output ONLY a complete, rich, interactive HTML/Tailwind/JS interface inside a single ```html ... ``` code block (plus 1 short Ukrainian sentence above it). Do not call any tools.',
              },
            ],
            temperature: 0.45,
            max_tokens: llmConfig.provider === 'gemini' ? 16384 : 6000,
          });
          const directText = directRes.choices[0]?.message?.content || '';
          const directHtmlMatch = directText.match(/```html\s*\n([\s\S]*?)```/i);
          if (directHtmlMatch && directHtmlMatch[1].trim().length > 80) {
            const extractedHtml = directHtmlMatch[1].trim();
            const snapshot = {
              id: crypto.randomUUID(),
              title: space.title === 'New Space' ? 'OpenBrowser App' : space.title,
              summary: 'Інтерактивний інтерфейс згенеровано на сцені',
              html: extractedHtml,
              createdAt: new Date().toISOString(),
            };
            if (space.activeSnapshotIndex < space.snapshots.length - 1) {
              space.snapshots = space.snapshots.slice(0, space.activeSnapshotIndex + 1);
            }
            space.snapshots.push(snapshot);
            space.activeSnapshotIndex = space.snapshots.length - 1;
            didRenderUi = true;
            saveSpace(space);
            await emit({
              type: 'ui_updated',
              snapshot,
              activeSnapshotIndex: space.activeSnapshotIndex,
              totalSnapshots: space.snapshots.length,
              spaceTitle: space.title,
            });
            finalAssistantText =
              directText.replace(/```html\s*\n[\s\S]*?```/i, '').trim() ||
              'Готово! Інтерфейс згенеровано на сцені.';
            await emit({ type: 'text_delta', content: finalAssistantText });
            break;
          }
        }

        finalAssistantText = contentText || (didRenderUi ? 'Готово! Інтерфейс оновлено.' : 'Не вдалося згенерувати відповідь, спробуй ще раз.');
        await emit({ type: 'text_delta', content: finalAssistantText });
        break;
      }

      // Preserve full assistant message (including Gemini 3 thought_signature metadata)
      messages.push(assistantMsg as ChatCompletionMessageParam);

      let shouldStopTurn = false;

      for (const tc of toolCalls) {
        const fnName = tc.function.name;
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.function.arguments || '{}');
        } catch {
          parsedArgs = {};
        }

        const eventId = tc.id || crypto.randomUUID();
        const safeArgsForUi =
          fnName === 'render_ui'
            ? { title: parsedArgs.title, summary: parsedArgs.summary }
            : parsedArgs;

        await emit({ type: 'tool_start', id: eventId, name: fnName, args: safeArgsForUi });

        try {
          if (fnName === 'search_web') {
            searchCallsUsed++;
            if (searchCallsUsed > 2) {
              throw new Error(
                'Search limit reached for this turn (max 2 searches). Use the results you already have and call render_ui now.'
              );
            }
          }

          const queuedEvents: StreamEvent[] = [];
          let renderedSummary: string | undefined;
          const result = await executeTool(fnName, parsedArgs, {
            space,
            llmConfig,
            onUiUpdated: (snapshot) => {
              didRenderUi = true;
              renderedSummary = snapshot.summary;
              saveSpace(space);
              queuedEvents.push({
                type: 'ui_updated',
                snapshot,
                activeSnapshotIndex: space.activeSnapshotIndex,
                totalSnapshots: space.snapshots.length,
                spaceTitle: space.title,
              });
            },
            onAskUser: (q) => {
              clarifyingQuestion = q;
              queuedEvents.push({ type: 'ask_user', question: q });
            },
          });

          for (const ev of queuedEvents) {
            await emit(ev);
          }

          toolEvents.push({
            id: eventId,
            name: fnName,
            args: safeArgsForUi,
            status: 'done',
            summary: result.summary,
          });
          await emit({
            type: 'tool_end',
            id: eventId,
            name: fnName,
            status: 'done',
            summary: result.summary,
          });

          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: result.output,
          });

          if (result.stopTurn) {
            shouldStopTurn = true;
          }
          if (fnName === 'render_ui' && renderedSummary) {
            finalAssistantText = `Готово! ${renderedSummary}`;
            shouldStopTurn = true;
          }
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          toolEvents.push({
            id: eventId,
            name: fnName,
            args: safeArgsForUi,
            status: 'error',
            summary: errMsg,
          });
          await emit({
            type: 'tool_end',
            id: eventId,
            name: fnName,
            status: 'error',
            summary: errMsg,
          });

          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify({ error: errMsg }),
          });
        }
      }

      if (shouldStopTurn) {
        if (clarifyingQuestion) {
          finalAssistantText = clarifyingQuestion.question;
        }
        if (finalAssistantText) {
          await emit({ type: 'text_delta', content: finalAssistantText });
        }
        break;
      }
    }

    if (!finalAssistantText) {
      finalAssistantText = didRenderUi
        ? 'Готово! Перевір оновлений інтерфейс на сцені.'
        : 'Не вдалося зібрати інтерфейс за цей крок — спробуй уточнити запит або повторити ще раз.';
      await emit({ type: 'text_delta', content: finalAssistantText });
    }

    const savedAssistantMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: finalAssistantText,
      toolEvents: toolEvents.length > 0 ? toolEvents : undefined,
      clarifyingQuestion,
      createdAt: new Date().toISOString(),
    };

    space.messages.push(savedAssistantMsg);
    saveSpace(space);

    await emit({ type: 'done', message: savedAssistantMsg });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error('[Agent Error]', errMsg);
    await emit({ type: 'error', message: errMsg });
  }
}
