import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Skill, Space } from './types.js';

const ROOT_DIR = path.resolve(process.cwd(), '..', '..');
const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'openbrowser-data')
  : path.join(ROOT_DIR, 'data');
const SPACES_FILE = path.join(DATA_DIR, 'spaces.json');
const MEMORY_DIR = path.join(DATA_DIR, 'memory');
const MEMORY_FILE = path.join(MEMORY_DIR, 'user.md');
const SKILLS_DIR = path.join(DATA_DIR, 'skills');

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(MEMORY_DIR, { recursive: true });
  fs.mkdirSync(SKILLS_DIR, { recursive: true });

  if (!fs.existsSync(MEMORY_FILE)) {
    fs.writeFileSync(
      MEMORY_FILE,
      `# User Memory\n\n- Language: Ukrainian (unless user writes in another language)\n- Preferences: Clean, modern dark UI with interactive filters and clear layout.\n`,
      'utf-8'
    );
  }

  const defaultSkillPath = path.join(SKILLS_DIR, 'comparison-ui.md');
  if (!fs.existsSync(defaultSkillPath)) {
    fs.writeFileSync(
      defaultSkillPath,
      `---
name: Comparison & Picker UI
description: Best practices when building interactive product/food/service pickers from web data
---

1. Search and fetch real options first using search_web / fetch_page.
2. Build a responsive card grid with live client-side search, category/tag filter chips, and price sorting.
3. Include a comparison tray or cart drawer so the user can shortlist items.
4. Wire primary action buttons (e.g. "Select", "Load more", "Refine") to window.workspace.sendAction(action, payload).
`,
      'utf-8'
    );
  }
}

function readSpacesFile(): Space[] {
  ensureDirs();
  if (!fs.existsSync(SPACES_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(SPACES_FILE, 'utf-8');
    return JSON.parse(raw) as Space[];
  } catch {
    return [];
  }
}

function writeSpacesFile(spaces: Space[]): void {
  ensureDirs();
  fs.writeFileSync(SPACES_FILE, JSON.stringify(spaces, null, 2), 'utf-8');
}

export function listSpaces(): Space[] {
  const spaces = readSpacesFile();
  return spaces.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getSpace(id: string): Space | undefined {
  return readSpacesFile().find((s) => s.id === id);
}

export function createSpace(title = 'New Space'): Space {
  const now = new Date().toISOString();
  const space: Space = {
    id: crypto.randomUUID(),
    title,
    messages: [],
    snapshots: [],
    activeSnapshotIndex: -1,
    createdAt: now,
    updatedAt: now,
  };
  const spaces = readSpacesFile();
  spaces.unshift(space);
  writeSpacesFile(spaces);
  return space;
}

export function saveSpace(updated: Space): Space {
  const spaces = readSpacesFile();
  updated.updatedAt = new Date().toISOString();
  const idx = spaces.findIndex((s) => s.id === updated.id);
  if (idx >= 0) {
    spaces[idx] = updated;
  } else {
    spaces.unshift(updated);
  }
  writeSpacesFile(spaces);
  return updated;
}

export function deleteSpace(id: string): boolean {
  const spaces = readSpacesFile();
  const filtered = spaces.filter((s) => s.id !== id);
  if (filtered.length === spaces.length) return false;
  writeSpacesFile(filtered);
  return true;
}

export function readMemory(): string {
  ensureDirs();
  return fs.readFileSync(MEMORY_FILE, 'utf-8');
}

export function writeMemory(content: string): void {
  ensureDirs();
  fs.writeFileSync(MEMORY_FILE, content, 'utf-8');
}

export function appendMemory(note: string): string {
  const current = readMemory().trimEnd();
  const next = `${current}\n- ${note.trim()}\n`;
  writeMemory(next);
  return next;
}

export function listSkills(): Skill[] {
  ensureDirs();
  const files = fs.readdirSync(SKILLS_DIR).filter((f) => f.endsWith('.md'));
  return files.map((file) => {
    const slug = file.replace(/\.md$/, '');
    const content = fs.readFileSync(path.join(SKILLS_DIR, file), 'utf-8');
    const nameMatch = content.match(/^name:\s*(.+)$/m);
    const descMatch = content.match(/^description:\s*(.+)$/m);
    return {
      slug,
      name: nameMatch ? nameMatch[1].trim() : slug,
      description: descMatch ? descMatch[1].trim() : '',
      content,
    };
  });
}

export function saveSkill(name: string, description: string, instructions: string): Skill {
  ensureDirs();
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9а-яіїєґ]+/gi, '-')
      .replace(/^-+|-+$/g, '') || `skill-${Date.now()}`;
  const content = `---\nname: ${name}\ndescription: ${description}\n---\n\n${instructions.trim()}\n`;
  fs.writeFileSync(path.join(SKILLS_DIR, `${slug}.md`), content, 'utf-8');
  return { slug, name, description, content };
}
