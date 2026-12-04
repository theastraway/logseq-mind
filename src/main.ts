import '@logseq/libs';
import type { BlockEntity, IBatchBlock, PageEntity, SettingSchemaDesc } from '@logseq/libs/dist/LSPlugin';
import { DEFAULT_BASE_URL, fetchTransport, MindClient, Transport, errorMessage } from './api';
import {
  BlockSpec,
  addDays,
  answerBlocks,
  blockText,
  localDate,
  parseTags,
  splitToday,
  titleFromBlock,
  todoBlocks,
  treeToMarkdown,
} from './format';

const settingsSchema: SettingSchemaDesc[] = [
  {
    key: 'apiKey',
    type: 'string',
    title: 'MIND API key',
    description: 'Create one at m-i-n-d.ai → Settings → Developer → API keys. Starts with mind_. Stored only in this Logseq install.',
    default: '',
  },
  {
    key: 'baseUrl',
    type: 'string',
    title: 'Server URL',
    description: 'Leave as https://m-i-n-d.ai unless you self-host MIND.',
    default: DEFAULT_BASE_URL,
  },
  {
    key: 'tags',
    type: 'string',
    title: 'Tags for saved blocks and pages',
    description: 'Comma-separated tags added to everything you save to MIND.',
    default: 'logseq',
  },
];

interface Settings {
  apiKey?: string;
  baseUrl?: string;
  tags?: string;
  entryLinks?: Record<string, string>;
}

function settings(): Settings {
  return (logseq.settings ?? {}) as Settings;
}

/**
 * Logseq desktop sends the request from its own process (logseq.Request), so the
 * plugin's sandboxed iframe origin never hits CORS. Falls back to fetch elsewhere.
 */
const logseqTransport: Transport = async (req) => {
  const request = (logseq as unknown as { Request?: { _request?: (o: unknown) => Promise<unknown> } }).Request;
  if (!request?._request) return fetchTransport(req);
  const result = await request._request({
    url: req.url,
    method: req.method,
    headers: req.headers,
    data: req.body,
    returnType: 'text',
    includeResponse: true,
  });
  if (result && typeof result === 'object' && 'status' in result) {
    const r = result as { status: number; body?: unknown };
    return { status: r.status, body: typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? '') };
  }
  // Older Logseq builds return only the body.
  return { status: 200, body: typeof result === 'string' ? result : JSON.stringify(result ?? '') };
};

const client = new MindClient(
  () => ({ apiKey: settings().apiKey ?? '', baseUrl: settings().baseUrl ?? DEFAULT_BASE_URL }),
  logseqTransport,
);

function toBatch(spec: BlockSpec): IBatchBlock {
  return { content: spec.content, children: spec.children?.map(toBatch) };
}

async function insertUnder(uuid: string, spec: BlockSpec): Promise<void> {
  await logseq.Editor.insertBatchBlock(uuid, [toBatch(spec)], { sibling: false });
}

async function currentBlockContent(uuid: string): Promise<string> {
  const editing = await logseq.Editor.checkEditing();
  if (editing === uuid) return logseq.Editor.getEditingBlockContent();
  const block = await logseq.Editor.getBlock(uuid);
  return String(block?.content ?? block?.title ?? '');
}

function requireKey(): boolean {
  if (client.hasKey) return true;
  void logseq.UI.showMsg('Add your MIND API key first: Settings → Plugins → MIND.', 'warning');
  logseq.showSettingsUI();
  return false;
}

/** A long-lived "working…" toast. Close it before showing the outcome. */
async function showProgress(text: string): Promise<string | undefined> {
  const key = await logseq.UI.showMsg(text, 'success', { timeout: 90000 });
  return typeof key === 'string' ? key : undefined;
}

function closeProgress(key: string | undefined): void {
  // Only close our own toast: closeMsg without a key would close every toast.
  if (key) logseq.UI.closeMsg(key);
}

async function ask(uuid: string): Promise<void> {
  if (!requireKey()) return;
  const question = blockText(await currentBlockContent(uuid));
  if (!question) {
    await logseq.UI.showMsg('Type your question in the block, then run /MIND ask.', 'warning');
    return;
  }
  const progress = await showProgress('Asking MIND…');
  try {
    const result = await client.query(question);
    closeProgress(progress);
    await insertUnder(uuid, answerBlocks(question, result.response ?? '', result.sources ?? []));
  } catch (err) {
    closeProgress(progress);
    await logseq.UI.showMsg(`MIND: ${errorMessage(err)}`, 'error');
  }
}

async function save(linkKey: string, title: string, content: string, what: string): Promise<void> {
  if (!content.trim()) {
    await logseq.UI.showMsg(`Nothing to save: the ${what} is empty.`, 'warning');
    return;
  }
  const links = { ...(settings().entryLinks ?? {}) };
  // Re-saving (supersedes) can take ~30s on MIND's side, so show progress.
  const progress = await showProgress(`Saving ${what} to MIND…`);
  try {
    const res = await client.remember(title, content, parseTags(settings().tags), links[linkKey]);
    const id = res.entry_id ?? res.id;
    if (id) {
      links[linkKey] = id;
      logseq.updateSettings({ entryLinks: links });
    }
    closeProgress(progress);
    await logseq.UI.showMsg(`Saved ${what} to MIND as a private entry: ${title}`, 'success');
  } catch (err) {
    closeProgress(progress);
    await logseq.UI.showMsg(`MIND: ${errorMessage(err)}`, 'error');
  }
}

async function rememberBlock(uuid: string): Promise<void> {
  if (!requireKey()) return;
  const editing = await logseq.Editor.checkEditing();
  if (editing === uuid) await logseq.Editor.exitEditingMode(true);
  const block = await logseq.Editor.getBlock(uuid, { includeChildren: true });
  if (!block) return;
  const content = treeToMarkdown([block as unknown as { content?: string; children?: unknown[] }]);
  await save(`block:${uuid}`, titleFromBlock(String(block.content ?? block.title ?? '')), content, 'block');
}

async function rememberPage(): Promise<void> {
  if (!requireKey()) return;
  const editing = await logseq.Editor.checkEditing();
  if (editing) await logseq.Editor.exitEditingMode(true);
  const page = (await logseq.Editor.getCurrentPage()) as PageEntity | BlockEntity | null;
  // Zoomed into a block, getCurrentPage returns that block; walk up to its page.
  const parentPage = page && 'page' in page ? (page.page as { id?: number } | undefined) : undefined;
  const pageEntity = parentPage?.id ? await logseq.Editor.getPage(parentPage.id) : (page as PageEntity | null);
  if (!pageEntity) {
    await logseq.UI.showMsg('Open a page first, then run MIND remember page.', 'warning');
    return;
  }
  const name = (pageEntity.originalName as string | undefined) ?? (pageEntity.title as string | undefined) ?? pageEntity.name;
  const tree = await logseq.Editor.getPageBlocksTree(pageEntity.uuid);
  const content = treeToMarkdown((tree ?? []) as unknown as { content?: string; children?: unknown[] }[]);
  await save(`page:${pageEntity.uuid}`, name, content, 'page');
}

async function fetchTodoSpec(): Promise<BlockSpec> {
  const now = new Date();
  const todos = await client.todosDueBefore(localDate(addDays(now, 1)));
  return todoBlocks(splitToday(todos, localDate(now)), localDate(now));
}

async function todosUnder(uuid: string): Promise<void> {
  if (!requireKey()) return;
  try {
    await insertUnder(uuid, await fetchTodoSpec());
  } catch (err) {
    await logseq.UI.showMsg(`MIND: ${errorMessage(err)}`, 'error');
  }
}

async function todosOnPage(): Promise<void> {
  if (!requireKey()) return;
  const page = await logseq.Editor.getCurrentPage();
  if (!page) {
    await logseq.UI.showMsg('Open a page or journal first, then run MIND: insert today\'s to-dos.', 'warning');
    return;
  }
  try {
    const spec = await fetchTodoSpec();
    const root = await logseq.Editor.appendBlockInPage(page.uuid, spec.content);
    if (root && spec.children?.length) {
      await logseq.Editor.insertBatchBlock(root.uuid, spec.children.map(toBatch), { sibling: false });
    }
  } catch (err) {
    await logseq.UI.showMsg(`MIND: ${errorMessage(err)}`, 'error');
  }
}

function main(): void {
  logseq.useSettingsSchema(settingsSchema);

  logseq.Editor.registerSlashCommand('MIND ask', async ({ uuid }) => ask(uuid));
  logseq.Editor.registerSlashCommand('MIND remember', async ({ uuid }) => rememberBlock(uuid));
  logseq.Editor.registerSlashCommand('MIND remember page', async () => rememberPage());
  logseq.Editor.registerSlashCommand("MIND today's to-dos", async ({ uuid }) => todosUnder(uuid));

  logseq.Editor.registerBlockContextMenuItem('MIND: ask', async ({ uuid }) => ask(uuid));
  logseq.Editor.registerBlockContextMenuItem('MIND: remember block', async ({ uuid }) => rememberBlock(uuid));

  logseq.App.registerCommandPalette({ key: 'mind-remember-page', label: 'MIND: remember current page' }, async () => rememberPage());
  logseq.App.registerCommandPalette({ key: 'mind-todos', label: "MIND: insert today's to-dos" }, async () => todosOnPage());
  logseq.App.registerCommandPalette({ key: 'mind-settings', label: 'MIND: open settings' }, () => logseq.showSettingsUI());
}

logseq.ready(main).catch(console.error);
