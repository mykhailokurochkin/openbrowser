import type { HealthInfo, LlmConfig, Skill, Space, StreamEvent } from './types';

export async function fetchHealth(): Promise<HealthInfo> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Server unavailable');
  return res.json();
}

export async function listSpaces(): Promise<Space[]> {
  const res = await fetch('/api/spaces');
  const data = await res.json();
  return data.spaces;
}

export async function createSpace(title?: string): Promise<Space> {
  const res = await fetch('/api/spaces', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  const data = await res.json();
  return data.space;
}

export async function deleteSpace(id: string): Promise<void> {
  await fetch(`/api/spaces/${id}`, { method: 'DELETE' });
}

export async function setSpaceSnapshot(id: string, index: number): Promise<Space> {
  const res = await fetch(`/api/spaces/${id}/snapshot`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ index }),
  });
  const data = await res.json();
  return data.space;
}

export async function fetchMemory(): Promise<{ content: string; skills: Skill[] }> {
  const res = await fetch('/api/memory');
  return res.json();
}

export async function saveMemory(content: string): Promise<void> {
  await fetch('/api/memory', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  });
}

export async function streamChat(params: {
  spaceId: string;
  message: string;
  llmConfig?: Partial<LlmConfig>;
  onEvent: (event: StreamEvent) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const res = await fetch(`/api/spaces/${params.spaceId}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: params.message,
      llmConfig: params.llmConfig,
    }),
    signal: params.signal,
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => 'Request failed');
    params.onEvent({ type: 'error', message: errText });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedTerminalEvent = false;

  const processChunk = (chunk: string) => {
    const dataLines = chunk
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());
    if (dataLines.length === 0) return;

    try {
      const parsed = JSON.parse(dataLines.join('\n')) as StreamEvent;
      if (parsed.type === 'done' || parsed.type === 'error') {
        receivedTerminalEvent = true;
      }
      params.onEvent(parsed);
    } catch {
      // ignore malformed chunk
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';
    for (const chunk of chunks) {
      processChunk(chunk);
    }
  }

  if (buffer.trim()) {
    processChunk(buffer);
  }

  if (!receivedTerminalEvent) {
    params.onEvent({
      type: 'error',
      message: 'Сервер закрив зʼєднання без відповіді. Перевір модель або API-ключ у Налаштуваннях.',
    });
  }
}
