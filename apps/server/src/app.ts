import path from 'node:path';
import dotenv from 'dotenv';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { streamSSE } from 'hono/streaming';
import {
  createSpace,
  deleteSpace,
  getSpace,
  listSkills,
  listSpaces,
  readMemory,
  saveSpace,
  writeMemory,
} from './store.js';
import { runAgentTurn } from './agent.js';
import type { LlmConfig, ProviderId } from './types.js';

if (!process.env.VERCEL) {
  dotenv.config({ path: path.resolve(process.cwd(), '..', '..', '.env') });
}

export const app = new Hono();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  })
);

const PROVIDER_DEFAULTS: Record<ProviderId, { baseUrl: string; model: string }> = {
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    model: 'gemini-3.5-flash-lite',
  },
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-20b',
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'nvidia/nemotron-3.5-lightning:free',
  },
};

function resolveLlmConfig(providerInput?: string): LlmConfig {
  const provider: ProviderId =
    providerInput === 'groq' || providerInput === 'openrouter' || providerInput === 'gemini'
      ? providerInput
      : 'gemini';
  const geminiApiKey = process.env.GEMINI_API_KEY || '';
  const groqApiKey = process.env.GROQ_API_KEY || process.env.LLM_API_KEY || '';
  const openrouterApiKey = process.env.OPENROUTER_API_KEY || '';

  const apiKey =
    provider === 'gemini'
      ? geminiApiKey
      : provider === 'openrouter'
        ? openrouterApiKey
        : groqApiKey;

  return {
    provider,
    baseUrl: PROVIDER_DEFAULTS[provider].baseUrl,
    model: PROVIDER_DEFAULTS[provider].model,
    apiKey,
    geminiApiKey,
    groqApiKey,
    openrouterApiKey,
  };
}

app.get('/api/health', (c) => {
  const geminiReady = Boolean(process.env.GEMINI_API_KEY);
  const groqReady = Boolean(process.env.GROQ_API_KEY || process.env.LLM_API_KEY);
  const openrouterReady = Boolean(process.env.OPENROUTER_API_KEY);
  return c.json({
    ok: true,
    providers: {
      gemini: { ready: geminiReady, model: PROVIDER_DEFAULTS.gemini.model },
      groq: { ready: groqReady, model: PROVIDER_DEFAULTS.groq.model },
      openrouter: { ready: openrouterReady, model: PROVIDER_DEFAULTS.openrouter.model },
    },
  });
});

app.get('/api/spaces', (c) => {
  return c.json({ spaces: listSpaces() });
});

app.post('/api/spaces', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'New Space';
  const space = createSpace(title);
  return c.json({ space }, 201);
});

app.get('/api/spaces/:id', (c) => {
  const space = getSpace(c.req.param('id'));
  if (!space) return c.json({ error: 'Space not found' }, 404);
  return c.json({ space });
});

app.delete('/api/spaces/:id', (c) => {
  const ok = deleteSpace(c.req.param('id'));
  if (!ok) return c.json({ error: 'Space not found' }, 404);
  return c.json({ ok: true });
});

app.patch('/api/spaces/:id/snapshot', async (c) => {
  const space = getSpace(c.req.param('id'));
  if (!space) return c.json({ error: 'Space not found' }, 404);
  const body = await c.req.json().catch(() => ({}));
  const index = Number(body.index);
  if (!Number.isInteger(index) || index < 0 || index >= space.snapshots.length) {
    return c.json({ error: 'Invalid snapshot index' }, 400);
  }
  space.activeSnapshotIndex = index;
  saveSpace(space);
  return c.json({ space });
});

app.post('/api/spaces/:id/chat', async (c) => {
  const spaceId = c.req.param('id');
  let space = getSpace(spaceId);
  if (!space) {
    const now = new Date().toISOString();
    space = saveSpace({
      id: spaceId,
      title: 'New Space',
      messages: [],
      snapshots: [],
      activeSnapshotIndex: -1,
      createdAt: now,
      updatedAt: now,
    });
  }

  const body = await c.req.json().catch(() => ({}));
  const userMessage = typeof body.message === 'string' ? body.message.trim() : '';
  if (!userMessage) {
    return c.json({ error: 'Message is required' }, 400);
  }

  const llmConfig = resolveLlmConfig(typeof body.provider === 'string' ? body.provider : 'gemini');

  return streamSSE(c, async (stream) => {
    await runAgentTurn({
      space,
      userMessage,
      llmConfig,
      emit: async (event) => {
        await stream.writeSSE({
          event: event.type,
          data: JSON.stringify(event),
        });
      },
    });
  });
});

app.get('/api/memory', (c) => {
  return c.json({ content: readMemory(), skills: listSkills() });
});

app.put('/api/memory', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.content !== 'string') {
    return c.json({ error: 'content must be a string' }, 400);
  }
  writeMemory(body.content);
  return c.json({ ok: true });
});
