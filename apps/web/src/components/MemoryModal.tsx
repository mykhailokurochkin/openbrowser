import { useEffect, useState } from 'react';
import { BookOpen, Brain, Check, X } from 'lucide-react';
import { fetchMemory, saveMemory } from '../api';
import type { Skill } from '../types';

interface MemoryModalProps {
  onClose: () => void;
}

export function MemoryModal({ onClose }: MemoryModalProps) {
  const [tab, setTab] = useState<'memory' | 'skills'>('memory');
  const [content, setContent] = useState('');
  const [skills, setSkills] = useState<Skill[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    fetchMemory()
      .then((data) => {
        setContent(data.content);
        setSkills(data.skills);
      })
      .catch(() => {});
  }, []);

  async function handleSave() {
    setSaving(true);
    await saveMemory(content);
    setSaving(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('memory')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                tab === 'memory'
                  ? 'bg-indigo-500/20 text-indigo-200'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Brain className="w-3.5 h-3.5" />
              Пам'ять (user.md)
            </button>
            <button
              onClick={() => setTab('skills')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                tab === 'skills'
                  ? 'bg-indigo-500/20 text-indigo-200'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Скіли ({skills.length})
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex-1 overflow-y-auto">
          {tab === 'memory' ? (
            <div className="space-y-2">
              <p className="text-xs text-zinc-400">
                Агент автоматично читає цей файл у кожній сесії і може сам дописувати сюди твої вподобання.
              </p>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={12}
                className="w-full p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-200 focus:outline-none focus:border-indigo-500 leading-relaxed"
              />
            </div>
          ) : (
            <div className="space-y-3">
              {skills.length === 0 ? (
                <p className="text-xs text-zinc-500">Ще немає збережених скілів.</p>
              ) : (
                skills.map((skill) => (
                  <div
                    key={skill.slug}
                    className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-medium text-zinc-100">{skill.name}</h3>
                      <span className="text-[11px] font-mono text-zinc-500">
                        data/skills/{skill.slug}.md
                      </span>
                    </div>
                    {skill.description && (
                      <p className="text-xs text-zinc-400">{skill.description}</p>
                    )}
                    <pre className="text-[11px] font-mono text-zinc-400 whitespace-pre-wrap bg-zinc-900/70 p-3 rounded-lg">
                      {skill.content}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {tab === 'memory' && (
          <div className="px-5 py-3.5 border-t border-zinc-800 flex items-center justify-between bg-zinc-950/40">
            <span className="text-xs text-emerald-400">
              {savedNotice ? 'Збережено в data/memory/user.md' : ''}
            </span>
            <button
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? 'Збереження...' : 'Зберегти памʼять'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
