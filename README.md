# MIND for Logseq

Ask your [MIND](https://m-i-n-d.ai) knowledge graph from any block, save blocks and pages to MIND, and pull today's MIND to-dos into your journal.

MIND is a persistent memory and knowledge graph for people and their AI agents. This plugin connects Logseq to it.

![Slash commands](screenshots/slash-menu.png)

## Commands

Type `/MIND` in any block:

| Slash command | What it does |
| --- | --- |
| **MIND ask** | Asks MIND the text of the current block and inserts the answer as child blocks, with its sources. |
| **MIND remember** | Saves the current block (and its children) to MIND as a **private** entry. Saving the same block again replaces the earlier copy in MIND instead of adding a duplicate. |
| **MIND remember page** | Saves the whole current page as a private entry. |
| **MIND today's to-dos** | Inserts your MIND to-dos due today under the current block, plus an overdue section. |

The same actions are in the block context menu (**MIND: ask**, **MIND: remember block**) and the command palette (**MIND: remember current page**, **MIND: insert today's to-dos**, **MIND: open settings**).

### Ask

Write a question in a block, then run `/MIND ask`:

![MIND ask](screenshots/ask.png)

### Remember

![MIND remember](screenshots/remember.png)

### Today's to-dos

To-dos come in as `TODO` / `DOING` blocks. Checking one off in Logseq does not change it in MIND. (The screenshot uses sample to-dos.)

![MIND today's to-dos](screenshots/todos.png)

## Setup

1. Install **MIND** from Logseq's plugin marketplace (**Settings → Plugins → Marketplace**, search "MIND").
2. Create an API key at [m-i-n-d.ai](https://m-i-n-d.ai) → **Settings → Developer → API keys**.
3. Open **Settings → Plugins → MIND** (or run **MIND: open settings** from the command palette) and paste the key.

### Settings

- **MIND API key**: your key (starts with `mind_`).
- **Server URL**: `https://m-i-n-d.ai` unless you self-host.
- **Tags for saved blocks and pages**: comma-separated tags added to everything you save (default `logseq`).

## Privacy and network use

- You need a MIND account and API key. MIND has free and paid plans; asking questions uses MIND credits on your account.
- The plugin only talks to the server URL in your settings (default `https://m-i-n-d.ai`), and only when you run a command. Nothing is sent in the background.
- **Remember** sends that block or page's text and title. Everything is stored as a **private** entry in your MIND account. The plugin never posts anything publicly.
- **Ask** sends the block's text. **Today's to-dos** reads your to-dos.
- Your API key is stored in Logseq's plugin settings on this computer (`~/.logseq/settings/logseq-mind.json`). Do not share or commit that file.
- No telemetry or analytics.

On Logseq desktop, requests go through Logseq's own request API (`logseq.Request`), so they are not blocked by the browser's cross-origin rules inside the plugin sandbox.

## API

The plugin uses the MIND developer API (`/developer/v1`, header `X-API-Key`):

- `POST /query` with `{query, retrieve_only: false}` to ask
- `POST /entries` with `{title, content, tags, supersedes}` to remember
- `GET /todos?due_before=YYYY-MM-DD` for to-dos

## Development

```bash
npm install
npm run build    # type-check and bundle to dist/
npm test         # unit tests
npm run package  # build and zip to logseq-mind-<version>.zip
```

To load it locally: **Settings → Advanced → Developer mode** on, then **Settings → Plugins → Load unpacked plugin** and pick this folder.

`MIND_API_KEY=mind_... npm run test:live` runs a live smoke test with the real client against your account. It saves a test entry, re-saves it, asks one question and lists today's to-dos, then prints the entry ids to delete.

Tested on Logseq desktop 2.0.3.

## Releasing

Push a tag like `v0.1.1` after bumping `version` in `package.json`. The publish workflow runs the tests, builds, and attaches `logseq-mind-<version>.zip` to a GitHub release.

## License

[MIT](LICENSE) © Anthony Conti / Astra AI
