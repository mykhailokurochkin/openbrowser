# OpenBrowser — AI Generative Browser & Workspace

AI-браузер / воркспейс, де агент сам шукає дані в інтернеті й генерує інтерактивний інтерфейс прямо на сцені під твою задачу (вибір піци, порівняння товарів, дашборди, планувальники тощо).

## Запуск

1. Встанови залежності:
   ```bash
   pnpm install
   ```
2. Запусти сервер + фронтенд:
   ```bash
   pnpm dev
   ```
3. Відкрий [http://localhost:5173](http://localhost:5173).
4. Натисни **Налаштування LLM** (зліва внизу) і встав безплатний ключ **OpenRouter** (`qwen/qwen3-coder:free`) або **Groq** (`qwen/qwen3-32b`), або задай `LLM_API_KEY` у файлі `.env`.

## Архітектура

- `apps/server` — Agent Harness на Hono + OpenAI-compatible SDK (інструменти: `search_web`, `fetch_page`, `render_ui`, `update_memory`, `save_skill`).
- `apps/web` — Інтерфейс воркспейсу на React + Vite + Tailwind CSS (Spaces, ізольований `iframe` з `window.workspace.sendAction(...)` мостом, Undo/Redo, перегляд коду, редактор пам'яті та скілів).
- `data/` — Локальне збереження Spaces (`spaces.json`), пам'яті (`memory/user.md`) та скілів (`skills/*.md`).
