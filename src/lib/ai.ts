// Server-only AI-configuratie: één plek voor OpenAI én lokale Ollama.
// Voorrang: AI_PROVIDER → OPENAI_API_KEY (legacy) → OLLAMA_HOST → uit.
// Secrets verlaten de server nooit; alleen booleans gaan naar de client.

export type AiProvider = 'openai' | 'ollama' | 'off';

export type AiConfig = {
  provider: AiProvider;
  enabled: boolean;
  /** OpenAI-compatible basis-URL, bijv. https://api.openai.com/v1 of http://ollama:11434/v1 */
  baseUrl: string;
  apiKey: string;
  model: string;
};

const OPENAI_BASE = 'https://api.openai.com/v1';
const OLLAMA_BASE = 'http://ollama:11434/v1';

function clean(value: string | undefined): string {
  return (value ?? '').trim();
}

export function aiConfig(): AiConfig {
  const explicit = clean(process.env.AI_PROVIDER).toLowerCase();
  const aiKey = clean(process.env.AI_API_KEY);
  const aiModel = clean(process.env.AI_MODEL);
  const aiBase = clean(process.env.AI_BASE_URL);
  const legacyKey = clean(process.env.OPENAI_API_KEY);
  const legacyModel = clean(process.env.OPENAI_MODEL);
  const ollamaHost = clean(process.env.OLLAMA_HOST);
  const ollamaModel = clean(process.env.OLLAMA_MODEL);

  // Expliciete keuze wint altijd.
  if (explicit === 'openai') {
    return {
      provider: 'openai',
      enabled: !!(aiKey || legacyKey),
      baseUrl: aiBase || OPENAI_BASE,
      apiKey: aiKey || legacyKey,
      model: aiModel || legacyModel || 'gpt-4o',
    };
  }
  if (explicit === 'ollama') {
    return {
      provider: 'ollama',
      enabled: true,
      baseUrl: aiBase || ollamaHost || OLLAMA_BASE,
      apiKey: aiKey || 'ollama',
      model: aiModel || ollamaModel || 'llama3.1:8b',
    };
  }
  if (explicit === 'off') {
    return { provider: 'off', enabled: false, baseUrl: '', apiKey: '', model: '' };
  }

  // Automatisch: OpenAI-sleutel → openai; Ollama-host → ollama; anders uit.
  if (legacyKey || aiKey) {
    return {
      provider: 'openai',
      enabled: true,
      baseUrl: aiBase || OPENAI_BASE,
      apiKey: aiKey || legacyKey,
      model: aiModel || legacyModel || 'gpt-4o',
    };
  }
  if (ollamaHost || aiBase) {
    return {
      provider: 'ollama',
      enabled: true,
      baseUrl: aiBase || ollamaHost || OLLAMA_BASE,
      apiKey: aiKey || 'ollama',
      model: aiModel || ollamaModel || 'llama3.1:8b',
    };
  }
  return { provider: 'off', enabled: false, baseUrl: '', apiKey: '', model: '' };
}

export function aiEnabled(): boolean {
  return aiConfig().enabled;
}

/** Gedeelde Dokploy-projectdiensten (alleen aanwezigheid, nooit secrets). */
export function sharedServices() {
  const has = (key: string) => !!clean(process.env[key]);
  return {
    authelia: has('AUTHELIA_URL'),
    stalwart: has('STALWART_URL'),
    netbird: has('NETBIRD_API_URL') || has('NETBIRD_API_TOKEN'),
    paperless: has('PAPERLESS_URL') && has('PAPERLESS_TOKEN'),
    smtp: has('SMTP_HOST') && has('MAIL_FROM'),
  } as const;
}
