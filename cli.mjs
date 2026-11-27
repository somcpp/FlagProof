import { readFile } from 'node:fs/promises';
import { demoEvaluator, flagsmithEvaluator, rehearse } from './proof.mjs';

try {
  const [file, ...options] = process.argv.slice(2);
  if (!file || options.length > 1 || options.some(option => !['--demo=broken', '--demo=fixed'].includes(option))) {
    throw new Error('Usage: node --env-file-if-exists=.env cli.mjs <contract.json> [--demo=broken|--demo=fixed]');
  }
  const demo = options.length === 1;
  const input = JSON.parse(await readFile(file, 'utf8'));
  const report = await rehearse(input, {
    mode: demo ? 'demo' : 'live',
    environment: demo ? 'Offline fixture' : (process.env.FLAGSMITH_ENV_LABEL || 'Rehearsal'),
    evaluate: demo ? demoEvaluator(options[0] === '--demo=fixed') : flagsmithEvaluator()
  });
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.errors ? 2 : Number(report.blocked);
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
