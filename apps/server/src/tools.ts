import * as cheerio from 'cheerio';
import crypto from 'node:crypto';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import { appendMemory, saveSkill } from './store.js';
import type { ClarifyingQuestion, LlmConfig, Space, UiSnapshot } from './types.js';

export const TOOL_DEFINITIONS: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'ask_user',
      description:
        'Ask the user a quick clarifying question with clickable pill options BEFORE searching or building the UI when key preferences are missing (e.g. city, budget, preferred sites/brands, condition new vs used). Use this when 1 quick question will dramatically improve the result.',
      parameters: {
        type: 'object',
        properties: {
          question: {
            type: 'string',
            description: 'Short, clear clarifying question in the user language',
          },
          options: {
            type: 'array',
            description: '3 to 6 concise clickable choices',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', description: 'Short button label (1-4 words)' },
                description: { type: 'string', description: 'Optional brief hint' },
              },
              required: ['label'],
            },
          },
          allowCustom: {
            type: 'boolean',
            description: 'Whether user can also type a custom answer in chat (default true)',
          },
        },
        required: ['question', 'options'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_web',
      description:
        'Search the web using DuckDuckGo to find real websites, stores, menus, product listings, prices, and reviews.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Search query (e.g. "доставка піци Київ меню ціни" or "купити MacBook Pro M3 Pro б/у Україна")',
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
        'Fetch a real webpage and extract structured metadata: site title, favicon, brand color, real product image URLs, product links, and clean readable content.',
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
        'Render or update the rich interactive HTML/Tailwind/JS interface shown on the main OpenBrowser canvas. Always build a polished, multi-site, interactive experience with real product data, filters, comparison/cart drawer, and Lucide icons.',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Short title for this interface/app (2-5 words)',
          },
          summary: {
            type: 'string',
            description: 'One-sentence summary of what was built or updated in the UI',
          },
          html: {
            type: 'string',
            description:
              'Complete HTML body markup (with optional <style> and <script>). Tailwind CSS, Plus Jakarta Sans font, Lucide icons (<i data-lucide="icon-name"></i>), and Chart.js are preloaded in the host iframe. Use window.workspace.sendAction(action, payload) for interactive buttons that talk back to the agent.',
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
        'Save an important user preference or fact to long-term memory (e.g. city, favorite stores, budget, dietary preferences).',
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
        'Save a reusable skill/workflow (e.g. how to parse a favorite site or build a specific type of UI) for future sessions.',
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

interface SearchResultItem {
  title: string;
  url: string;
  domain: string;
  favicon: string;
  price?: string;
  snippet: string;
}

async function searchWithGroqBrowser(
  query: string,
  apiKey: string
): Promise<SearchResultItem[]> {
  const modelsToTry = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
  let lastError: string | null = null;

  for (const model of modelsToTry) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: 2600,
          temperature: 0.15,
          reasoning_effort: 'low',
          messages: [
            {
              role: 'user',
              content: `Search the live web thoroughly for: "${query}".
Return ONLY a valid JSON array (no markdown fences, no extra text) of 10 to 14 diverse, real, currently available results across MULTIPLE different websites/stores (include real product/menu items, exact prices, specs, ratings if available):
[{"title":"...","url":"https://...","domain":"example.com","price":"exact price if found","snippet":"rich real details, specs, ingredients or condition"}]`,
            },
          ],
          tools: [{ type: 'browser_search' }],
        }),
        signal: AbortSignal.timeout(45000),
      });

      if (!res.ok) {
        lastError = `${model} HTTP ${res.status}`;
        continue;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content || '';
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      if (!jsonMatch) continue;

      const parsed = JSON.parse(jsonMatch[0]) as Array<Record<string, unknown>>;
      const cleaned = parsed
        .map((item) => {
          const url = String(item.url || '').trim();
          let domain = String(item.domain || '').trim();
          if (!domain && url) {
            try {
              domain = new URL(url).hostname.replace(/^www\./, '');
            } catch {
              domain = '';
            }
          }
          return {
            title: String(item.title || domain || 'Result').trim(),
            url,
            domain,
            favicon: domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=64` : '',
            price: item.price ? String(item.price).trim() : undefined,
            snippet: String(item.snippet || '').trim(),
          };
        })
        .filter((r) => r.url.startsWith('http'));

      if (cleaned.length > 0) return cleaned;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (lastError) {
    console.error('[searchWithGroqBrowser error]', lastError);
  }
  return [];
}

async function searchWeb(
  query: string,
  llmConfig?: LlmConfig
): Promise<{ results: SearchResultItem[] }> {
  // Primary: Groq native server-side browser_search (works even if chat provider is OpenRouter, as long as server has GROQ_API_KEY!)
  const groqKey = llmConfig?.groqApiKey || (llmConfig?.provider === 'groq' ? llmConfig.apiKey : '');
  if (groqKey) {
    try {
      const groqResults = await searchWithGroqBrowser(query, groqKey);
      if (groqResults.length > 0) {
        return { results: groqResults };
      }
    } catch (err) {
      console.error('[searchWithGroqBrowser fallback]', err);
    }
  }

  // Fallback: DuckDuckGo HTML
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
  const results: SearchResultItem[] = [];

  $('.result').each((_, el) => {
    if (results.length >= 8) return;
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
      let domain = '';
      try {
        domain = new URL(href).hostname.replace(/^www\./, '');
      } catch {
        domain = '';
      }
      results.push({
        title,
        url: href,
        domain,
        favicon: domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=64` : '',
        snippet,
      });
    }
  });

  return { results };
}

function resolveUrl(base: string, candidate?: string): string | null {
  if (!candidate) return null;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  try {
    return new URL(trimmed, base).toString();
  } catch {
    return null;
  }
}

async function fetchPage(url: string): Promise<{
  url: string;
  domain: string;
  title: string;
  favicon: string;
  themeColor: string | null;
  images: Array<{ url: string; alt: string }>;
  content: string;
}> {
  let domain = '';
  try {
    domain = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    domain = '';
  }

  const favicon = domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=64` : '';
  let title = domain || url;
  let themeColor: string | null = null;
  const images: Array<{ url: string; alt: string }> = [];
  let fallbackBodyText = '';

  // Fetch raw HTML in parallel with Jina Reader so we get BOTH real product images/branding AND clean markdown
  const [rawHtmlResult, jinaResult] = await Promise.allSettled([
    fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'uk-UA,uk;q=0.9,en-US;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    }).then((r) => (r.ok ? r.text() : '')),
    fetch(`https://r.jina.ai/${url}`, {
      headers: {
        Accept: 'text/plain',
        'X-Return-Format': 'markdown',
      },
      signal: AbortSignal.timeout(13000),
    }).then((r) => (r.ok ? r.text() : '')),
  ]);

  if (rawHtmlResult.status === 'fulfilled' && rawHtmlResult.value) {
    const $ = cheerio.load(rawHtmlResult.value);
    title = $('meta[property="og:title"]').attr('content')?.trim() || $('title').text().trim() || title;
    themeColor = $('meta[name="theme-color"]').attr('content')?.trim() || null;

    const seenImgs = new Set<string>();
    const ogImage = resolveUrl(url, $('meta[property="og:image"]').attr('content'));
    if (ogImage) {
      seenImgs.add(ogImage);
      images.push({ url: ogImage, alt: title });
    }

    $('img').each((_, el) => {
      if (images.length >= 10) return;
      const src =
        $(el).attr('src') ||
        $(el).attr('data-src') ||
        $(el).attr('data-lazy-src') ||
        $(el).attr('srcset')?.split(',')[0]?.trim().split(' ')[0];
      const resolved = resolveUrl(url, src);
      if (!resolved || seenImgs.has(resolved)) return;
      if (/\.(svg|ico)(\?|$)/i.test(resolved) || /pixel|tracker|logo|icon|sprite/i.test(resolved)) return;
      seenImgs.add(resolved);
      images.push({
        url: resolved,
        alt: ($(el).attr('alt') || '').trim().slice(0, 60),
      });
    });

    $('script, style, noscript, svg, iframe').remove();
    fallbackBodyText = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 2600);
  }

  let markdown =
    jinaResult.status === 'fulfilled' && jinaResult.value.trim().length > 100
      ? jinaResult.value.slice(0, 2600)
      : fallbackBodyText;

  if (!markdown) {
    throw new Error(`Could not extract readable content from ${url}`);
  }

  // Also capture markdown image links if HTML didn't yield enough (e.g. JS-rendered SPA)
  if (images.length < 6) {
    const mdImgRegex = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g;
    const seen = new Set(images.map((i) => i.url));
    let match: RegExpExecArray | null;
    while ((match = mdImgRegex.exec(markdown)) !== null && images.length < 10) {
      const imgUrl = match[2];
      if (!seen.has(imgUrl) && !/\.(svg|ico)(\?|$)/i.test(imgUrl)) {
        seen.add(imgUrl);
        images.push({ url: imgUrl, alt: match[1].slice(0, 60) });
      }
    }
  }

  return {
    url,
    domain,
    title,
    favicon,
    themeColor,
    images,
    content: markdown,
  };
}

export interface ToolExecutionContext {
  space: Space;
  llmConfig: LlmConfig;
  onUiUpdated: (snapshot: UiSnapshot) => void;
  onAskUser: (question: ClarifyingQuestion) => void;
}

export async function executeTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<{ output: string; summary: string; stopTurn?: boolean }> {
  switch (name) {
    case 'ask_user': {
      const question = String(rawArgs.question || '').trim();
      const rawOptions = Array.isArray(rawArgs.options) ? rawArgs.options : [];
      const options = rawOptions
        .map((o) => {
          if (typeof o === 'string') return { label: o };
          const obj = o as Record<string, unknown>;
          return {
            label: String(obj.label || '').trim(),
            description: obj.description ? String(obj.description).trim() : undefined,
          };
        })
        .filter((o) => o.label);

      if (!question || options.length === 0) {
        throw new Error('ask_user requires a question and at least one option');
      }

      const payload: ClarifyingQuestion = {
        question,
        options,
        allowCustom: rawArgs.allowCustom !== false,
      };
      ctx.onAskUser(payload);

      return {
        output: JSON.stringify({ ok: true, awaitingUserAnswer: true }),
        summary: `Запитав користувача: "${question}"`,
        stopTurn: true,
      };
    }

    case 'search_web': {
      const query = String(rawArgs.query || '').trim();
      if (!query) throw new Error('Missing query');
      const data = await searchWeb(query, ctx.llmConfig);
      return {
        output: JSON.stringify(data, null, 2),
        summary: `Знайшов ${data.results.length} результатів для "${query}"`,
      };
    }

    case 'fetch_page': {
      const url = String(rawArgs.url || '').trim();
      if (!url) throw new Error('Missing url');
      const data = await fetchPage(url);
      return {
        output: JSON.stringify(data, null, 2),
        summary: `Прочитав ${data.domain || url} (${data.images.length} фото)`,
      };
    }

    case 'render_ui': {
      const title = String(rawArgs.title || 'OpenBrowser App').trim();
      const summary = String(rawArgs.summary || 'Updated workspace UI').trim();
      let html = String(
        rawArgs.html || rawArgs.code || rawArgs.content || rawArgs.markup || ''
      ).trim();
      // Strip accidental markdown fences if model wrapped HTML in ```html ... ```
      html = html.replace(/^```(?:html)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
      if (!html) throw new Error('Missing html');

      const snapshot: UiSnapshot = {
        id: crypto.randomUUID(),
        title,
        summary,
        html,
        createdAt: new Date().toISOString(),
      };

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
        summary: `Згенерував UI: "${title}"`,
      };
    }

    case 'update_memory': {
      const note = String(rawArgs.note || '').trim();
      if (!note) throw new Error('Missing note');
      appendMemory(note);
      return {
        output: JSON.stringify({ ok: true, saved: note }),
        summary: `Запам'ятав: ${note.slice(0, 60)}`,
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
        summary: `Зберіг скіл "${saved.name}"`,
      };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
