import assert from 'node:assert/strict';
import test from 'node:test';
import { demoEvaluator, flagsmithEvaluator, rehearse, sample, validate } from './proof.mjs';

test('broad targeting exposes two distinct ineligible cohorts', async () => {
  const report = await rehearse(sample, { mode: 'demo', environment: 'fixture', evaluate: demoEvaluator(false) });
  assert.equal(report.blocked, true);
  assert.equal(report.passed, 3);
  assert.deepEqual(
    report.cases.filter(item => item.verdict === 'unexpected exposure').map(item => item.id),
    ['rehearsal-beta-free-in', 'rehearsal-beta-pro-us']
  );
});

test('corrected targeting preserves eligible access and blocks ineligible cohorts', async () => {
  const report = await rehearse(sample, { mode: 'demo', environment: 'fixture', evaluate: demoEvaluator(true) });
  assert.equal(report.passed, 5);
  assert.equal(report.blocked, false);
  assert.equal(report.cases.filter(item => item.observed.enabled).length, 1);
});

test('Flagsmith evaluation sends transient identity and traits and reads a boolean state plus value', async () => {
  const evaluate = flagsmithEvaluator({ FLAGSMITH_ENV_KEY: 'test' }, async (url, options) => {
    assert.equal(url.href, 'https://edge.api.flagsmith.com/api/v1/identities/');
    assert.equal(options.headers['X-Environment-Key'], 'test');
    const payload = JSON.parse(options.body);
    assert.equal(payload.transient, true);
    assert.equal(payload.identifier, sample.cases[0].id);
    assert.deepEqual(payload.traits.find(trait => trait.trait_key === 'beta'), {
      trait_key: 'beta', trait_value: true, transient: true
    });
    return Response.json({ flags: [{ feature: { name: sample.flag }, enabled: true, feature_state_value: 0 }] });
  });
  assert.deepEqual(await evaluate(sample.flag, sample.cases[0]), { enabled: true, value: 0 });
});

test('unavailable and missing flags block even if expected off', async () => {
  for (const reply of [new Response(null, { status: 502 }), Response.json({ flags: [] })]) {
    const evaluate = flagsmithEvaluator({ FLAGSMITH_ENV_KEY: 'test' }, async () => reply.clone());
    const report = await rehearse(sample, { mode: 'live', environment: 'test', evaluate });
    assert.equal(report.blocked, true);
    assert.equal(report.errors, 5);
    assert.ok(report.cases.every(item => item.observed === null));
  }
});

test('configured value differences block even when the flag state matches', async () => {
  const input = structuredClone(sample);
  input.cases[0].expected.value = 'v2';
  const report = await rehearse(input, { mode: 'demo', environment: 'fixture', evaluate: demoEvaluator(true) });
  assert.equal(report.cases[0].verdict, 'value mismatch');
  assert.equal(report.blocked, true);
});

test('duplicate identity IDs are rejected', () => {
  const input = structuredClone(sample);
  input.cases[1].id = input.cases[0].id;
  assert.throws(() => validate(input), /unique identifier/);
});
