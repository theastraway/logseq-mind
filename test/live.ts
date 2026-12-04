// Live smoke test against the MIND API with the plugin's real client and formatters.
// Usage: MIND_API_KEY=... npm run test:live
// Saves one test entry, re-saves it (superseding the first), asks a question,
// lists today's to-dos, checks a bad key is rejected, and prints the entry ids to clean up.
import { MindClient, MindApiError, fetchTransport } from '../src/api';
import { addDays, answerBlocks, localDate, splitToday, todoBlocks, treeToMarkdown } from '../src/format';

async function main(): Promise<void> {
  const apiKey = process.env.MIND_API_KEY ?? '';
  if (!apiKey) throw new Error('MIND_API_KEY is not set');
  const baseUrl = process.env.MIND_BASE_URL ?? 'https://m-i-n-d.ai';
  const client = new MindClient(() => ({ apiKey, baseUrl }), fetchTransport);

  const title = 'Logseq plugin live test block';
  const body = treeToMarkdown([{ content: 'Logseq plugin live test, first version. Safe to delete.', children: [{ content: 'child line' }] }]);
  const first = await client.remember(title, body, ['logseq', 'test']);
  const firstId = first.entry_id ?? first.id;
  console.log('remember ok', firstId);

  const second = await client.remember(title, body.replace('first', 'second'), ['logseq', 'test'], firstId);
  const secondId = second.entry_id ?? second.id;
  console.log('re-remember ok', secondId, 'supersedes', firstId);

  const question = 'What is the MIND Obsidian plugin and which commands does it have?';
  const answer = await client.query(question);
  const spec = answerBlocks(question, answer.response ?? '', answer.sources ?? []);
  console.log('ask ok', (answer.response ?? '').slice(0, 140).replace(/\n/g, ' '), '| blocks', spec.children?.length, '| sources', (answer.sources ?? []).length);

  const now = new Date();
  const todos = await client.todosDueBefore(localDate(addDays(now, 1)));
  const split = splitToday(todos, localDate(now));
  const tspec = todoBlocks(split, localDate(now));
  console.log('todos ok fetched', todos.length, 'today', split.today.length, 'overdue', split.overdue.length, '| root', tspec.content);

  const bad = new MindClient(() => ({ apiKey: 'mind_invalid_key_for_test', baseUrl }), fetchTransport);
  try {
    await bad.todosDueBefore(localDate(now));
    console.log('bad key NOT rejected');
    process.exitCode = 1;
  } catch (err) {
    console.log('bad key rejected', err instanceof MindApiError ? err.status : '?', (err as Error).message);
  }

  console.log(`CLEANUP ${firstId} ${secondId}`);
}

main().catch((err: unknown) => {
  console.error('LIVE TEST FAILED', err);
  process.exit(1);
});
