const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('Uses vendor REST actions with the existing KontoCSV OAuth2 credential', () => {
  const node = fs.readFileSync('nodes/KontoCsv/KontoCsv.node.ts', 'utf8');
  const credential = fs.readFileSync('credentials/KontoCsvOAuth2Api.credentials.ts', 'utf8');
  assert.match(node, /https:\/\/www\.kontocsv\.de\/api\/integrations\/n8n/);
  assert.doesNotMatch(node, /jsonrpc|tools\/call/);
  assert.match(credential, /oAuth2Api/);
  assert.match(credential, /useDynamicClientRegistration/);
  assert.ok(credential.includes("https://www.kontocsv.de/api/mcp/claude"));
  assert.match(credential, /grantType[\s\S]*?pkce/);
  assert.doesNotMatch(credential, /clientSecret.*default:.*secret/i);
});

test('Conversion requires explicit authorization in the node', () => {
  const node = fs.readFileSync('nodes/KontoCsv/KontoCsv.node.ts', 'utf8');
  assert.match(node, /confirmedByUser.*!== true/);
  assert.match(node, /body\.confirmedByUser = true/);
  assert.match(node, /conversion\/start/);
  assert.doesNotMatch(node, /create_credit_checkout|stripe\/checkout/);
});

test('All existing operations remain available as separate resource actions', () => {
  const node = fs.readFileSync('nodes/KontoCsv/KontoCsv.node.ts', 'utf8');
  for (const op of [
    'create_browser_upload_session', 'complete_browser_upload',
    'inspect_bank_statement', 'prepare_bank_statement_conversion',
    'convert_bank_statement_for_accounting', 'get_credit_balance',
    'get_conversion_status', 'download_accounting_export',
  ]) assert.match(node, new RegExp(op));
  assert.match(node, /displayName: 'Resource'/);
});
