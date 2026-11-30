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

test('importable example links the same quote and job automatically, with spending off and bounded polling',()=>{
 const flow=JSON.parse(fs.readFileSync('examples/advanced-conversion-control.json','utf8'));
 assert.equal(flow.active,false);
 const nodes=flow.nodes;
 const start=nodes.find(x=>x.parameters.operation==='convert_bank_statement_for_accounting');
 assert.equal(start.parameters.confirmedByUser,false);
 assert.equal(start.parameters.maximumCredits,1);
 assert.equal(start.parameters.quoteId,'={{ $json.quoteId }}');
 assert.equal(nodes.filter(x=>x.parameters.operation==='convert_bank_statement_for_accounting').length,1);
 assert.equal(nodes.find(x=>x.parameters.operation==='upload_statement').parameters.binaryPropertyName,'data');
 assert.equal(nodes.find(x=>x.parameters.operation==='download_export_file').parameters.outputBinaryPropertyName,'data');
 assert.equal(nodes.find(x=>x.parameters.operation==='download_export_file').parameters.jobId,'={{ $json.jobId }}');
 assert.match(JSON.stringify(nodes.find(x=>x.name==='Still processing?').parameters),/\$runIndex < 29/);
 assert.equal(flow.connections['Still processing?'].main[0][0].node,'Wait 10 seconds');
 assert.equal(flow.connections['Validated export?'].main[0][0].node,'Download export file');
 assert.ok(nodes.every(x=>!x.credentials));
});

test('primary example is exactly three nodes and one product action, with no technical IDs',()=>{
 const f=JSON.parse(fs.readFileSync('examples/statement-to-accounting.json','utf8'));
 assert.equal(f.active,false);assert.equal(f.nodes.length,3);
 const product=f.nodes.filter(n=>n.type==='n8n-nodes-kontocsv.kontoCsv');
 assert.equal(product.length,1);
 assert.deepEqual(product[0].parameters,{resource:'statement',operation:'convert_statement',binaryPropertyName:'data',exportProfile:'standard_bank',maximumCredits:1,confirmedByUser:false});
 assert.ok(f.nodes.every(n=>!n.credentials));
 assert.equal(f.connections['Fetch synthetic PDF'].main[0][0].node,'Convert bank statement');
});
