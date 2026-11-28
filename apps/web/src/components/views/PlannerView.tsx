import { useMemo, useState } from 'react';
import { Check, Clock, ExternalLink, MapPin, Plus, Sparkles } from 'lucide-react';
import type { PlannerData } from '../../types';

interface PlannerViewProps {
  data: PlannerData;
  onPrompt: (prompt: string) => void;
}

export function PlannerView({ data, onPrompt }: PlannerViewProps) {
  const currency = data.currency || '₴';
  const [sections, setSections] = useState(data.sections);
  const [checklist, setChecklist] = useState(data.checklist || []);
  const [activeSectionId, setActiveSectionId] = useState<string>('ALL');
  const [newCheckItem, setNewCheckItem] = useState('');

  const stats = useMemo(() => {
    let totalSteps = 0;
    let doneSteps = 0;
    let totalCost = 0;
    for (const sec of sections) {
      for (const st of sec.steps) {
        totalSteps++;
        if (st.done) doneSteps++;
        if (typeof st.cost === 'number') totalCost += st.cost;
      }
    }
    const progress = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;
    return { totalSteps, doneSteps, totalCost, progress };
  }, [sections]);

  const toggleStep = (sectionId: string, stepId: string) => {
    setSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              steps: sec.steps.map((st) => (st.id === stepId ? { ...st, done: !st.done } : st)),
            }
          : sec
      )
    );
  };

  const toggleChecklist = (id: string) => {
    setChecklist((prev) => prev.map((c) => (c.id === id ? { ...c, done: !c.done } : c)));
  };

  const addChecklistItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCheckItem.trim()) return;
    setChecklist((prev) => [
      ...prev,
      { id: `chk-${Date.now()}`, text: newCheckItem.trim(), done: false },
    ]);
    setNewCheckItem('');
  };

  const visibleSections =
    activeSectionId === 'ALL'
      ? sections
      : sections.filter((s) => s.id === activeSectionId);

  return (
    <div className="h-full overflow-y-auto bg-[#09090b] text-zinc-100">
      <div className="max-w-6xl mx-auto px-5 py-6 space-y-6">
        {/* Header + Progress + Budget */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-white">{data.title}</h1>
            {data.subtitle && <p className="text-sm text-zinc-400">{data.subtitle}</p>}
          </div>
          <div className="flex items-center gap-3">
            <div className="px-4 py-2 rounded-xl bg-zinc-900 border border-white/10">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">Прогрес</div>
              <div className="text-sm font-bold text-indigo-300">
                {stats.doneSteps}/{stats.totalSteps} ({stats.progress}%)
              </div>
            </div>
            {stats.totalCost > 0 && (
              <div className="px-4 py-2 rounded-xl bg-zinc-900 border border-white/10">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">Бюджет</div>
                <div className="text-sm font-bold text-emerald-400">
                  {stats.totalCost.toLocaleString('uk-UA')} {currency}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-2 rounded-full bg-zinc-900 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-300"
            style={{ width: `${stats.progress}%` }}
          />
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveSectionId('ALL')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
              activeSectionId === 'ALL'
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-zinc-900 border-white/10 text-zinc-300 hover:border-white/20'
            }`}
          >
            Весь план
          </button>
          {sections.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSectionId(sec.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                activeSectionId === sec.id
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-zinc-900 border-white/10 text-zinc-300 hover:border-white/20'
              }`}
            >
              {sec.title}
            </button>
          ))}
        </div>

        {/* AI Follow-up Chips */}
        {data.suggestedActions && data.suggestedActions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-zinc-500 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-indigo-400" />
              Швидкі дії AI:
            </span>
            {data.suggestedActions.map((act) => (
              <button
                key={act.label}
                type="button"
                onClick={() => onPrompt(act.prompt || act.label)}
                className="px-3 py-1 rounded-full text-xs bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 text-indigo-200 transition cursor-pointer"
              >
                {act.label}
              </button>
            ))}
          </div>
        )}

        {/* Main Grid: Timeline + Checklist */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            {visibleSections.map((sec) => (
              <div
                key={sec.id}
                className="rounded-2xl bg-zinc-900/60 border border-white/10 overflow-hidden"
              >
                <div className="px-5 py-3.5 border-b border-zinc-800/80 bg-zinc-900/90">
                  <h2 className="text-sm font-semibold text-white">{sec.title}</h2>
                  {sec.subtitle && <p className="text-xs text-zinc-400 mt-0.5">{sec.subtitle}</p>}
                </div>
                <div className="divide-y divide-zinc-800/70">
                  {sec.steps.map((step) => (
                    <div
                      key={step.id}
                      className="p-4 flex items-start gap-3 hover:bg-zinc-900/80 transition"
                    >
                      <button
                        type="button"
                        onClick={() => toggleStep(sec.id, step.id)}
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition cursor-pointer ${
                          step.done
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-zinc-700 hover:border-indigo-400'
                        }`}
                      >
                        {step.done && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3
                            className={`text-sm font-medium ${
                              step.done ? 'line-through text-zinc-500' : 'text-zinc-100'
                            }`}
                          >
                            {step.title}
                          </h3>
                          {typeof step.cost === 'number' && step.cost > 0 && (
                            <span className="text-xs font-mono text-emerald-400 shrink-0">
                              {step.cost.toLocaleString('uk-UA')} {currency}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                          {step.time && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-indigo-400" />
                              {step.time}
                            </span>
                          )}
                          {step.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-rose-400" />
                              {step.location}
                            </span>
                          )}
                          {step.url && (
                            <a
                              href={step.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-indigo-400 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Посилання
                            </a>
                          )}
                        </div>
                        {step.notes && (
                          <p className="text-xs text-zinc-400 leading-relaxed">{step.notes}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Checklist Sidebar */}
          <div className="space-y-3">
            <div className="rounded-2xl bg-zinc-900/60 border border-white/10 p-4 space-y-3">
              <h2 className="text-sm font-semibold text-white">Чекліст</h2>
              <div className="space-y-2">
                {checklist.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleChecklist(item.id)}
                    className="w-full flex items-center gap-2.5 text-left text-xs p-2 rounded-xl hover:bg-zinc-800/60 transition cursor-pointer"
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        item.done
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : 'border-zinc-700'
                      }`}
                    >
                      {item.done && <Check className="w-3 h-3" />}
                    </span>
                    <span className={item.done ? 'line-through text-zinc-500' : 'text-zinc-200'}>
                      {item.text}
                    </span>
                  </button>
                ))}
              </div>
              <form onSubmit={addChecklistItem} className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={newCheckItem}
                  onChange={(e) => setNewCheckItem(e.target.value)}
                  placeholder="Додати пункт..."
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="p-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
