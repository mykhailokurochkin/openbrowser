export interface ToolEvent {
  id: string;
  name: string;
  args?: Record<string, unknown>;
  status: 'running' | 'done' | 'error';
  summary?: string;
}

export interface ClarifyingQuestion {
  question: string;
  options: Array<{ label: string; value?: string; description?: string }>;
  allowCustom?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolEvents?: ToolEvent[];
  clarifyingQuestion?: ClarifyingQuestion;
  createdAt: string;
}

export interface UiSnapshot {
  id: string;
  title: string;
  html: string;
  summary: string;
  createdAt: string;
}

export interface Space {
  id: string;
  title: string;
  messages: ChatMessage[];
  snapshots: UiSnapshot[];
  activeSnapshotIndex: number;
  createdAt: string;
  updatedAt: string;
}

export type ProviderId = 'gemini' | 'groq' | 'openrouter';

export interface Skill {
  slug: string;
  name: string;
  description: string;
  content: string;
}

export interface HealthInfo {
  ok: boolean;
  providers: {
    gemini: { ready: boolean; model: string };
    groq: { ready: boolean; model: string };
    openrouter: { ready: boolean; model: string };
  };
}

export type StreamEvent =
  | { type: 'tool_start'; id: string; name: string; args?: Record<string, unknown> }
  | { type: 'tool_end'; id: string; name: string; status: 'done' | 'error'; summary: string }
  | {
      type: 'ui_updated';
      snapshot: UiSnapshot;
      activeSnapshotIndex: number;
      totalSnapshots: number;
      spaceTitle: string;
    }
  | { type: 'text_delta'; content: string }
  | { type: 'ask_user'; question: ClarifyingQuestion }
  | { type: 'done'; message: ChatMessage }
  | { type: 'error'; message: string };
