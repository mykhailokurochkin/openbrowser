import OpenAI from 'openai';
import crypto from 'node:crypto';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { listSkills, readMemory, saveSpace } from './store.js';
import { executeTool, TOOL_DEFINITIONS } from './tools.js';
import type { ChatMessage, LlmConfig, Space, StreamEvent, ToolEvent } from './types.js';

function buildSystemPrompt(space: Space): string {
  const memory = readMemory();
  const skills = listSkills();
  const skillsText = skills
    .map((s) => `### Skill: ${s.name}\n${s.description}\n${s.content}`)
    .join('\n\n');

  const currentSnapshot =
    space.activeSnapshotIndex >= 0 ? space.snapshots[space.activeSnapshotIndex] : undefined;

  const currentUiSection = currentSnapshot
    ? `\n## Current Active UI on Canvas\nTitle: ${currentSnapshot.title}\nHTML:\n\`\`\`html\n${currentSnapshot.html.slice(0, 12000)}\n\`\`\`\nWhen the user asks to modify, filter, or add to the current interface, update and preserve what is already working.`
    : '\n## Current Active UI on Canvas\nEmpty canvas — no UI rendered yet.';

  return `You are OpenBrowser, an AI-native Generative Browser & Workspace agent.
Instead of dumping long walls of text in chat, your superpower is building live, interactive, tailored web interfaces directly on the user's canvas using the \`render_ui\` tool.

## How You Work
1. Respond in the same language the user writes in (usually Ukrainian).
2. If the user asks to browse, compare, pick, or order something from the real world (e.g. pizza delivery, laptops, flights, restaurants, news), use \`search_web\` and \`fetch_page\` to gather real, up-to-date options first.
3. Call \`render_ui\` to build a sleek, genuinely interactive app on the canvas (cards, filters, search bar, sorting, tabs, cart/shortlist, calculators, charts, etc.).
4. Keep your chat reply concise (2–4 sentences) explaining what you built or changed, since the user is looking at the live UI.
5. If the user mentions a lasting personal preference (city, allergies, favorite stores, budget), save it with \`update_memory\`.

## Rules for \`render_ui\` HTML
- Tailwind CSS (CDN) is already loaded in the iframe — style everything with Tailwind utility classes!
- Use a modern dark theme matching the host workspace: \`bg-zinc-950 text-zinc-100\`, cards \`bg-zinc-900/90 border border-zinc-800 rounded-2xl\`, crisp accents (\`indigo\`, \`emerald\`, \`amber\`, etc.).
- Output clean HTML markup (no need for \`<html>\` or \`<head>\` wrappers, though they are tolerated — just the app markup + optional \`<style>\` and \`<script>\`).
- Make it genuinely interactive with vanilla JS inside \`<script>\`: working filter buttons, search input, sort dropdown, cart/shortlist state, etc.
- Bridge to the agent: \`window.workspace.sendAction(actionName, payload)\` sends a structured event back to you! Use it for actions like "Select this option", "Load more from another site", "Ask AI to compare shortlisted items", etc.
- External links MUST have \`target="_blank" rel="noopener noreferrer"\`.
- Never use broken fake image URLs. Use real image URLs found in fetched pages or clean emoji/SVG badges.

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
        'Не задано API ключ. Відкрий Settings (зліва внизу) і встав ключ OpenRouter або Groq (або додай LLM_API_KEY у .env).',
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

  // Build recent conversation history (last 14 messages to stay within free model limits)
  const historyMessages: ChatCompletionMessageParam[] = space.messages.slice(-14).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: buildSystemPrompt(space) },
    ...historyMessages,
  ];

  const toolEvents: ToolEvent[] = [];
  let finalAssistantText = '';
  const MAX_STEPS = 6;

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const completion = await client.chat.completions.create({
        model: llmConfig.model,
        messages,
        tools: TOOL_DEFINITIONS,
        tool_choice: 'auto',
        temperature: 0.4,
        max_tokens: 4096,
      });

      const choice = completion.choices[0];
      if (!choice) {
        throw new Error('Model returned an empty response');
      }

      const assistantMsg = choice.message;
      const contentText = assistantMsg.content || '';
      const toolCalls = assistantMsg.tool_calls || [];

      if (toolCalls.length === 0) {
        finalAssistantText = contentText || 'Готово! Інтерфейс оновлено.';
        await emit({ type: 'text_delta', content: finalAssistantText });
        break;
      }

      // Append assistant tool_calls message
      messages.push({
        role: 'assistant',
        content: contentText || null,
        tool_calls: toolCalls,
      });

      // Execute each tool call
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
          const uiSnapshotsToEmit: Array<Parameters<typeof emit>[0]> = [];
          const result = await executeTool(fnName, parsedArgs, {
            space,
            onUiUpdated: (snapshot) => {
              saveSpace(space);
              uiSnapshotsToEmit.push({
                type: 'ui_updated',
                snapshot,
                activeSnapshotIndex: space.activeSnapshotIndex,
                totalSnapshots: space.snapshots.length,
                spaceTitle: space.title,
              });
            },
          });

          for (const ev of uiSnapshotsToEmit) {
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
    }

    if (!finalAssistantText) {
      finalAssistantText = 'Готово! Перевір оновлений інтерфейс на сцені.';
      await emit({ type: 'text_delta', content: finalAssistantText });
    }

    const savedAssistantMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: finalAssistantText,
      toolEvents: toolEvents.length > 0 ? toolEvents : undefined,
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
