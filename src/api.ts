import { describeError } from './format';

export const DEFAULT_BASE_URL = 'https://m-i-n-d.ai';

export interface HttpRequest {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
}

export interface HttpResult {
  status: number;
  body: string;
}

/** Sends one HTTP request. Logseq desktop uses its host-side request API; tests use fetch. */
export type Transport = (req: HttpRequest) => Promise<HttpResult>;

export interface QueryResponse {
  response?: string | null;
  sources?: string[] | null;
}

export interface EntryResponse {
  entry_id?: string;
  id?: string;
  title?: string;
}

export interface Todo {
  todo_id: string;
  title: string;
  status: string;
  due_date?: string | null;
  priority?: string | null;
  project_title?: string | null;
}

interface TodoListResponse {
  todos?: Todo[];
  total?: number;
}

export class MindApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'MindApiError';
  }
}

export const fetchTransport: Transport = async ({ url, method, headers, body }) => {
  const res = await fetch(url, { method, headers, body });
  return { status: res.status, body: await res.text() };
};

export interface MindConfig {
  apiKey: string;
  baseUrl: string;
}

export class MindClient {
  constructor(
    private getConfig: () => MindConfig,
    private transport: Transport,
  ) {}

  get hasKey(): boolean {
    return (this.getConfig().apiKey ?? '').trim().length > 0;
  }

  private baseUrl(): string {
    return (this.getConfig().baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  }

  async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    if (!this.hasKey) {
      throw new MindApiError(401, 'Add your MIND API key in Settings → Plugins → MIND first.');
    }
    const res = await this.transport({
      url: `${this.baseUrl()}/developer/v1${path}`,
      method,
      headers: {
        'X-API-Key': this.getConfig().apiKey.trim(),
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status < 200 || res.status >= 300) {
      throw new MindApiError(res.status, describeError(res.status, res.body));
    }
    return (res.body ? JSON.parse(res.body) : {}) as T;
  }

  /** Ask MIND a question; MIND writes the answer from the user's knowledge graph. */
  query(question: string): Promise<QueryResponse> {
    return this.request<QueryResponse>('POST', '/query', { query: question, retrieve_only: false });
  }

  /**
   * Store a PRIVATE entry. `supersedes` names the earlier entry this one replaces,
   * so MIND keeps one current copy of a re-sent block or page. Never writes public posts.
   */
  remember(title: string, content: string, tags: string[], supersedes?: string): Promise<EntryResponse> {
    return this.request<EntryResponse>('POST', '/entries', {
      title,
      content,
      tags: tags.length ? tags : undefined,
      supersedes: supersedes ? [supersedes] : undefined,
    });
  }

  /** Every to-do due before `dueBefore` (YYYY-MM-DD, exclusive), across pages. */
  async todosDueBefore(dueBefore: string): Promise<Todo[]> {
    const pageSize = 100;
    const all: Todo[] = [];
    for (let offset = 0; offset < 2000; offset += pageSize) {
      const page = await this.request<TodoListResponse>(
        'GET',
        `/todos?due_before=${encodeURIComponent(dueBefore)}&limit=${pageSize}&offset=${offset}`,
      );
      const todos = page.todos ?? [];
      all.push(...todos);
      if (todos.length < pageSize || all.length >= (page.total ?? 0)) break;
    }
    return all;
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}
