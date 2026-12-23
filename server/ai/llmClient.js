import { getModelPolicy, getToolsContract } from './promptLoader.js';

function getConfiguredApiKey() {
  const key = (process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '').trim();
  return key.length > 0 ? key : null;
}

export function isLlmConfigured() {
  return Boolean(getConfiguredApiKey());
}

function sanitizeSchemaForGemini(schema) {
  if (!schema || typeof schema !== 'object') {
    return { type: 'OBJECT', properties: {} };
  }
  const typeMap = {
    object: 'OBJECT',
    string: 'STRING',
    integer: 'INTEGER',
    number: 'NUMBER',
    boolean: 'BOOLEAN',
    array: 'ARRAY'
  };
  const rawType = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  const out = {
    type: typeMap[String(rawType || 'object').toLowerCase()] || 'OBJECT'
  };
  if (schema.description) out.description = schema.description;
  if (Array.isArray(schema.enum)) out.enum = schema.enum;
  if (schema.properties && typeof schema.properties === 'object') {
    out.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      out.properties[k] = sanitizeSchemaForGemini(v);
    }
  }
  if (Array.isArray(schema.required) && schema.required.length > 0) {
    out.required = schema.required;
  }
  if (schema.items) {
    out.items = sanitizeSchemaForGemini(schema.items);
  }
  return out;
}

function buildGeminiFunctionDeclarations() {
  const contract = getToolsContract();
  return (contract.tools || []).map(tool => ({
    name: tool.name,
    description: tool.description,
    parameters: sanitizeSchemaForGemini(tool.input_schema)
  }));
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls Gemini REST API with pinned model, timeout, and bounded retry.
 */
export async function callGeminiGenerate({ systemPrompt, contents, useTools = true }) {
  const apiKey = getConfiguredApiKey();
  if (!apiKey) {
    throw new Error('LLM_NOT_CONFIGURED');
  }

  const policy = getModelPolicy();
  const model = policy.pinned_model;
  const timeoutMs = Number(policy.timeout_ms || 8000);
  const maxRetries = Number(policy.max_retries ?? 1);
  const backoffMs = Number(policy.backoff_ms || 500);

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents,
    generationConfig: {
      temperature: Number(policy.temperature ?? 0.2),
      maxOutputTokens: Number(policy.max_output_tokens || 600)
    }
  };

  if (useTools) {
    body.tools = [{ functionDeclarations: buildGeminiFunctionDeclarations() }];
  }

  let lastError = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify(body)
        },
        timeoutMs
      );

      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`LLM_HTTP_${response.status}`);
        if (attempt < maxRetries) {
          await new Promise(r => setTimeout(r, backoffMs * (attempt + 1)));
          continue;
        }
        throw lastError;
      }

      if (!response.ok) {
        throw new Error(`LLM_HTTP_${response.status}`);
      }

      const json = await response.json();
      const candidate = json?.candidates?.[0];
      const parts = candidate?.content?.parts || [];
      const functionCalls = parts
        .filter(p => p.functionCall)
        .map(p => ({
          name: p.functionCall.name,
          args: p.functionCall.args || {}
        }));
      const text = parts
        .filter(p => typeof p.text === 'string')
        .map(p => p.text)
        .join('')
        .trim();

      return {
        model,
        functionCalls,
        text,
        rawParts: parts
      };
    } catch (err) {
      lastError = err;
      const isAbort = err?.name === 'AbortError';
      if ((isAbort || String(err?.message || '').startsWith('LLM_HTTP_')) && attempt < maxRetries) {
        await new Promise(r => setTimeout(r, backoffMs * (attempt + 1)));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error('LLM_CALL_FAILED');
}
