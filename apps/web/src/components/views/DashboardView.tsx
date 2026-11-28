import { useMemo, useState } from 'react';
import { Check, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { DashboardData, DashboardRecord } from '../../types';

interface DashboardViewProps {
  data: DashboardData;
  onPrompt: (prompt: string) => void;
}

export function DashboardView({ data, onPrompt }: DashboardViewProps) {
  const currency = data.currency || '₴';
  const [records, setRecords] = useState<DashboardRecord[]>(data.records);
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newType, setNewType] = useState<'expense' | 'income' | 'habit'>('expense');

  const categories = useMemo(
    () => Array.from(new Set(records.map((r) => r.category))),
    [records]
  );

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    let habitsTotal = 0;
    let habitsDone = 0;
    const byCategory = new Map<string, number>();

    for (const r of records) {
      if (r.type === 'income') {
        income += r.amount;
      } else if (r.type === 'habit') {
        habitsTotal++;
        if (r.done) habitsDone++;
      } else {
        expense += r.amount;
        byCategory.set(r.category, (byCategory.get(r.category) || 0) + r.amount);
      }
    }

    const breakdown = Array.from(byCategory.entries())
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);

    return { income, expense, balance: income - expense, habitsTotal, habitsDone, breakdown };
  }, [records]);

  const filteredRecords = useMemo(
    () =>
      activeCategory === 'ALL'
        ? records
        : records.filter((r) => r.category === activeCategory),
    [records, activeCategory]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const rec: DashboardRecord = {
      id: `rec-${Date.now()}`,
      title: newTitle.trim(),
      category: newCategory.trim() || 'Інше',
      amount: Number(newAmount) || 0,
      type: newType,
      date: new Date().toISOString().slice(0, 10),
      done: false,
    };
    setRecords((prev) => [rec, ...prev]);
    setNewTitle('');
    setNewAmount('');
  };

  const toggleDone = (id: string) => {
    setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, done: !r.done } : r)));
  };

  const removeRecord = (id: string) => {
    setRecords((prev) => prev.filter((r) => r.id !== id));
  };

  const maxCatTotal = totals.breakdown[0]?.total || 1;

  return (
    <div className="h-full overflow-y-auto bg-[#09090b] text-zinc-100">
      <div className="max-w-5xl mx-auto px-5 py-6 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white">{data.title}</h1>
          {data.subtitle && <p className="text-sm text-zinc-400">{data.subtitle}</p>}
        </div>

        {/* Live Recalculated KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {totals.income > 0 && (
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/10">
              <div className="text-xs text-zinc-400">Доходи</div>
              <div className="text-xl font-bold text-emerald-400 mt-1">
                +{totals.income.toLocaleString('uk-UA')} {currency}
              </div>
            </div>
          )}
          {totals.expense > 0 && (
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/10">
              <div className="text-xs text-zinc-400">Витрати</div>
              <div className="text-xl font-bold text-rose-400 mt-1">
                -{totals.expense.toLocaleString('uk-UA')} {currency}
              </div>
            </div>
          )}
          {(totals.income > 0 || totals.expense > 0) && (
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/10">
              <div className="text-xs text-zinc-400">Баланс</div>
              <div
                className={`text-xl font-bold mt-1 ${
                  totals.balance >= 0 ? 'text-indigo-300' : 'text-amber-400'
                }`}
              >
                {totals.balance.toLocaleString('uk-UA')} {currency}
              </div>
            </div>
          )}
          {totals.habitsTotal > 0 && (
            <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/10">
              <div className="text-xs text-zinc-400">Звички виконано</div>
              <div className="text-xl font-bold text-indigo-300 mt-1">
                {totals.habitsDone} / {totals.habitsTotal}
              </div>
            </div>
          )}
          <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/10">
            <div className="text-xs text-zinc-400">Усього записів</div>
            <div className="text-xl font-bold text-white mt-1">{records.length}</div>
          </div>
        </div>

        {/* Category Breakdown Bar Chart */}
        {totals.breakdown.length > 0 && (
          <div className="p-5 rounded-2xl bg-zinc-900/70 border border-white/10 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Розподіл витрат за категоріями
            </h2>
            <div className="space-y-2.5">
              {totals.breakdown.map((row) => {
                const pct = Math.max(4, Math.round((row.total / maxCatTotal) * 100));
                return (
                  <div key={row.category} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-200 font-medium">{row.category}</span>
                      <span className="font-mono text-zinc-300">
                        {row.total.toLocaleString('uk-UA')} {currency}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-zinc-950 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-400 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick AI Actions */}
        {data.suggestedActions && data.suggestedActions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-zinc-500 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-indigo-400" />
              Дії AI:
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

        {/* Add Record Form */}
        <form
          onSubmit={handleAdd}
          className="p-4 rounded-2xl bg-zinc-900/70 border border-white/10 flex flex-wrap gap-2.5 items-center"
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Новий запис або звичка..."
            className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
          />
          <input
            type="text"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="Категорія"
            className="w-36 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
          />
          <input
            type="number"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
            placeholder={`Сума (${currency})`}
            className="w-28 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value as typeof newType)}
            className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="expense">Витрата</option>
            <option value="income">Дохід</option>
            <option value="habit">Звичка</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Додати
          </button>
        </form>

        {/* Category Filter Tabs + Records List */}
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveCategory('ALL')}
              className={`px-3 py-1 rounded-xl text-xs font-medium border transition cursor-pointer ${
                activeCategory === 'ALL'
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Усі ({records.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1 rounded-xl text-xs font-medium border transition cursor-pointer ${
                  activeCategory === cat
                    ? 'bg-indigo-600 border-indigo-500 text-white'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="rounded-2xl bg-zinc-900/60 border border-white/10 divide-y divide-zinc-800/70 overflow-hidden">
            {filteredRecords.map((rec) => (
              <div
                key={rec.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-900/90 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleDone(rec.id)}
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition cursor-pointer ${
                      rec.done
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-zinc-700 hover:border-indigo-400'
                    }`}
                  >
                    {rec.done && <Check className="w-3.5 h-3.5" />}
                  </button>
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-medium truncate ${
                        rec.done ? 'line-through text-zinc-500' : 'text-zinc-100'
                      }`}
                    >
                      {rec.title}
                    </div>
                    <div className="text-[11px] text-zinc-500 flex items-center gap-2">
                      <span>{rec.category}</span>
                      {rec.date && <span>· {rec.date}</span>}
                      {rec.note && <span>· {rec.note}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {rec.amount > 0 && (
                    <span
                      className={`text-sm font-semibold font-mono ${
                        rec.type === 'income' ? 'text-emerald-400' : 'text-zinc-100'
                      }`}
                    >
                      {rec.type === 'income' ? '+' : '-'}
                      {rec.amount.toLocaleString('uk-UA')} {currency}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeRecord(rec.id)}
                    className="p-1.5 rounded-lg text-zinc-600 hover:text-rose-400 hover:bg-zinc-800 transition cursor-pointer"
                    title="Видалити"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
