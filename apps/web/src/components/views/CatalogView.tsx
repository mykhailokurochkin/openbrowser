import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ExternalLink,
  LayoutGrid,
  List,
  RotateCcw,
  Scale,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type { CatalogData, CatalogItem } from '../../types';

interface CatalogViewProps {
  data: CatalogData;
  onSendAction: (action: string, payload?: unknown) => void;
  onPrompt: (prompt: string) => void;
}

function ProductImage({ src, alt, className }: { src?: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-indigo-950/80 via-zinc-900 to-zinc-950 text-zinc-400 p-4 text-center ${className || ''}`}
      >
        <Sparkles className="w-6 h-6 text-indigo-400/60 mb-1.5" />
        <span className="text-xs font-medium line-clamp-2 text-zinc-400">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function CatalogView({ data, onSendAction, onPrompt }: CatalogViewProps) {
  const currency = data.currency || '₴';
  const [activeSite, setActiveSite] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc' | 'rating'>('default');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [quickViewItem, setQuickViewItem] = useState<CatalogItem | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);

  const numericPrices = useMemo(
    () => data.items.map((i) => i.price).filter((p): p is number => typeof p === 'number' && p > 0),
    [data.items]
  );
  const minItemPrice = numericPrices.length ? Math.min(...numericPrices) : 0;
  const maxItemPrice = numericPrices.length ? Math.max(...numericPrices) : 0;
  const [maxPrice, setMaxPrice] = useState<number>(maxItemPrice || 0);

  // Keep slider aligned if new catalog data arrives
  const effectiveMaxPrice = maxPrice > 0 && maxPrice <= maxItemPrice ? maxPrice : maxItemPrice;

  const sites = useMemo(() => {
    const map = new Map<string, { site: string; domain: string; count: number }>();
    for (const item of data.items) {
      const existing = map.get(item.site);
      if (existing) {
        existing.count++;
      } else {
        map.set(item.site, { site: item.site, domain: item.domain, count: 1 });
      }
    }
    return Array.from(map.values());
  }, [data.items]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of data.items) {
      for (const tag of item.tags || []) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([tag]) => tag);
  }, [data.items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data.items.filter((item) => {
      if (activeSite !== 'ALL' && item.site !== activeSite) return false;
      if (maxItemPrice > 0 && typeof item.price === 'number' && item.price > effectiveMaxPrice) {
        return false;
      }
      if (selectedTags.length > 0) {
        const itemTags = new Set((item.tags || []).map((t) => t.toLowerCase()));
        if (!selectedTags.every((t) => itemTags.has(t.toLowerCase()))) return false;
      }
      if (q) {
        const haystack = [
          item.title,
          item.site,
          item.description || '',
          ...(item.tags || []),
          ...Object.values(item.specs || {}),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
    }
    if (sortBy === 'rating') {
      return [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    }
    return list;
  }, [data.items, activeSite, search, selectedTags, sortBy, effectiveMaxPrice, maxItemPrice]);

  const avgPrice = useMemo(() => {
    const prices = filteredItems
      .map((i) => i.price)
      .filter((p): p is number => typeof p === 'number' && p > 0);
    if (!prices.length) return null;
    return Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
  }, [filteredItems]);

  const selectedItems = useMemo(
    () => data.items.filter((i) => selectedIds.includes(i.id)),
    [data.items, selectedIds]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const resetFilters = () => {
    setActiveSite('ALL');
    setSearch('');
    setSelectedTags([]);
    setSortBy('default');
    setMaxPrice(maxItemPrice);
  };

  const hasActiveFilters =
    activeSite !== 'ALL' ||
    search.trim() !== '' ||
    selectedTags.length > 0 ||
    (maxItemPrice > 0 && effectiveMaxPrice < maxItemPrice);

  const formatPrice = (item: CatalogItem) => {
    if (item.priceLabel) return item.priceLabel;
    if (typeof item.price === 'number' && item.price > 0) {
      return `${item.price.toLocaleString('uk-UA')} ${currency}`;
    }
    return 'Уточнити ціну';
  };

  const compareSpecKeys = useMemo(() => {
    const set = new Set<string>();
    for (const item of selectedItems) {
      for (const k of Object.keys(item.specs || {})) set.add(k);
    }
    return Array.from(set);
  }, [selectedItems]);

  return (
    <div className="h-full overflow-y-auto bg-[#09090b] text-zinc-100 pb-28">
      <div className="max-w-6xl mx-auto px-5 py-6 space-y-5">
        {/* Hero Header + KPI Strip */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-white">{data.title}</h1>
            {data.subtitle && <p className="text-sm text-zinc-400">{data.subtitle}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="px-3.5 py-2 rounded-xl bg-zinc-900/90 border border-white/10">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">Знайдено</div>
              <div className="text-sm font-semibold text-zinc-100">
                {filteredItems.length} / {data.items.length}
              </div>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-zinc-900/90 border border-white/10">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500">Сайтів</div>
              <div className="text-sm font-semibold text-indigo-300">{sites.length}</div>
            </div>
            {minItemPrice > 0 && (
              <div className="px-3.5 py-2 rounded-xl bg-zinc-900/90 border border-white/10">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">Від</div>
                <div className="text-sm font-semibold text-emerald-400">
                  {minItemPrice.toLocaleString('uk-UA')} {currency}
                </div>
              </div>
            )}
            {avgPrice && (
              <div className="px-3.5 py-2 rounded-xl bg-zinc-900/90 border border-white/10">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">Середня</div>
                <div className="text-sm font-semibold text-zinc-200">
                  {avgPrice.toLocaleString('uk-UA')} {currency}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Multi-Site Switcher Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveSite('ALL')}
            className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border transition cursor-pointer ${
              activeSite === 'ALL'
                ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm'
                : 'bg-zinc-900/80 border-white/10 text-zinc-300 hover:border-white/20'
            }`}
          >
            <span>Всі сайти</span>
            <span className="px-1.5 py-0.5 rounded-md bg-black/25 text-[10px] font-mono">
              {data.items.length}
            </span>
          </button>

          {sites.map((s) => (
            <button
              key={s.site}
              type="button"
              onClick={() => setActiveSite(s.site)}
              className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border transition cursor-pointer ${
                activeSite === s.site
                  ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm'
                  : 'bg-zinc-900/80 border-white/10 text-zinc-300 hover:border-white/20'
              }`}
            >
              <img
                src={`https://www.google.com/s2/favicons?domain=${s.domain}&sz=64`}
                alt=""
                className="w-4 h-4 rounded-sm"
              />
              <span>{s.site}</span>
              <span className="px-1.5 py-0.5 rounded-md bg-black/25 text-[10px] font-mono">
                {s.count}
              </span>
            </button>
          ))}
        </div>

        {/* Controls Bar: Search, Price Slider, Sort, View Toggle */}
        <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-white/10 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Пошук за назвою, характеристиками, сайтом..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {maxItemPrice > minItemPrice && (
              <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 min-w-[220px]">
                <span className="text-[11px] text-zinc-400 shrink-0">До:</span>
                <input
                  type="range"
                  min={minItemPrice}
                  max={maxItemPrice}
                  step={Math.max(1, Math.round((maxItemPrice - minItemPrice) / 40))}
                  value={effectiveMaxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="flex-1 accent-indigo-500 cursor-pointer"
                />
                <span className="text-xs font-mono text-indigo-300 shrink-0">
                  {effectiveMaxPrice.toLocaleString('uk-UA')} {currency}
                </span>
              </div>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="default">Рекомендовані</option>
              <option value="price_asc">Спочатку дешевші</option>
              <option value="price_desc">Спочатку дорожчі</option>
              <option value="rating">За рейтингом</option>
            </select>

            <div className="flex items-center p-0.5 rounded-xl bg-zinc-950 border border-zinc-800">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === 'grid' ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-300'
                }`}
                title="Сітка"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === 'list' ? 'bg-zinc-800 text-white' : 'text-zinc-500 hover:text-zinc-300'
                }`}
                title="Список"
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Tag Filter Chips */}
          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {allTags.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                      active
                        ? 'bg-indigo-500/20 border-indigo-400/60 text-indigo-200'
                        : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] text-amber-300 hover:bg-amber-500/10 transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Скинути
                </button>
              )}
            </div>
          )}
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

        {/* Product Cards Grid / List */}
        {filteredItems.length === 0 ? (
          <div className="py-16 text-center rounded-2xl bg-zinc-900/40 border border-zinc-800/80 space-y-3">
            <p className="text-sm text-zinc-400">За обраними фільтрами нічого не знайдено.</p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition cursor-pointer"
            >
              Показати всі варіанти
            </button>
          </div>
        ) : (
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
                : 'space-y-3'
            }
          >
            {filteredItems.map((item) => {
              const isSelected = selectedIds.includes(item.id);
              const specEntries = Object.entries(item.specs || {}).slice(0, 3);
              return (
                <div
                  key={item.id}
                  className={`group rounded-2xl bg-zinc-900/75 border transition-all duration-200 overflow-hidden flex ${
                    viewMode === 'grid' ? 'flex-col' : 'flex-col sm:flex-row'
                  } ${
                    isSelected
                      ? 'border-indigo-500 ring-1 ring-indigo-500/40'
                      : 'border-white/10 hover:border-indigo-500/40 hover:-translate-y-0.5'
                  }`}
                >
                  {/* Image */}
                  <div
                    onClick={() => setQuickViewItem(item)}
                    className={`relative cursor-pointer overflow-hidden shrink-0 ${
                      viewMode === 'grid' ? 'aspect-[16/10] w-full' : 'sm:w-52 aspect-[16/10] sm:aspect-auto'
                    }`}
                  >
                    <ProductImage
                      src={item.image}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-zinc-950/85 backdrop-blur border border-white/10 text-[11px] font-medium text-zinc-200">
                      <img
                        src={`https://www.google.com/s2/favicons?domain=${item.domain}&sz=64`}
                        alt=""
                        className="w-3.5 h-3.5 rounded-sm"
                      />
                      <span>{item.site}</span>
                    </div>
                    {item.badge && (
                      <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-indigo-600/90 text-[10px] font-semibold text-white shadow">
                        {item.badge}
                      </div>
                    )}
                  </div>

                  {/* Body */}
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3
                          onClick={() => setQuickViewItem(item)}
                          className="text-sm font-semibold text-zinc-100 group-hover:text-indigo-300 transition cursor-pointer line-clamp-2"
                        >
                          {item.title}
                        </h3>
                        {typeof item.rating === 'number' && (
                          <span className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-amber-400">
                            <Star className="w-3.5 h-3.5 fill-amber-400" />
                            {item.rating.toFixed(1)}
                          </span>
                        )}
                      </div>

                      {item.description && (
                        <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                          {item.description}
                        </p>
                      )}

                      {specEntries.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {specEntries.map(([k, v]) => (
                            <span
                              key={k}
                              className="px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[10px] text-zinc-300"
                            >
                              <span className="text-zinc-500">{k}:</span> {v}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Price + Actions */}
                    <div className="pt-3 border-t border-white/5 flex items-center justify-between gap-2">
                      <div className="text-base font-bold text-white">{formatPrice(item)}</div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleSelect(item.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-600 border-indigo-500 text-white'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-indigo-500/50'
                          }`}
                        >
                          {isSelected ? <Check className="w-3.5 h-3.5" /> : <Scale className="w-3.5 h-3.5" />}
                          <span>{isSelected ? 'Обрано' : 'Порівняти'}</span>
                        </button>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition"
                            title="Відкрити на сайті"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Comparison Bar */}
      {selectedItems.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-indigo-500/40 shadow-[0_10px_40px_rgba(0,0,0,0.65)] max-w-[92vw]">
          <div className="text-xs text-zinc-200 font-medium">
            Обрано: <span className="text-indigo-300 font-bold">{selectedItems.length}</span>
          </div>
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-white transition cursor-pointer"
          >
            <Scale className="w-3.5 h-3.5" />
            Таблиця порівняння
          </button>
          <button
            type="button"
            onClick={() =>
              onSendAction('compare_selected', {
                items: selectedItems.map((i) => ({
                  title: i.title,
                  site: i.site,
                  price: formatPrice(i),
                  specs: i.specs,
                  url: i.url,
                })),
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Вердикт AI
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="p-1 rounded-lg text-zinc-500 hover:text-zinc-200 cursor-pointer"
            title="Очистити"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quick-View Modal */}
      {quickViewItem && (
        <div
          onClick={() => setQuickViewItem(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-zinc-900 border border-white/10 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
          >
            <div className="relative h-56 shrink-0">
              <ProductImage
                src={quickViewItem.image}
                alt={quickViewItem.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setQuickViewItem(null)}
                className="absolute top-3 right-3 p-2 rounded-xl bg-black/60 hover:bg-black/80 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs text-zinc-400 mb-1">
                    <img
                      src={`https://www.google.com/s2/favicons?domain=${quickViewItem.domain}&sz=64`}
                      alt=""
                      className="w-4 h-4 rounded-sm"
                    />
                    {quickViewItem.site}
                  </div>
                  <h2 className="text-lg font-bold text-white">{quickViewItem.title}</h2>
                </div>
                <div className="text-xl font-bold text-emerald-400 shrink-0">
                  {formatPrice(quickViewItem)}
                </div>
              </div>

              {quickViewItem.description && (
                <p className="text-sm text-zinc-300 leading-relaxed">{quickViewItem.description}</p>
              )}

              {quickViewItem.specs && Object.keys(quickViewItem.specs).length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(quickViewItem.specs).map(([k, v]) => (
                    <div
                      key={k}
                      className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs"
                    >
                      <div className="text-zinc-500 text-[11px]">{k}</div>
                      <div className="text-zinc-100 font-medium mt-0.5">{v}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 flex flex-wrap gap-2">
                {quickViewItem.url && (
                  <a
                    href={quickViewItem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Відкрити на {quickViewItem.site}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onSendAction('inspect_item', {
                      title: quickViewItem.title,
                      site: quickViewItem.site,
                      price: formatPrice(quickViewItem),
                      url: quickViewItem.url,
                    });
                    setQuickViewItem(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                  Запитати AI детальніше
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison Modal */}
      {compareOpen && (
        <div
          onClick={() => setCompareOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-2xl bg-zinc-900 border border-white/10 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Scale className="w-4 h-4 text-indigo-400" />
                Порівняння обраних варіантів ({selectedItems.length})
              </h2>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-auto p-5">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800">
                    <th className="py-2.5 pr-4 text-zinc-500 font-medium w-36">Параметр</th>
                    {selectedItems.map((item) => (
                      <th key={item.id} className="py-2.5 px-3 text-zinc-100 font-semibold min-w-[180px]">
                        {item.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  <tr>
                    <td className="py-2.5 pr-4 text-zinc-400">Сайт</td>
                    {selectedItems.map((item) => (
                      <td key={item.id} className="py-2.5 px-3 text-zinc-200">
                        {item.site}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-zinc-400">Ціна</td>
                    {selectedItems.map((item) => (
                      <td key={item.id} className="py-2.5 px-3 font-bold text-emerald-400">
                        {formatPrice(item)}
                      </td>
                    ))}
                  </tr>
                  {compareSpecKeys.map((key) => (
                    <tr key={key}>
                      <td className="py-2.5 pr-4 text-zinc-400">{key}</td>
                      {selectedItems.map((item) => (
                        <td key={item.id} className="py-2.5 px-3 text-zinc-200">
                          {item.specs?.[key] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
