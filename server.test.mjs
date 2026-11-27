import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';

test('browser API blocks review, then rechecks and issues an approval receipt', { timeout: 10000 }, async t => {
  const child = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '0', FLAGSMITH_ENV_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  });
  const [ready] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => { throw new Error('Server exited before listening.'); })
  ]);
  const origin = String(ready).trim().split(' ').at(-1);
  const post = (path, input) => fetch(origin + '/api/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
  });
  const html = await fetch(origin);
  assert.equal(html.status, 200);
  assert.match(await html.text(), /Rollout rehearsal/);
  const baselineResponse = await post('rehearse', { mode: 'broken' });
  const baseline = await baselineResponse.json();
  const refused = await post('review', { id: baseline.id, reviewer: 'Release QA' });
  assert.equal(refused.status, 409);
  const fixedResponse = await post('rehearse', { mode: 'fixed' });
  const fixed = await fixedResponse.json();
  assert.equal(fixed.contractHash, baseline.contractHash);
  const accepted = await post('review', { id: fixed.id, reviewer: 'Release QA' });
  assert.equal(accepted.status, 200);
  const receipt = await accepted.json();
  assert.equal(receipt.report.mode, 'demo');
  assert.equal(receipt.report.id, fixed.id);
  assert.notEqual(receipt.recheck.id, fixed.id);
  assert.equal(receipt.recheck.passed, 5);
  assert.equal(receipt.review.reviewer, 'Release QA');
});
