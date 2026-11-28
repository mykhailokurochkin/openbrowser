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
import type { LlmConfig } from './types.js';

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

function getDefaultLlmConfig(): LlmConfig {
  return {
    baseUrl: process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1',
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || 'openai/gpt-oss-120b',
  };
}

app.get('/api/health', (c) => {
  const def = getDefaultLlmConfig();
  return c.json({
    ok: true,
    hasDefaultKey: Boolean(def.apiKey),
    defaultBaseUrl: def.baseUrl,
    defaultModel: def.model,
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

  const def = getDefaultLlmConfig();
  const override = body.llmConfig as Partial<LlmConfig> | undefined;
  const llmConfig: LlmConfig = {
    baseUrl: override?.baseUrl?.trim() || def.baseUrl,
    apiKey: override?.apiKey?.trim() || def.apiKey,
    model: override?.model?.trim() || def.model,
  };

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
