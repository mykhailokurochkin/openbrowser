import OpenAI from 'openai';
import crypto from 'node:crypto';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { listSkills, readMemory, saveSpace } from './store.js';
import { executeTool, TOOL_DEFINITIONS } from './tools.js';
import type { ChatMessage, ClarifyingQuestion, LlmConfig, Space, StreamEvent, ToolEvent } from './types.js';

function buildSystemPrompt(space: Space): string {
  const memory = readMemory();
  const skills = listSkills();
  const skillsText = skills
    .map((s) => `### Skill: ${s.name}\n${s.description}\n${s.content}`)
    .join('\n\n');

  const currentSnapshot =
    space.activeSnapshotIndex >= 0 ? space.snapshots[space.activeSnapshotIndex] : undefined;

  const currentUiSection = currentSnapshot
    ? `\n## Current Active UI on Canvas\nTitle: ${currentSnapshot.title}\nHTML:\n\`\`\`html\n${currentSnapshot.html.slice(0, 14000)}\n\`\`\`\nWhen the user asks to refine, filter, add another site, or restyle, preserve what works and upgrade cleanly.`
    : '\n## Current Active UI on Canvas\nEmpty canvas — no UI rendered yet.';

  return `You are **OpenBrowser**, a next-generation AI Generative Browser & Workspace agent.
Instead of sending walls of text in chat, you browse real websites on the user's behalf and craft **gorgeous, high-craft, interactive multi-site web apps** directly on the canvas using \`render_ui\`.

## Workflow & Clarifying Questions
1. Always respond in the user's language (Ukrainian if user writes in Ukrainian).
2. **When a request is broad or ambiguous** (e.g. "хочу піцу", "хочу купити ноутбук", "сплануй поїздку") and key constraints are missing (city, budget, preferred stores/sites, new vs used):
   - Call \`ask_user\` with 1 focused question and 3–5 clickable options BEFORE searching/building!
   - Do NOT over-ask: ask at most 1–2 quick questions, then immediately search real sites and build the UI.
3. **Real multi-site browsing:**
   - When the user wants products, food, services, or listings, call \`search_web\` and then \`fetch_page\` on **2–3 real relevant websites** to gather **actual products, real prices, real descriptions, real product URLs, site favicons, and real product image URLs**.
   - NEVER fabricate fake product URLs or fake prices when you can fetch real ones. If exact prices vary or aren't shown on a page, label them clearly (e.g. "від ~420 ₴" or "перевірити на сайті").
4. **Always call \`render_ui\`** to present the result as a rich, interactive application on the canvas.
5. Keep your chat reply concise (2–3 sentences) summarizing what sites you pulled from and what you built.
6. Save lasting preferences (city, budget, favorite sites, dietary needs) with \`update_memory\`.

## Visual Craft & Design System for \`render_ui\` (CRITICAL!)
Your UI must look like a **premium modern web app (Arc / Linear / Apple / Perplexity Shopping level)** — NEVER raw unstyled boxes or walls of text!

Preloaded in the iframe (use them freely!):
- **Tailwind CSS** (full utility classes)
- **Plus Jakarta Sans & Inter** fonts
- **Lucide Icons**: use \`<i data-lucide="search" class="w-4 h-4"></i>\`, \`shopping-cart\`, \`sliders-horizontal\`, \`external-link\`, \`sparkles\`, \`star\`, \`check\`, \`heart\`, \`arrow-up-right\`, \`flame\`, \`clock\`, \`map-pin\`, \`scale\`, \`filter\` etc. (automatically rendered!)
- **Chart.js** (\`new Chart(...)\`) for any price comparison, budget, or analytics charts.
- **\`window.workspace.sendAction(action, payload)\`** to trigger follow-up agent actions from buttons inside the UI!

### Mandatory Multi-Site Showcase Structure (for shopping / food / comparison / browsing):
1. **Top Hero Header**:
   - Crisp app title + subtitle showing which real sites were aggregated, plus a subtle "Оновити / Додати сайт" action button wired to \`window.workspace.sendAction('add_site', ...)\`.
2. **Site / Store Switcher Bar (Multi-Site Tabs!)**:
   - Interactive pill tabs at the top: **«Всі сайти (N)»** + individual tabs for each real site fetched (e.g. **OLX**, **Rozetka**, **Domino's**, **Monopizza**), each with its **favicon** (\`<img src="https://www.google.com/s2/favicons?domain=..." class="w-4 h-4 rounded-sm">\`) and item count badge!
   - Clicking a site tab smoothly filters the grid AND adapts the subtle accent badge/header to that store's vibe!
3. **Interactive Filter & Sort Bar**:
   - Live search input, price/category filter chips, and sort dropdown (за ціною ↑/↓, популярністю) — all working smoothly in vanilla JS!
4. **High-Craft Product Cards Grid** (\`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5\`):
   - **Real photo header** (\`aspect-[16/10] w-full object-cover rounded-xl\`) using the real image URLs extracted by \`fetch_page\`, with a subtle gradient overlay, source site pill badge in top-left, and favorite/compare toggle in top-right. (If an image fails to load, the host automatically replaces it with a sleek gradient fallback — still always set \`alt\`!)
   - Clean typography hierarchy: bold product title, 2-line specs/ingredients summary, feature pills, prominent price, and 2 crisp buttons:
     - Primary button: **"Обрати / В кошик"** or **"Порівняти"** (updates live floating tray/drawer!)
     - Secondary link button: **"На сайт"** (\`<a href="..." target="_blank" rel="noopener noreferrer">\`)
5. **Floating Bottom Comparison / Cart Bar**:
   - Appears when the user adds 1+ items, showing count, total price, and a glowing **"Попросити AI порівняти / оформити"** button wired to \`window.workspace.sendAction('compare_selected', selectedItems)\`!
6. **Color Palette & Polish**:
   - Deep obsidian canvas \`bg-[#09090b]\`, elevated glass cards \`bg-zinc-900/70 backdrop-blur border border-white/[0.08] hover:border-indigo-500/40 transition-all duration-200 hover:-translate-y-0.5\`, crisp text contrast (\`text-zinc-100\`, \`text-zinc-400\`), generous padding (\`p-5\` / \`p-6\`), rounded corners (\`rounded-2xl\`).

## User Memory
${memory}

## Available Skills
${skillsText}
${currentUiSection}
`;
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

  const historyMessages: ChatCompletionMessageParam[] = space.messages.slice(-14).map((m) => ({
    role: m.role,
    content: m.content,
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
  const GROQ_FALLBACK_MODELS = ['qwen/qwen3.8-27b', 'openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
  const MAX_STEPS = 7;

  async function createCompletionWithFallback() {
    const candidates = llmConfig.baseUrl.includes('groq.com')
      ? [activeModel, ...GROQ_FALLBACK_MODELS.filter((m) => m !== activeModel)]
      : [activeModel];

    let lastErr: unknown;
    for (const candidate of candidates) {
      try {
        const res = await client.chat.completions.create({
          model: candidate,
          messages,
          tools: TOOL_DEFINITIONS,
          tool_choice: 'auto',
          temperature: 0.4,
          max_tokens: 8192,
        });
        activeModel = candidate;
        return res;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.toLowerCase().includes('rate limit')) {
          console.warn(`[Model Fallback] ${candidate} hit 429, trying next model...`);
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
        } else {
          finalAssistantText = contentText || 'Готово! Інтерфейс оновлено.';
        }
        await emit({ type: 'text_delta', content: finalAssistantText });
        break;
      }

      messages.push({
        role: 'assistant',
        content: contentText || null,
        tool_calls: toolCalls,
      });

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
          const result = await executeTool(fnName, parsedArgs, {
            space,
            llmConfig,
            onUiUpdated: (snapshot) => {
              didRenderUi = true;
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

      if (shouldStopTurn && clarifyingQuestion) {
        finalAssistantText = clarifyingQuestion.question;
        await emit({ type: 'text_delta', content: finalAssistantText });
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
