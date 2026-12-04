// Pure helpers with no Logseq imports, so they can be tested in plain Node.

export interface TodoLike {
  title: string;
  status: string;
  due_date?: string | null;
  priority?: string | null;
  project_title?: string | null;
}

/** A block to insert: content plus optional children (same shape as Logseq's IBatchBlock). */
export interface BlockSpec {
  content: string;
  children?: BlockSpec[];
}

/** Minimal shape of a Logseq block tree node. */
export interface TreeBlock {
  content?: string;
  title?: string;
  children?: unknown[];
}

/**
 * Escape "#word" in text that comes from MIND so Logseq does not turn it into a tag.
 * In DB graphs a tag like "#7009529432-1" makes the whole block write fail. Markdown
 * headings ("## Title") and code spans are left alone. "\\#" renders as "#".
 */
export function escapeTags(text: string): string {
  return text
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 === 1 ? part : part.replace(/(^|[^\\\w&])#(?=[^\s#])/gm, '$1\\#')))
    .join('');
}

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(d: Date, days: number): Date {
  const copy = new Date(d.getTime());
  copy.setDate(copy.getDate() + days);
  return copy;
}

/** Comma-separated tag setting to a clean, de-duplicated list. */
export function parseTags(setting: string | undefined): string[] {
  const seen = new Set<string>();
  for (const t of (setting ?? '').split(',')) {
    const clean = t.trim().replace(/^#/, '');
    if (clean) seen.add(clean);
  }
  return [...seen];
}

/** Drop Logseq block property lines (id:: ..., collapsed:: true) that mean nothing outside Logseq. */
export function stripProperties(content: string): string {
  return content
    .split('\n')
    .filter((line) => !/^\s*(id|collapsed|heading)::\s/.test(line))
    .join('\n')
    .trim();
}

/** The block's own text, used as the question for "MIND ask". */
export function blockText(content: string): string {
  return stripProperties(content).replace(/\s+/g, ' ').trim();
}

/** Short title for an entry made from a block: its first line, capped. */
export function titleFromBlock(content: string, max = 80): string {
  const first = stripProperties(content).split('\n').find((l) => l.trim()) ?? '';
  const clean = first
    .replace(/^(TODO|DOING|DONE|LATER|NOW|WAITING|CANCELED)\s+/, '')
    .replace(/^#+\s+/, '')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .trim();
  if (!clean) return 'Logseq block';
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function nodeText(node: TreeBlock): string {
  return stripProperties(node.content ?? node.title ?? '');
}

/** Render a Logseq block tree as an indented markdown outline. */
export function treeToMarkdown(nodes: TreeBlock[], depth = 0): string {
  const lines: string[] = [];
  const indent = '  '.repeat(depth);
  for (const node of nodes) {
    const text = nodeText(node);
    if (text) {
      const [first, ...rest] = text.split('\n');
      lines.push(`${indent}- ${first}`);
      for (const r of rest) lines.push(`${indent}  ${r}`);
    }
    const kids = (node.children ?? []).filter((c): c is TreeBlock => typeof c === 'object' && c !== null && !Array.isArray(c));
    if (kids.length) {
      const sub = treeToMarkdown(kids, text ? depth + 1 : depth);
      if (sub) lines.push(sub);
    }
  }
  return lines.join('\n');
}

/**
 * Turn MIND's markdown answer into Logseq blocks: one block per paragraph.
 * A leading "- " or "* " inside a block would be re-read as a new block when a
 * file graph is saved and reloaded, so list bullets become "• ".
 */
export function answerBlocks(question: string, answer: string, sources: string[]): BlockSpec {
  const paragraphs = (answer.trim() || 'MIND returned an empty answer.')
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .split('\n')
        .map((line) => line.replace(/^(\s*)[-*+]\s+/, (_m, ws: string) => `${ws}• `))
        .join('\n')
        .trim(),
    )
    .filter(Boolean);
  const children: BlockSpec[] = paragraphs.map((content) => ({ content: escapeTags(content) }));
  const clean = sources.map((s) => s.trim()).filter(Boolean);
  if (clean.length) {
    children.push({ content: '**Sources**', children: clean.map((s) => ({ content: escapeTags(s.replace(/^[-*+]\s+/, '')) })) });
  }
  const q = question.length > 120 ? `${question.slice(0, 119)}…` : question;
  return { content: `**MIND** answered: ${escapeTags(q)}`, children };
}

/** Split to-dos into due-today and overdue, skipping finished ones. */
export function splitToday<T extends TodoLike>(todos: T[], today: string): { today: T[]; overdue: T[] } {
  const live = todos.filter((t) => t.status !== 'done' && t.due_date);
  return {
    today: live.filter((t) => (t.due_date ?? '').slice(0, 10) === today),
    overdue: live.filter((t) => (t.due_date ?? '').slice(0, 10) < today),
  };
}

function todoLine(t: TodoLike): string {
  const bits: string[] = [];
  if (t.status === 'blocked') bits.push('blocked');
  if (t.priority && t.priority !== 'none') bits.push(`${t.priority} priority`);
  if (t.project_title) bits.push(escapeTags(t.project_title));
  const title = escapeTags(t.title.replace(/\s+/g, ' ').trim());
  const marker = t.status === 'in_progress' ? 'DOING' : 'TODO';
  return `${marker} ${title}${bits.length ? ` (${bits.join(', ')})` : ''}`;
}

/** Logseq blocks for today's MIND to-dos, with an overdue section when there is one. */
export function todoBlocks(split: { today: TodoLike[]; overdue: TodoLike[] }, today: string, maxOverdue = 25): BlockSpec {
  const children: BlockSpec[] = split.today.length
    ? split.today.map((t) => ({ content: todoLine(t) }))
    : [{ content: 'Nothing due today.' }];
  if (split.overdue.length) {
    const sorted = [...split.overdue].sort((a, b) => (b.due_date ?? '').localeCompare(a.due_date ?? ''));
    const items: BlockSpec[] = sorted
      .slice(0, maxOverdue)
      .map((t) => ({ content: `${todoLine(t)} (due ${(t.due_date ?? '').slice(0, 10)})` }));
    if (sorted.length > maxOverdue) items.push({ content: `…and ${sorted.length - maxOverdue} more in MIND` });
    children.push({ content: `**Overdue** (${split.overdue.length})`, children: items });
  }
  return { content: `**MIND to-dos for ${today}**`, children };
}

/** Human message for a failed MIND call. */
export function describeError(status: number, body: string): string {
  if (status === 401 || status === 403) return 'MIND rejected the API key. Check it in Settings → Plugins → MIND.';
  if (status === 402) return 'Your MIND account is out of credits.';
  if (status === 429) return 'MIND is rate limiting requests. Try again in a moment.';
  try {
    const parsed = JSON.parse(body) as { detail?: unknown; message?: unknown; error?: unknown };
    const detail = parsed.detail ?? parsed.message ?? parsed.error;
    if (typeof detail === 'string') return detail;
  } catch {
    // Body was not JSON.
  }
  return `MIND returned HTTP ${status}`;
}
