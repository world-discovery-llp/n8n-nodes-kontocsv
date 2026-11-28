const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('Uses a vendor REST contract and the existing KontoCSV OAuth2 credential', () => {
  const node = fs.readFileSync('nodes/KontoCsv/KontoCsv.node.ts', 'utf8');
  const credential = fs.readFileSync('credentials/KontoCsvOAuth2Api.credentials.ts', 'utf8');
  assert.match(node, /https:\/\/www\.kontocsv\.de\/api\/integrations\/n8n/);
  assert.doesNotMatch(node, /jsonrpc|tools\/call/);
  assert.match(credential, /oAuth2Api/);
  assert.match(credential, /grantType[\s\S]*?pkce/);
  assert.doesNotMatch(credential, /clientSecret.*default:.*secret/i);
});

test('Conversion requires explicit user authorization and preserves central credit guards', () => {
  const node = fs.readFileSync('nodes/KontoCsv/KontoCsv.node.ts', 'utf8');
  const route = fs.readFileSync('../../app/api/integrations/n8n/[resource]/[action]/route.ts', 'utf8');
  assert.match(node, /confirmedByUser.*!== true/);
  assert.match(node, /body\.confirmedByUser = true/);
  assert.match(route, /body\.confirmedByUser === true/);
  assert.match(route, /executeExistingMcp/);
  assert.match(route, /authorization: request\.headers\.get/);
  assert.doesNotMatch(node, /create_credit_checkout|stripe\/checkout/);
});

test('All existing operations remain available', () => {
  const node = fs.readFileSync('nodes/KontoCsv/KontoCsv.node.ts', 'utf8');
  for (const name of [
    'create_browser_upload_session', 'complete_browser_upload',
    'inspect_bank_statement', 'prepare_bank_statement_conversion',
    'convert_bank_statement_for_accounting', 'get_credit_balance',
    'get_conversion_status', 'download_accounting_export',
  ]) assert.match(node, new RegExp(name));
});
