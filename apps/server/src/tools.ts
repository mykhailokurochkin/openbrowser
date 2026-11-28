import * as cheerio from 'cheerio';
import crypto from 'node:crypto';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import { appendMemory, saveSkill } from './store.js';
import type { Space, UiSnapshot } from './types.js';

export const TOOL_DEFINITIONS: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'search_web',
      description:
        'Search the web using DuckDuckGo to find websites, menus, prices, reviews, or up-to-date information.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The search query (e.g. "доставка піци Київ меню ціни" or "best laptops 2026")',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_page',
      description:
        'Fetch and extract clean readable text/markdown from a specific URL (menus, product listings, articles).',
      parameters: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'Full URL starting with http:// or https://',
          },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_ui',
      description:
        'Render or update the interactive HTML/Tailwind/JS interface shown on the main workspace canvas. Always use this when creating or updating the workspace UI.',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Short title for this interface/app (2-5 words)',
          },
          summary: {
            type: 'string',
            description: 'One-sentence summary of what changed in the UI',
          },
          html: {
            type: 'string',
            description:
              'Complete HTML body markup (may include <style> and <script> tags). Tailwind CSS is already loaded in the host iframe. Use window.workspace.sendAction(action, payload) for interactive buttons that should talk back to the agent.',
          },
        },
        required: ['title', 'summary', 'html'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_memory',
      description:
        'Save an important user preference or fact to long-term memory (e.g. favorite food, city, dietary restrictions, preferred style).',
      parameters: {
        type: 'object',
        properties: {
          note: {
            type: 'string',
            description: 'Concise fact or preference to remember',
          },
        },
        required: ['note'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'save_skill',
      description:
        'Save a reusable skill/workflow (e.g. how to parse a favorite site or build a specific type of dashboard) for future sessions.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Short skill name' },
          description: { type: 'string', description: 'When to use this skill' },
          instructions: { type: 'string', description: 'Step-by-step markdown instructions' },
        },
        required: ['name', 'description', 'instructions'],
      },
    },
  },
];

async function searchWeb(query: string): Promise<{ results: Array<{ title: string; url: string; snippet: string }> }> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7',
    },
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    throw new Error(`Search failed with status ${res.status}`);
  }

  const html = await res.text();
  const $ = cheerio.load(html);
  const results: Array<{ title: string; url: string; snippet: string }> = [];

  $('.result').each((_, el) => {
    if (results.length >= 6) return;
    const titleEl = $(el).find('.result__a');
    const title = titleEl.text().trim();
    let href = titleEl.attr('href') || '';
    const snippet = $(el).find('.result__snippet').text().trim();

    if (href.includes('uddg=')) {
      try {
        const parsed = new URL(href, 'https://duckduckgo.com');
        const uddg = parsed.searchParams.get('uddg');
        if (uddg) href = uddg;
      } catch {
        // keep original href
      }
    }

    if (title && href) {
      results.push({ title, url: href, snippet });
    }
  });

  return { results };
}

async function fetchPage(url: string): Promise<{ url: string; content: string }> {
  // Primary: Jina Reader converts JS-heavy pages into clean markdown for free
  try {
    const jinaRes = await fetch(`https://r.jina.ai/${url}`, {
      headers: {
        Accept: 'text/plain',
        'X-Return-Format': 'markdown',
      },
      signal: AbortSignal.timeout(15000),
    });
    if (jinaRes.ok) {
      const text = await jinaRes.text();
      if (text.trim().length > 100) {
        return { url, content: text.slice(0, 7500) };
      }
    }
  } catch {
    // fallback below
  }

  // Fallback: direct fetch + cheerio text extraction
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    },
    signal: AbortSignal.timeout(12000),
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch ${url} (HTTP ${res.status})`);
  }

  const html = await res.text();
  const $ = cheerio.load(html);
  $('script, style, noscript, svg, iframe').remove();
  const title = $('title').text().trim();
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();

  return {
    url,
    content: `# ${title}\n\n${bodyText.slice(0, 7000)}`,
  };
}

export interface ToolExecutionContext {
  space: Space;
  onUiUpdated: (snapshot: UiSnapshot) => void;
}

export async function executeTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<{ output: string; summary: string }> {
  switch (name) {
    case 'search_web': {
      const query = String(rawArgs.query || '').trim();
      if (!query) throw new Error('Missing query');
      const data = await searchWeb(query);
      return {
        output: JSON.stringify(data, null, 2),
        summary: `Found ${data.results.length} results for "${query}"`,
      };
    }

    case 'fetch_page': {
      const url = String(rawArgs.url || '').trim();
      if (!url) throw new Error('Missing url');
      const data = await fetchPage(url);
      return {
        output: data.content,
        summary: `Read ${url} (${data.content.length} chars)`,
      };
    }

    case 'render_ui': {
      const title = String(rawArgs.title || 'Workspace App').trim();
      const summary = String(rawArgs.summary || 'Updated workspace UI').trim();
      const html = String(rawArgs.html || '').trim();
      if (!html) throw new Error('Missing html');

      const snapshot: UiSnapshot = {
        id: crypto.randomUUID(),
        title,
        summary,
        html,
        createdAt: new Date().toISOString(),
      };

      // If user had undone to an earlier snapshot, discard forward branch
      if (ctx.space.activeSnapshotIndex < ctx.space.snapshots.length - 1) {
        ctx.space.snapshots = ctx.space.snapshots.slice(0, ctx.space.activeSnapshotIndex + 1);
      }
      ctx.space.snapshots.push(snapshot);
      ctx.space.activeSnapshotIndex = ctx.space.snapshots.length - 1;
      if (ctx.space.title === 'New Space' || ctx.space.snapshots.length === 1) {
        ctx.space.title = title;
      }

      ctx.onUiUpdated(snapshot);

      return {
        output: JSON.stringify({ ok: true, snapshotId: snapshot.id, title }),
        summary: `Rendered "${title}"`,
      };
    }

    case 'update_memory': {
      const note = String(rawArgs.note || '').trim();
      if (!note) throw new Error('Missing note');
      appendMemory(note);
      return {
        output: JSON.stringify({ ok: true, saved: note }),
        summary: `Remembered: ${note.slice(0, 60)}`,
      };
    }

    case 'save_skill': {
      const skillName = String(rawArgs.name || '').trim();
      const description = String(rawArgs.description || '').trim();
      const instructions = String(rawArgs.instructions || '').trim();
      if (!skillName || !instructions) throw new Error('Missing skill name or instructions');
      const saved = saveSkill(skillName, description, instructions);
      return {
        output: JSON.stringify({ ok: true, slug: saved.slug }),
        summary: `Saved skill "${saved.name}"`,
      };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
