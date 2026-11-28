import { useState } from 'react';
import { Check, KeyRound, X } from 'lucide-react';
import type { LlmConfig } from '../types';

interface SettingsModalProps {
  config: LlmConfig;
  hasServerDefaultKey: boolean;
  onSave: (config: LlmConfig) => void;
  onClose: () => void;
}

const PRESETS = [
  {
    id: 'groq',
    label: 'Groq (Free & Fast)',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b',
    models: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'],
    keyHint: 'gsk_...',
    keyUrl: 'https://console.groq.com/keys',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (Free)',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    models: [
      'nvidia/nemotron-3-ultra-550b-a55b:free',
      'google/gemma-4-31b-it:free',
      'openrouter/free',
    ],
    keyHint: 'sk-or-v1-...',
    keyUrl: 'https://openrouter.ai/keys',
  },
];

export function SettingsModal({
  config,
  hasServerDefaultKey,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [model, setModel] = useState(config.model);
  const [apiKey, setApiKey] = useState(config.apiKey);

  const activePreset = PRESETS.find((p) => p.baseUrl === baseUrl);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-zinc-100">Налаштування LLM (OpenRouter / Groq)</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Presets */}
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-2">Швидкий пресет</label>
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((preset) => {
                const selected = baseUrl === preset.baseUrl;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setBaseUrl(preset.baseUrl);
                      setModel(preset.model);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-medium border text-left transition ${
                      selected
                        ? 'bg-indigo-500/15 border-indigo-500/50 text-indigo-200'
                        : 'bg-zinc-950/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* API Key */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-zinc-400">API Key</label>
              {activePreset && (
                <a
                  href={activePreset.keyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-indigo-400 hover:underline"
                >
                  Отримати безплатний ключ →
                </a>
              )}
            </div>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={
                hasServerDefaultKey
                  ? 'Використовується ключ із .env (можна перевизначити)'
                  : activePreset?.keyHint || 'Встав API ключ'
              }
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Зберігається локально в твоєму браузері (або задай <code className="text-zinc-400">LLM_API_KEY</code> у <code className="text-zinc-400">.env</code>).
            </p>
          </div>

          {/* Model */}
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">Модель</label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-mono text-zinc-100 focus:outline-none focus:border-indigo-500"
            />
            {activePreset && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {activePreset.models.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModel(m)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono border transition ${
                      model === m
                        ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Base URL */}
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Base URL (OpenAI-compatible)
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-300 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-zinc-800 flex justify-end gap-2 bg-zinc-950/40">
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
          >
            Скасувати
          </button>
          <button
            onClick={() => {
              onSave({ baseUrl: baseUrl.trim(), model: model.trim(), apiKey: apiKey.trim() });
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition"
          >
            <Check className="w-3.5 h-3.5" />
            Зберегти
          </button>
        </div>
      </div>
    </div>
  );
}
