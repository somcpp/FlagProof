import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const sample = JSON.parse(await readFile(new URL('./contracts/instant-refunds.json', import.meta.url), 'utf8'));

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const scalar = value => value === null || ['string', 'boolean'].includes(typeof value) || Number.isFinite(value);
const identifier = value => typeof value === 'string' && /^[\w.-]{1,100}$/.test(value);
const shortText = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200;

export function validate(input) {
  if (!isObject(input) || !shortText(input.title) || !identifier(input.flag)) {
    throw new Error('Provide a title and a valid Flagsmith flag name.');
  }
  if (!Array.isArray(input.cases) || !input.cases.length || input.cases.length > 30) {
    throw new Error('A contract needs between 1 and 30 cases.');
  }
  const ids = new Set();
  const cases = input.cases.map(item => {
    if (!isObject(item) || !identifier(item.id) || ids.has(item.id) || !shortText(item.label)) {
      throw new Error('Each case needs a unique identifier and a label.');
    }
    if (!isObject(item.traits) || Object.keys(item.traits).length > 20 ||
        !Object.entries(item.traits).every(([key, value]) => identifier(key) && scalar(value))) {
      throw new Error('Use up to 20 scalar traits per case.');
    }
    if (!isObject(item.expected) || typeof item.expected.enabled !== 'boolean' ||
        (Object.hasOwn(item.expected, 'value') && !scalar(item.expected.value))) {
      throw new Error('Each case needs a boolean expected.enabled and an optional scalar expected.value.');
    }
    if (item.reason !== undefined && !shortText(item.reason)) throw new Error('Keep each case reason within 200 characters.');
    ids.add(item.id);
    const expected = { enabled: item.expected.enabled };
    if (Object.hasOwn(item.expected, 'value')) expected.value = item.expected.value;
    return { id: item.id, label: item.label, reason: item.reason ?? '', traits: item.traits, expected };
  });
  return { title: input.title.trim(), flag: input.flag, cases };
}

export function flagsmithEvaluator(env = process.env, fetcher = fetch) {
  const key = env.FLAGSMITH_ENV_KEY?.trim();
  if (!key) throw new Error('Set FLAGSMITH_ENV_KEY in .env to run against Flagsmith.');
  const origin = (env.FLAGSMITH_API_URL || 'https://edge.api.flagsmith.com/api/v1/').replace(/\/?$/, '/');
  const url = new URL('identities/', origin);
  const localhost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(localhost && url.protocol === 'http:')) || url.username || url.password) {
    throw new Error('Flagsmith API URL must use HTTPS or local HTTP.');
  }
  return async (flag, item) => {
    const response = await fetcher(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Environment-Key': key },
      body: JSON.stringify({
        identifier: item.id,
        transient: true,
        traits: Object.entries(item.traits).map(([trait_key, trait_value]) => ({
          trait_key, trait_value, transient: true
        }))
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error('Flagsmith returned HTTP ' + response.status + '.');
    const data = await response.json();
    if (!Array.isArray(data.flags)) throw new Error('Flagsmith returned an unexpected response.');
    const match = data.flags.find(entry => entry.feature?.name === flag);
    if (!match) throw new Error('Flagsmith did not return this flag.');
    if (typeof match.enabled !== 'boolean') throw new Error('Flagsmith did not return a boolean flag state.');
    return { enabled: match.enabled, value: match.feature_state_value ?? null };
  };
}

export function demoEvaluator(fixed) {
  return async (_flag, { traits }) => ({
    enabled: traits.beta === true && (!fixed || (traits.plan === 'pro' && traits.region === 'IN')),
    value: null
  });
}

async function evaluateCase(evaluate, flag, item) {
  try {
    const observed = await evaluate(flag, item);
    const { expected } = item;
    const stateMatches = observed.enabled === expected.enabled;
    const valueMatches = !Object.hasOwn(expected, 'value') || observed.value === expected.value;
    const verdict = stateMatches
      ? (valueMatches ? 'pass' : 'value mismatch')
      : (observed.enabled ? 'unexpected exposure' : 'missing access');
    return { ...item, observed, verdict };
  } catch (error) {
    return { ...item, observed: null, verdict: 'evaluation error', error: error.message };
  }
}

export async function rehearse(input, { mode, environment, evaluate }) {
  const contract = validate(input);
  const cases = [];
  for (let start = 0; start < contract.cases.length; start += 5) {
    const batch = contract.cases.slice(start, start + 5);
    cases.push(...await Promise.all(batch.map(item => evaluateCase(evaluate, contract.flag, item))));
  }
  const passed = cases.filter(item => item.verdict === 'pass').length;
  const errors = cases.filter(item => item.verdict === 'evaluation error').length;
  return {
    schemaVersion: 1, id: randomUUID(), createdAt: new Date().toISOString(), mode, environment,
    title: contract.title, flag: contract.flag,
    contractHash: createHash('sha256').update(JSON.stringify(contract)).digest('hex'),
    passed, errors, blocked: passed !== cases.length, cases
  };
}
