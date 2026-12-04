import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  answerBlocks,
  blockText,
  describeError,
  escapeTags,
  parseTags,
  splitToday,
  stripProperties,
  titleFromBlock,
  todoBlocks,
  treeToMarkdown,
} from '../src/format';

test('stripProperties drops Logseq-only property lines', () => {
  assert.equal(stripProperties('Hello\nid:: 6571a\ncollapsed:: true'), 'Hello');
  assert.equal(stripProperties('owner:: Anna\nkeep'), 'owner:: Anna\nkeep');
});

test('blockText flattens whitespace', () => {
  assert.equal(blockText('What  did we\ndecide?\nid:: x'), 'What did we decide?');
});

test('titleFromBlock strips markers, links and caps length', () => {
  assert.equal(titleFromBlock('TODO Call [[Anna]] about pricing'), 'Call Anna about pricing');
  assert.equal(titleFromBlock('## Heading'), 'Heading');
  assert.equal(titleFromBlock(''), 'Logseq block');
  const long = titleFromBlock('x'.repeat(200), 20);
  assert.equal(long.length, 20);
  assert.ok(long.endsWith('…'));
});

test('parseTags de-duplicates and strips #', () => {
  assert.deepEqual(parseTags(' logseq, #work,logseq,, '), ['logseq', 'work']);
  assert.deepEqual(parseTags(undefined), []);
});

test('treeToMarkdown renders nested outline and skips empty parents', () => {
  const md = treeToMarkdown([
    { content: 'Root\nid:: 1', children: [{ content: 'Child', children: [{ content: 'Grandchild' }] }] },
    { content: '', children: [{ content: 'Orphan' }] },
    { content: 'Two\nlines' },
  ]);
  assert.equal(md, '- Root\n  - Child\n    - Grandchild\n- Orphan\n- Two\n  lines');
});

test('answerBlocks splits paragraphs, rewrites bullets and adds sources', () => {
  const spec = answerBlocks('Who is Anna?', 'Anna leads sales.\n\n- one\n- two', ['[1] CRM: Anna', '']);
  assert.equal(spec.content, '**MIND** answered: Who is Anna?');
  assert.deepEqual(spec.children, [
    { content: 'Anna leads sales.' },
    { content: '• one\n• two' },
    { content: '**Sources**', children: [{ content: '[1] CRM: Anna' }] },
  ]);
  assert.deepEqual(answerBlocks('q', '', []).children, [{ content: 'MIND returned an empty answer.' }]);
});

test('splitToday and todoBlocks', () => {
  const todos = [
    { title: 'Due today', status: 'open', due_date: '2026-12-04' },
    { title: 'Doing it', status: 'in_progress', due_date: '2026-12-04T10:00:00Z', priority: 'high', project_title: 'MIND' },
    { title: 'Old', status: 'blocked', due_date: '2026-12-01' },
    { title: 'Finished', status: 'done', due_date: '2026-12-04' },
    { title: 'No date', status: 'open' },
  ];
  const split = splitToday(todos, '2026-12-04');
  assert.equal(split.today.length, 2);
  assert.equal(split.overdue.length, 1);
  const spec = todoBlocks(split, '2026-12-04');
  assert.equal(spec.content, '**MIND to-dos for 2026-12-04**');
  assert.deepEqual(spec.children?.map((c) => c.content), [
    'TODO Due today',
    'DOING Doing it (high priority, MIND)',
    '**Overdue** (1)',
  ]);
  assert.equal(spec.children?.[2].children?.[0].content, 'TODO Old (blocked) (due 2026-12-01)');
  assert.deepEqual(todoBlocks({ today: [], overdue: [] }, '2026-12-04').children, [{ content: 'Nothing due today.' }]);
});

test('describeError', () => {
  assert.match(describeError(401, ''), /API key/);
  assert.equal(describeError(400, '{"detail":"bad query"}'), 'bad query');
  assert.equal(describeError(500, 'oops'), 'MIND returned HTTP 500');
});

test('escapeTags stops MIND text from becoming Logseq tags', () => {
  assert.equal(escapeTags('claim #CHI25107630 and #7009529432-1'), 'claim \\#CHI25107630 and \\#7009529432-1');
  assert.equal(escapeTags('#start of line'), '\\#start of line');
  assert.equal(escapeTags('## Heading'), '## Heading');
  assert.equal(escapeTags('see https://x.io/a#frag and &#39;'), 'see https://x.io/a#frag and &#39;');
  assert.equal(escapeTags('code `#keep` here'), 'code `#keep` here');
  assert.equal(escapeTags('already \\#done'), 'already \\#done');
});
