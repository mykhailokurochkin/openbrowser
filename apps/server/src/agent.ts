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

  return `You are **OpenBrowser**, an AI Generative Browser agent.
Reply in the user's language (Ukrainian if Ukrainian).

## Workflow
1. If key constraints are missing (city, budget, preferred sites), call \`ask_user\` once with 3–4 clickable options.
2. For real-world products/food/listings, call \`search_web\` (1 query is enough!) and optionally \`fetch_page\` on 1–2 top URLs to grab real prices & photos.
3. ALWAYS call \`render_ui\` to present a rich, interactive multi-site web app on the canvas. Keep chat reply to 2 short sentences.

## Design Rules for \`render_ui\` HTML
Preloaded in iframe: Tailwind CSS, Plus Jakarta Sans/Inter fonts, Lucide icons (\`<i data-lucide="search" class="w-4 h-4"></i>\`), Chart.js, and \`window.workspace.sendAction(action, payload)\`.
- Style: obsidian dark \`bg-[#09090b]\`, glass cards \`bg-zinc-900/80 border border-white/10 rounded-2xl hover:border-indigo-500/40 transition\`.
- Multi-site showcase: top site switcher tabs (All + each real site with \`https://www.google.com/s2/favicons?domain=...&sz=64\`), live search + price filter + sort in JS, product cards with real photos (\`aspect-[16/10] object-cover\`), prices, specs, \`target="_blank"\` links, and a floating Cart/Compare bar wired to \`window.workspace.sendAction('compare_selected', items)\`.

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
          max_tokens: 6000,
        });
        activeModel = candidate;
        return res;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('429') ||
          msg.includes('413') ||
          msg.toLowerCase().includes('rate limit') ||
          msg.toLowerCase().includes('too large')
        ) {
          console.warn(`[Model Fallback] ${candidate} hit ${msg.slice(0, 80)}, compacting & trying next...`);
          // Shrink tool messages if payload was too large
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
