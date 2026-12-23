import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROMPTS_DIR = path.resolve(__dirname, '../../.agents/prompts');

function loadJsonFile(filename) {
  const fullPath = path.join(PROMPTS_DIR, filename);
  const raw = fs.readFileSync(fullPath, 'utf-8');
  return JSON.parse(raw);
}

const promptConfig = loadJsonFile('health_companion_v1.json');
const toolsContract = loadJsonFile('tools_contract_v1.json');

function resolvePinnedModel() {
  const defaultPinned = promptConfig?.model_policy?.pinned_model || 'gemini-2.5-flash';
  const allowFloating = Boolean(promptConfig?.model_policy?.allow_floating_latest);
  const envOverride = (process.env.AI_MODEL_PINNED || '').trim();

  if (!envOverride) {
    return defaultPinned;
  }
  if (!allowFloating && /latest/i.test(envOverride)) {
    console.warn(
      `[AI Governance] Rejected floating model override "${envOverride}"; keeping pinned model "${defaultPinned}".`
    );
    return defaultPinned;
  }
  return envOverride;
}

export function getPromptConfig() {
  return promptConfig;
}

export function getToolsContract() {
  return toolsContract;
}

export function getPromptVersion() {
  return promptConfig?.version || '1.0.0';
}

export function getSystemPrompt() {
  const lines = promptConfig?.system_prompt;
  if (Array.isArray(lines)) {
    return lines.join('\n');
  }
  return String(lines || '');
}

export function getPinnedModel() {
  return resolvePinnedModel();
}

export function getModelPolicy() {
  return {
    ...(promptConfig?.model_policy || {}),
    pinned_model: resolvePinnedModel()
  };
}

export function getContextLimits() {
  return {
    max_user_input_chars: 500,
    max_history_turns: 6,
    max_rag_chunks: 3,
    max_rag_chars: 1500,
    ...(promptConfig?.context_limits || {})
  };
}

export function getOutputSchema() {
  return promptConfig?.output_schema || {};
}

export function getQuickActions() {
  return Array.isArray(promptConfig?.quick_actions) ? promptConfig.quick_actions : [];
}

export function getHitlTokenTtlSeconds() {
  return Number(toolsContract?.governance_policy?.hitl_token_ttl_seconds || 300);
}
