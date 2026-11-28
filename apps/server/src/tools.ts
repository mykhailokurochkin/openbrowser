import * as cheerio from 'cheerio';
import crypto from 'node:crypto';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import { appendMemory, saveSkill } from './store.js';
import type {
  CatalogData,
  ClarifyingQuestion,
  DashboardData,
  LlmConfig,
  PlannerData,
  Space,
  UiSnapshot,
} from './types.js';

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
      name: 'search_images',
      description:
        'Fetch 100% REAL, verified, non-blocked image URLs for TV show characters/actors (via TVMaze), OR for any people, places, landmarks, resorts, cities, or topics (via Wikipedia). ALWAYS call this whenever the user asks for real photos of characters, actors, places, or topics!',
      parameters: {
        type: 'object',
        properties: {
          tvShow: {
            type: 'string',
            description:
              'Optional English TV show name (e.g. "The Mentalist", "Breaking Bad", "Stranger Things") to get official character portraits AND actor portraits.',
          },
          queries: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Optional list of 1–10 names/topics to look up real photos on Wikipedia (e.g. ["Simon Baker", "Буковель", "Драгобрат"]).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_places',
      description:
        'Find REAL local businesses/places (pizzerias, cafes, restaurants, bars, shops, hotels) in ANY city or small town using OpenStreetMap (Nominatim + Overpass). ALWAYS call this FIRST when the user asks about local food, pizza, cafes, or places in a specific city/town!',
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: 'City or town name (e.g. "Бурштин Україна", "Львів Україна", "Київ")',
          },
          area: {
            type: 'string',
            description:
              'Optional district, neighborhood, or street for large cities (e.g. "Поділ", "вул. Хрещатик", "Центр")',
          },
          category: {
            type: 'string',
            description: 'What kind of places: "pizza", "restaurant", "cafe", "food", "hotel", "pharmacy", "bar"',
          },
        },
        required: ['city'],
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
      name: 'render_catalog',
      description:
        'PREFERRED tool for shopping, food/pizza delivery, laptops, cars, real estate, restaurants, hotels, or comparing products/services across multiple sites. Renders a polished, 100% working interactive React catalog with site switcher tabs, live search, price slider, tag filters, sorting, Quick-View modal, and side-by-side comparison matrix.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short app title (e.g. "Піца з доставкою — Київ")' },
          subtitle: { type: 'string', description: 'Short subtitle mentioning sites compared' },
          currency: { type: 'string', description: 'Currency symbol, e.g. "₴", "$", "€"' },
          items: {
            type: 'array',
            description: '8 to 16 rich real items across 2–4 real sites',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                site: { type: 'string', description: 'Store/brand name, e.g. "Domino\'s", "OLX", "Rozetka"' },
                domain: { type: 'string', description: 'Clean domain for favicon, e.g. "dominos.ua", "olx.ua"' },
                price: { type: 'number', description: 'Numeric price for filtering & sorting' },
                priceLabel: { type: 'string', description: 'Optional formatted price string' },
                image: { type: 'string', description: 'Real image URL if available' },
                url: { type: 'string', description: 'Direct link to product/menu page' },
                badge: { type: 'string', description: 'Optional highlight badge like "Топ вибір", "Хіт", "Найкраща ціна"' },
                rating: { type: 'number', description: 'Optional rating 1-5' },
                description: { type: 'string', description: 'Short rich description / ingredients / condition' },
                tags: { type: 'array', items: { type: 'string' }, description: '2-4 filterable tags' },
                specs: {
                  type: 'object',
                  description: 'Key-value specs for Quick-View & Comparison table (e.g. {"RAM": "18 GB", "SSD": "512 GB", "Стан": "Ідеальний"})',
                  additionalProperties: { type: 'string' },
                },
              },
              required: ['title', 'site', 'domain'],
            },
          },
          suggestedActions: {
            type: 'array',
            description: '3-4 clickable follow-up AI chips shown at the top',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                prompt: { type: 'string' },
              },
              required: ['label', 'prompt'],
            },
          },
        },
        required: ['title', 'items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_dashboard',
      description:
        'PREFERRED tool for budget trackers, habit trackers, finance analytics, expense logs, or KPI dashboards. Renders a 100% working interactive React dashboard with KPI cards, category breakdown chart, live filters, and working Add/Toggle/Delete records.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          subtitle: { type: 'string' },
          currency: { type: 'string' },
          metrics: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                value: { type: 'string' },
                change: { type: 'string' },
                tone: { type: 'string', enum: ['indigo', 'emerald', 'amber', 'rose'] },
              },
              required: ['label', 'value'],
            },
          },
          records: {
            type: 'array',
            description: '6 to 14 realistic records / expenses / habits',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                category: { type: 'string' },
                amount: { type: 'number' },
                type: { type: 'string', enum: ['income', 'expense', 'habit'] },
                date: { type: 'string' },
                done: { type: 'boolean' },
                note: { type: 'string' },
              },
              required: ['title', 'category', 'amount'],
            },
          },
          suggestedActions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                prompt: { type: 'string' },
              },
              required: ['label', 'prompt'],
            },
          },
        },
        required: ['title', 'records'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_planner',
      description:
        'PREFERRED tool for trip itineraries, weekend plans, study roadmaps, event schedules, or step-by-step plans. Renders a 100% working interactive React planner with day/phase tabs, progress bar, live budget calculator, and editable checklist.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          subtitle: { type: 'string' },
          currency: { type: 'string' },
          sections: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string', description: 'e.g. "День 1 — Приїзд і центр"' },
                subtitle: { type: 'string' },
                steps: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      time: { type: 'string' },
                      title: { type: 'string' },
                      location: { type: 'string' },
                      cost: { type: 'number' },
                      notes: { type: 'string' },
                      url: { type: 'string' },
                      done: { type: 'boolean' },
                    },
                    required: ['title'],
                  },
                },
              },
              required: ['title', 'steps'],
            },
          },
          checklist: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                text: { type: 'string' },
                done: { type: 'boolean' },
              },
              required: ['text'],
            },
          },
          suggestedActions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                prompt: { type: 'string' },
              },
              required: ['label', 'prompt'],
            },
          },
        },
        required: ['title', 'sections'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_ui',
      description:
        'Custom HTML/Tailwind/Alpine.js sandbox tool ONLY for unique interactive widgets that do not fit render_catalog, render_dashboard, or render_planner (e.g. custom calculators, mini-games, interactive diagrams).',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short title for this interface/app (2-5 words)' },
          summary: { type: 'string', description: 'One-sentence summary of what was built or updated in the UI' },
          html: {
            type: 'string',
            description:
              'HTML body markup using Tailwind CSS + Alpine.js (x-data, x-model, x-show, @click) + Lucide icons. Use window.workspace.sendAction(action, payload) for AI callbacks.',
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

async function searchImages(params: {
  tvShow?: string;
  queries?: string[];
}): Promise<{
  tvCast?: Array<{
    character: string;
    actor: string;
    characterImage?: string;
    actorImage?: string;
  }>;
  images?: Array<{ query: string; title: string; imageUrl?: string; pageUrl?: string }>;
}> {
  const result: {
    tvCast?: Array<{
      character: string;
      actor: string;
      characterImage?: string;
      actorImage?: string;
    }>;
    images?: Array<{ query: string; title: string; imageUrl?: string; pageUrl?: string }>;
  } = {};

  if (params.tvShow) {
    try {
      const tvRes = await fetch(
        `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(params.tvShow)}&embed=cast`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (tvRes.ok) {
        const tv = (await tvRes.json()) as {
          _embedded?: {
            cast?: Array<{
              character?: { name?: string; image?: { medium?: string; original?: string } };
              person?: { name?: string; image?: { medium?: string; original?: string } };
            }>;
          };
        };
        result.tvCast = (tv._embedded?.cast || []).slice(0, 12).map((c) => ({
          character: c.character?.name || '',
          actor: c.person?.name || '',
          characterImage: c.character?.image?.medium || c.character?.image?.original,
          actorImage: c.person?.image?.medium || c.person?.image?.original,
        }));
      }
    } catch {
      // ignore
    }
  }

  if (params.queries && params.queries.length > 0) {
    const lookups = await Promise.all(
      params.queries.slice(0, 10).map(async (query) => {
        const isCyrillic = /[а-яіїєґ]/i.test(query);
        const langs = isCyrillic ? ['uk', 'en'] : ['en', 'uk'];
        for (const lang of langs) {
          try {
            const searchRes = await fetch(
              `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&srsearch=${encodeURIComponent(query)}`,
              {
                headers: { 'User-Agent': 'OpenBrowser/1.0 (https://openbrowser-nine.vercel.app)' },
                signal: AbortSignal.timeout(8000),
              }
            );
            if (!searchRes.ok) continue;
            const searchData = (await searchRes.json()) as {
              query?: { search?: Array<{ title: string }> };
            };
            const pageTitle = searchData.query?.search?.[0]?.title;
            if (!pageTitle) continue;

            const sumRes = await fetch(
              `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle.replace(/ /g, '_'))}`,
              {
                headers: { 'User-Agent': 'OpenBrowser/1.0 (https://openbrowser-nine.vercel.app)' },
                signal: AbortSignal.timeout(8000),
              }
            );
            if (!sumRes.ok) continue;
            const sum = (await sumRes.json()) as {
              title?: string;
              thumbnail?: { source?: string };
              originalimage?: { source?: string };
              content_urls?: { desktop?: { page?: string } };
            };
            const imageUrl = sum.thumbnail?.source || sum.originalimage?.source;
            if (imageUrl) {
              return {
                query,
                title: sum.title || pageTitle,
                imageUrl,
                pageUrl: sum.content_urls?.desktop?.page,
              };
            }
          } catch {
            // try next lang
          }
        }
        return { query, title: query, imageUrl: undefined };
      })
    );
    result.images = lookups;
  }

  return result;
}

interface LocalPlace {
  name: string;
  amenity: string;
  cuisine?: string;
  address?: string;
  phone?: string;
  website?: string;
  instagram?: string;
  hours?: string;
  mapsUrl: string;
}

async function searchPlaces(
  city: string,
  category = 'food',
  area?: string
): Promise<{ city: string; places: LocalPlace[] }> {
  const geoQuery = area ? `${area}, ${city}` : city;
  const geoRes = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(geoQuery)}`,
    {
      headers: { 'User-Agent': 'OpenBrowser/1.0 (https://openbrowser-nine.vercel.app)' },
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!geoRes.ok) throw new Error(`Geocoding failed (${geoRes.status})`);
  const geo = (await geoRes.json()) as Array<{ display_name: string; lat: string; lon: string }>;
  if (!geo.length) {
    return { city: geoQuery, places: [] };
  }

  const { lat, lon, display_name } = geo[0];
  const radius = area ? 2000 : 4500;
  const catLower = category.toLowerCase();
  const amenityFilter =
    catLower.includes('hotel') || catLower.includes('житло')
      ? '["tourism"~"hotel|hostel|guest_house|motel"]'
      : catLower.includes('pharm') || catLower.includes('аптек')
        ? '["amenity"="pharmacy"]'
        : '["amenity"~"restaurant|cafe|fast_food|bar|pub"]';

  const overpassQuery = `[out:json][timeout:15];(node${amenityFilter}(around:${radius},${lat},${lon});way${amenityFilter}(around:${radius},${lat},${lon}););out center tags;`;
  const ovRes = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: `data=${encodeURIComponent(overpassQuery)}`,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': 'OpenBrowser/1.0 (https://openbrowser-nine.vercel.app)',
    },
    signal: AbortSignal.timeout(18000),
  });
  if (!ovRes.ok) throw new Error(`Overpass failed (${ovRes.status})`);
  const ov = (await ovRes.json()) as {
    elements?: Array<{
      lat?: number;
      lon?: number;
      center?: { lat: number; lon: number };
      tags?: Record<string, string>;
    }>;
  };

  const seenNames = new Set<string>();
  const places: LocalPlace[] = [];

  for (const el of ov.elements || []) {
    const tags = el.tags || {};
    const name = (tags.name || tags['name:uk'] || '').trim();
    if (!name || seenNames.has(name.toLowerCase())) continue;
    seenNames.add(name.toLowerCase());

    const street = tags['addr:street'];
    const house = tags['addr:housenumber'];
    const address = street ? (house ? `${street}, ${house}` : street) : undefined;
    const website = tags.website || tags['contact:website'];
    const instagram = tags['contact:instagram'] || tags.instagram;

    places.push({
      name,
      amenity: tags.amenity || tags.tourism || 'place',
      cuisine: tags.cuisine,
      address,
      phone: tags.phone || tags['contact:phone'],
      website,
      instagram,
      hours: tags.opening_hours,
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${city}`)}`,
    });
  }

  // Prioritize exact category matches (e.g. pizza first when searching pizza!)
  if (catLower.includes('pizz') || catLower.includes('піц')) {
    places.sort((a, b) => {
      const aMatch = /pizz|піц/i.test(`${a.name} ${a.cuisine || ''}`) ? 0 : 1;
      const bMatch = /pizz|піц/i.test(`${b.name} ${b.cuisine || ''}`) ? 0 : 1;
      return aMatch - bMatch;
    });
  }

  return { city: display_name, places: places.slice(0, 18) };
}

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
        .filter((r) => r.url.startsWith('http') && !/exa\.ai/i.test(r.url));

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

    case 'search_images': {
      const tvShow = rawArgs.tvShow ? String(rawArgs.tvShow).trim() : undefined;
      const queries = Array.isArray(rawArgs.queries)
        ? rawArgs.queries.map((q) => String(q).trim()).filter(Boolean)
        : undefined;
      if (!tvShow && (!queries || queries.length === 0)) {
        throw new Error('search_images requires tvShow or queries');
      }
      const data = await searchImages({ tvShow, queries });
      const count =
        (data.tvCast?.length || 0) +
        (data.images?.filter((i) => Boolean(i.imageUrl)).length || 0);
      return {
        output: JSON.stringify(data, null, 2),
        summary: `Знайшов ${count} реальних фото (${tvShow || queries?.slice(0, 3).join(', ')})`,
      };
    }

    case 'search_places': {
      const city = String(rawArgs.city || '').trim();
      const area = rawArgs.area ? String(rawArgs.area).trim() : undefined;
      const category = String(rawArgs.category || 'food').trim();
      if (!city) throw new Error('Missing city');
      const data = await searchPlaces(city, category, area);
      const placeLabel = area ? `${city} (${area})` : city;
      return {
        output: JSON.stringify(data, null, 2),
        summary: `Знайшов ${data.places.length} реальних закладів у "${placeLabel}"`,
      };
    }

    case 'search_web': {
      const query = String(rawArgs.query || '').trim();
      if (!query) throw new Error('Missing query');
      const data = await searchWeb(query, ctx.llmConfig);
      const output =
        data.results.length === 0
          ? JSON.stringify({
              results: [],
              warning:
                '0 web results found. NEVER invent fake store names, fake prices, or fake Unsplash photos. Use search_places for local towns or tell the user honestly.',
            })
          : JSON.stringify(data, null, 2);
      return {
        output,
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

    case 'render_catalog': {
      const title = String(rawArgs.title || 'Каталог').trim();
      const rawItems = Array.isArray(rawArgs.items) ? rawArgs.items : [];
      if (rawItems.length === 0) throw new Error('render_catalog requires at least 1 item');

      const data: CatalogData = {
        title,
        subtitle: rawArgs.subtitle ? String(rawArgs.subtitle).trim() : undefined,
        currency: rawArgs.currency ? String(rawArgs.currency).trim() : '₴',
        items: rawItems.map((raw, idx) => {
          const item = raw as Record<string, unknown>;
          const domain = String(item.domain || '')
            .replace(/^https?:\/\//, '')
            .replace(/^www\./, '')
            .split('/')[0];
          const priceNum =
            typeof item.price === 'number'
              ? item.price
              : typeof item.price === 'string'
                ? Number(item.price.replace(/[^\d.]/g, '')) || undefined
                : undefined;
          const rawImg = item.image ? String(item.image).trim() : '';
          const isFakeStockImage =
            /unsplash\.com|pexels\.com|pixabay\.com|placeholder\.com|picsum\.photos|via\.placeholder/i.test(
              rawImg
            );
          return {
            id: String(item.id || `item-${idx + 1}`),
            title: String(item.title || `Варіант ${idx + 1}`),
            site: String(item.site || domain || 'Сайт'),
            domain: domain || 'example.com',
            price: priceNum,
            priceLabel: item.priceLabel ? String(item.priceLabel) : undefined,
            image: rawImg && !isFakeStockImage ? rawImg : undefined,
            url: item.url ? String(item.url) : undefined,
            badge: item.badge ? String(item.badge) : undefined,
            rating: typeof item.rating === 'number' ? item.rating : undefined,
            description: item.description ? String(item.description) : undefined,
            tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
            specs:
              item.specs && typeof item.specs === 'object'
                ? Object.fromEntries(
                    Object.entries(item.specs as Record<string, unknown>).map(([k, v]) => [
                      k,
                      String(v),
                    ])
                  )
                : {},
          };
        }),
        suggestedActions: Array.isArray(rawArgs.suggestedActions)
          ? (rawArgs.suggestedActions as Array<Record<string, unknown>>)
              .map((a) => ({
                label: String(a.label || ''),
                action: 'suggested_prompt',
                prompt: String(a.prompt || a.label || ''),
              }))
              .filter((a) => a.label)
          : undefined,
      };

      const uniqueSites = new Set(data.items.map((i) => i.site)).size;
      const summary = `Зібрав ${data.items.length} варіантів із ${uniqueSites} сайтів у «${title}»`;
      const snapshot: UiSnapshot = {
        id: crypto.randomUUID(),
        kind: 'catalog',
        title,
        summary,
        html: '',
        data,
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
        output: JSON.stringify({ ok: true, snapshotId: snapshot.id, itemsCount: data.items.length }),
        summary,
      };
    }

    case 'render_dashboard': {
      const title = String(rawArgs.title || 'Дашборд').trim();
      const rawRecords = Array.isArray(rawArgs.records) ? rawArgs.records : [];
      const data: DashboardData = {
        title,
        subtitle: rawArgs.subtitle ? String(rawArgs.subtitle).trim() : undefined,
        currency: rawArgs.currency ? String(rawArgs.currency).trim() : '₴',
        metrics: Array.isArray(rawArgs.metrics)
          ? (rawArgs.metrics as Array<Record<string, unknown>>).map((m) => ({
              label: String(m.label || ''),
              value: String(m.value || ''),
              change: m.change ? String(m.change) : undefined,
              tone: (['indigo', 'emerald', 'amber', 'rose'].includes(String(m.tone))
                ? String(m.tone)
                : 'indigo') as 'indigo' | 'emerald' | 'amber' | 'rose',
            }))
          : undefined,
        records: rawRecords.map((raw, idx) => {
          const r = raw as Record<string, unknown>;
          return {
            id: String(r.id || `rec-${idx + 1}`),
            title: String(r.title || `Запис ${idx + 1}`),
            category: String(r.category || 'Інше'),
            amount: Number(r.amount) || 0,
            type: (['income', 'expense', 'habit'].includes(String(r.type))
              ? String(r.type)
              : 'expense') as 'income' | 'expense' | 'habit',
            date: r.date ? String(r.date) : undefined,
            done: Boolean(r.done),
            note: r.note ? String(r.note) : undefined,
          };
        }),
        suggestedActions: Array.isArray(rawArgs.suggestedActions)
          ? (rawArgs.suggestedActions as Array<Record<string, unknown>>)
              .map((a) => ({
                label: String(a.label || ''),
                action: 'suggested_prompt',
                prompt: String(a.prompt || a.label || ''),
              }))
              .filter((a) => a.label)
          : undefined,
      };

      const summary = `Створив інтерактивний дашборд «${title}» (${data.records.length} записів)`;
      const snapshot: UiSnapshot = {
        id: crypto.randomUUID(),
        kind: 'dashboard',
        title,
        summary,
        html: '',
        data,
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
        output: JSON.stringify({ ok: true, snapshotId: snapshot.id }),
        summary,
      };
    }

    case 'render_planner': {
      const title = String(rawArgs.title || 'Планувальник').trim();
      const rawSections = Array.isArray(rawArgs.sections) ? rawArgs.sections : [];
      if (rawSections.length === 0) throw new Error('render_planner requires at least 1 section');

      const data: PlannerData = {
        title,
        subtitle: rawArgs.subtitle ? String(rawArgs.subtitle).trim() : undefined,
        currency: rawArgs.currency ? String(rawArgs.currency).trim() : '₴',
        sections: rawSections.map((raw, sIdx) => {
          const sec = raw as Record<string, unknown>;
          const rawSteps = Array.isArray(sec.steps) ? sec.steps : [];
          return {
            id: String(sec.id || `sec-${sIdx + 1}`),
            title: String(sec.title || `Етап ${sIdx + 1}`),
            subtitle: sec.subtitle ? String(sec.subtitle) : undefined,
            steps: rawSteps.map((st, idx) => {
              const step = st as Record<string, unknown>;
              return {
                id: String(step.id || `step-${sIdx + 1}-${idx + 1}`),
                time: step.time ? String(step.time) : undefined,
                title: String(step.title || `Крок ${idx + 1}`),
                location: step.location ? String(step.location) : undefined,
                cost: typeof step.cost === 'number' ? step.cost : undefined,
                notes: step.notes ? String(step.notes) : undefined,
                url: step.url ? String(step.url) : undefined,
                done: Boolean(step.done),
              };
            }),
          };
        }),
        checklist: Array.isArray(rawArgs.checklist)
          ? (rawArgs.checklist as Array<Record<string, unknown>>).map((c, idx) => ({
              id: String(c.id || `chk-${idx + 1}`),
              text: String(c.text || ''),
              done: Boolean(c.done),
            }))
          : [],
        suggestedActions: Array.isArray(rawArgs.suggestedActions)
          ? (rawArgs.suggestedActions as Array<Record<string, unknown>>)
              .map((a) => ({
                label: String(a.label || ''),
                action: 'suggested_prompt',
                prompt: String(a.prompt || a.label || ''),
              }))
              .filter((a) => a.label)
          : undefined,
      };

      const summary = `Склав інтерактивний план «${title}» (${data.sections.length} етапів)`;
      const snapshot: UiSnapshot = {
        id: crypto.randomUUID(),
        kind: 'planner',
        title,
        summary,
        html: '',
        data,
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
        output: JSON.stringify({ ok: true, snapshotId: snapshot.id }),
        summary,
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
      // Block hallucinated stock photo URLs (Unsplash/Pexels/Picsum) in custom HTML too!
      html = html.replace(
        /https?:\/\/(?:images\.)?(?:unsplash\.com|pexels\.com|picsum\.photos|via\.placeholder\.com|placeholder\.com)[^\s"'<>)]*/gi,
        ''
      );
      if (!html) throw new Error('Missing html');

      const snapshot: UiSnapshot = {
        id: crypto.randomUUID(),
        kind: 'html',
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
