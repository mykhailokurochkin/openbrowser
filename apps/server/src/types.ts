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

export interface CatalogItem {
  id: string;
  title: string;
  site: string;
  domain: string;
  price?: number;
  priceLabel?: string;
  image?: string;
  url?: string;
  badge?: string;
  rating?: number;
  description?: string;
  tags?: string[];
  specs?: Record<string, string>;
}

export interface CatalogData {
  title: string;
  subtitle?: string;
  currency?: string;
  items: CatalogItem[];
  suggestedActions?: Array<{ label: string; action: string; prompt?: string }>;
}

export interface DashboardMetric {
  label: string;
  value: string;
  change?: string;
  tone?: 'indigo' | 'emerald' | 'amber' | 'rose';
}

export interface DashboardRecord {
  id: string;
  title: string;
  category: string;
  amount: number;
  type?: 'income' | 'expense' | 'habit';
  date?: string;
  done?: boolean;
  note?: string;
}

export interface DashboardData {
  title: string;
  subtitle?: string;
  currency?: string;
  metrics?: DashboardMetric[];
  records: DashboardRecord[];
  suggestedActions?: Array<{ label: string; action: string; prompt?: string }>;
}

export interface PlannerStep {
  id: string;
  time?: string;
  title: string;
  location?: string;
  cost?: number;
  notes?: string;
  url?: string;
  done?: boolean;
}

export interface PlannerSection {
  id: string;
  title: string;
  subtitle?: string;
  steps: PlannerStep[];
}

export interface PlannerData {
  title: string;
  subtitle?: string;
  currency?: string;
  sections: PlannerSection[];
  checklist?: Array<{ id: string; text: string; done?: boolean }>;
  suggestedActions?: Array<{ label: string; action: string; prompt?: string }>;
}

export type SnapshotKind = 'html' | 'catalog' | 'dashboard' | 'planner';

export interface UiSnapshot {
  id: string;
  kind?: SnapshotKind;
  title: string;
  html: string;
  data?: CatalogData | DashboardData | PlannerData;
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

export interface LlmConfig {
  provider: ProviderId;
  baseUrl: string;
  apiKey: string;
  model: string;
  geminiApiKey?: string;
  groqApiKey?: string;
  openrouterApiKey?: string;
}

export interface Skill {
  slug: string;
  name: string;
  description: string;
  content: string;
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
