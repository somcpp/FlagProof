const $ = id => document.getElementById(id);
const mode = $('mode');
const editor = $('contract');
let sample;
let report;
let approval;
let busy = false;
let networkReady = false;
const prior = new Map();

async function api(path, payload) {
  const response = await fetch('/api/' + path, payload ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  } : undefined);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function setBusy(value) {
  busy = value;
  $('run').disabled = value || !networkReady;
  $('approve').disabled = value;
  $('download').disabled = value || !report;
  mode.disabled = value;
  $('run').firstChild.textContent = value ? 'Checking… ' : 'Run rehearsal ';
}

function syncMode() {
  const live = mode.value === 'live';
  editor.readOnly = !live;
  $('mode-note').textContent = live
    ? 'Checks the configured Flagsmith environment using transient identities.'
    : 'Offline demo uses five synthetic merchant profiles.';
}

function td(row, text, className = '') {
  const cell = row.insertCell();
  cell.textContent = text;
  if (className) cell.className = className;
  return cell;
}

function displayState(state, showValue) {
  if (!state) return '—';
  const text = state.enabled ? 'On' : 'Off';
  return showValue ? text + ' · ' + JSON.stringify(state.value) : text;
}

function drawCases(cases) {
  $('cases').replaceChildren();
  for (const item of cases) {
    const row = $('cases').insertRow();
    const title = td(row, item.label, 'case-name');
    const meta = document.createElement('small');
    meta.textContent = [item.reason, Object.entries(item.traits).map(([key, value]) => key + '=' + value).join(' · ') || 'No traits'].filter(Boolean).join(' ');
    title.append(meta);
    const showValue = Object.hasOwn(item.expected, 'value');
    td(row, displayState(item.expected, showValue));
    td(row, displayState(item.observed, showValue));
    const verdict = td(row, item.verdict ?? '—', item.verdict === 'pass' ? 'good' : 'result');
    if (item.error) {
      const detail = document.createElement('small');
      detail.textContent = item.error;
      verdict.append(detail);
    }
  }
}

function render(result) {
  report = result;
  approval = undefined;
  const key = JSON.stringify([result.mode, result.environment, result.contractHash]);
  const before = prior.get(key);
  const resolved = before?.cases.filter((item, index) => item.verdict !== 'pass' && result.cases[index].verdict === 'pass').length;
  prior.set(key, result);
  $('report-title').textContent = result.title;
  $('flag').textContent = result.flag;
  $('passed').textContent = result.passed + ' / ' + result.cases.length;
  $('exposed').textContent = result.cases.filter(item => item.verdict === 'unexpected exposure').length;
  $('delta').textContent = resolved ?? '—';
  $('decision').textContent = result.blocked ? 'Rollout blocked' : 'Ready for review';
  $('decision').className = 'badge ' + (result.blocked ? 'blocked' : 'clear');
  $('source').textContent = result.mode === 'live' ? 'Flagsmith · ' + result.environment : 'Offline demo';
  $('review').hidden = result.blocked;
  drawCases(result.cases);
}

mode.addEventListener('change', syncMode);

$('run').addEventListener('click', async () => {
  if (busy) return;
  setBusy(true);
  $('status').textContent = '';
  $('review').hidden = true;
  report = undefined;
  approval = undefined;
  $('decision').textContent = 'Checking…';
  $('decision').className = 'badge';
  try {
    const contract = mode.value === 'live' ? JSON.parse(editor.value) : sample;
    render(await api('rehearse', { contract, mode: mode.value }));
  } catch (error) {
    $('decision').textContent = 'Run failed';
    $('decision').className = 'badge blocked';
    for (const id of ['passed', 'exposed', 'delta']) $(id).textContent = '—';
    drawCases([]);
    $('status').textContent = error.message;
  } finally {
    setBusy(false);
  }
});

$('review').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !report) return;
  setBusy(true);
  $('status').textContent = '';
  try {
    approval = await api('review', { id: report.id, reviewer: $('reviewer').value });
    $('decision').textContent = 'Evidence approved';
    $('review').hidden = true;
    $('status').textContent = 'Approved by ' + approval.review.reviewer + ' after a passing recheck.';
  } catch (error) {
    $('decision').textContent = 'Review incomplete';
    $('decision').className = 'badge blocked';
    $('status').textContent = error.message;
  } finally {
    setBusy(false);
  }
});

$('download').addEventListener('click', () => {
  if (!report) return;
  const blob = new Blob([JSON.stringify(approval || report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'flagproof-' + report.mode + '-' + report.flag + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

try {
  const config = await api('sample');
  sample = config.contract;
  editor.value = JSON.stringify(sample, null, 2);
  mode.options[2].disabled = !config.live;
  mode.value = config.live ? 'live' : 'broken';
  $('source').textContent = config.live ? 'Flagsmith ready' : 'Offline demo';
  drawCases(sample.cases);
  syncMode();
  networkReady = true;
  setBusy(false);
} catch (error) {
  $('status').textContent = error.message;
}
