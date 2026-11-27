import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { demoEvaluator, flagsmithEvaluator, rehearse, sample } from './proof.mjs';

const files = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript']
};
const reports = new Map();
const reviewWindow = 15 * 60 * 1000;

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function body(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw new Error('Expected JSON.');
  let content = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    content += chunk;
    if (content.length > 65536) throw new Error('Contract exceeds 64 KB.');
  }
  return JSON.parse(content);
}

function settings(mode) {
  if (mode === 'live') {
    return {
      mode, environment: process.env.FLAGSMITH_ENV_LABEL || 'Rehearsal',
      evaluate: flagsmithEvaluator()
    };
  }
  if (mode === 'broken' || mode === 'fixed') {
    return { mode: 'demo', environment: 'Offline fixture', evaluate: demoEvaluator(mode === 'fixed') };
  }
  throw new Error('Unknown rehearsal mode.');
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  const path = request.url?.split('?')[0];
  try {
    if (request.method === 'GET' && Object.hasOwn(files, path)) {
      const [file, type] = files[path];
      response.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      return response.end(await readFile(new URL('./public/' + file, import.meta.url)));
    }
    if (request.method === 'GET' && path === '/api/sample') {
      return json(response, 200, { contract: sample, live: Boolean(process.env.FLAGSMITH_ENV_KEY?.trim()) });
    }
    if (request.method === 'POST' && path === '/api/rehearse') {
      const { contract, mode } = await body(request);
      const input = mode === 'live' ? contract : sample;
      const report = await rehearse(input, settings(mode));
      const now = Date.now();
      for (const [id, entry] of reports) {
        if (entry.expires < now) reports.delete(id);
      }
      if (reports.size >= 100) reports.delete(reports.keys().next().value);
      reports.set(report.id, { report, input, mode, expires: now + reviewWindow, reviewing: false });
      return json(response, 200, report);
    }
    if (request.method === 'POST' && path === '/api/review') {
      const { id, reviewer } = await body(request);
      if (typeof reviewer !== 'string' || !reviewer.trim() || reviewer.length > 80) {
        throw new Error('Enter a reviewer name of up to 80 characters.');
      }
      const run = reports.get(id);
      if (!run || run.expires < Date.now()) return json(response, 409, { error: 'Report expired. Run the rehearsal again.' });
      if (run.report.blocked) return json(response, 409, { error: 'A blocked report cannot be approved.' });
      if (run.approval) return json(response, 200, run.approval);
      if (run.reviewing) return json(response, 409, { error: 'This report is already being reviewed.' });
      run.reviewing = true;
      try {
        const recheck = await rehearse(run.input, settings(run.mode));
        if (recheck.blocked) {
          reports.delete(id);
          return json(response, 409, { error: 'Recheck failed. Run the rehearsal again to inspect the current results.' });
        }
        run.approval = {
          report: run.report,
          recheck,
          review: { reviewer: reviewer.trim(), reviewedAt: new Date().toISOString(), decision: 'approved for rollout review' }
        };
        return json(response, 200, run.approval);
      } finally {
        run.reviewing = false;
      }
    }
    return json(response, 404, { error: 'Route not found.' });
  } catch (error) {
    if (!response.headersSent) json(response, 400, { error: error.message });
    else response.end();
  }
});

const port = Number(process.env.PORT || 4173);
server.listen(port, '127.0.0.1', () => console.log('FlagProof listening at http://127.0.0.1:' + server.address().port));
