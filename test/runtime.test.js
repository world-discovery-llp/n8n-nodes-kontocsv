const { test } = require('node:test');
const assert = require('node:assert/strict');
const { KontoCsv } = require('../dist/nodes/KontoCsv/KontoCsv.node.js');

function execution(operation, values, response = { result: 'ok' }) {
  const calls = [];
  const context = {
    getInputData: () => [{ json: { source: 'synthetic-fixture' } }],
    getNode: () => ({ name: 'KontoCSV' }),
    continueOnFail: () => false,
    getNodeParameter: (name) => name === 'operation' ? operation : values[name],
    helpers: {
      httpRequestWithAuthentication: async (credential, request) => {
        calls.push({ credential, request });
        return response;
      },
    },
  };
  return { context, calls };
}

test('KontoCSV runtime reuses the existing OAuth credential and credit balance REST action', async () => {
  const { context, calls } = execution('get_credit_balance', { locale: 'de' }, {
    availableCredits: 5,
  });
  const items = await new KontoCsv().execute.call(context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].credential, 'kontoCsvOAuth2Api');
  assert.equal(calls[0].request.url, 'https://www.kontocsv.de/api/integrations/n8n/account/credits');
  assert.deepEqual(calls[0].request.body, { locale: 'de' });
  assert.equal(items[0][0].json.availableCredits, 5);
});

test('KontoCSV runtime does not send credit-spending conversion without consent', async () => {
  const { context, calls } = execution('convert_bank_statement_for_accounting', {
    quoteId: 'synthetic-quote', confirmedByUser: false,
  });
  await assert.rejects(() => new KontoCsv().execute.call(context));
  assert.equal(calls.length, 0);
});

test('KontoCSV runtime forwards explicitly consented conversion via the protected REST route', async () => {
  const { context, calls } = execution('convert_bank_statement_for_accounting', {
    quoteId: 'synthetic-quote', confirmedByUser: true,
  }, { status: 'queued', jobId: 'synthetic-job' });
  const items = await new KontoCsv().execute.call(context);
  assert.equal(calls[0].request.url, 'https://www.kontocsv.de/api/integrations/n8n/conversion/start');
  assert.deepEqual(calls[0].request.body, {
    quoteId: 'synthetic-quote', confirmedByUser: true,
  });
  assert.equal(items[0][0].json.status, 'queued');
});

const cases = [
  ['create_browser_upload_session', {filename:'synthetic.pdf', mediaType:'application/pdf', locale:'en'}, 'statement/upload-session'],
  ['complete_browser_upload', {uploadSessionId:'upload.'+'x'.repeat(700)}, 'statement/complete-upload'],
  ['inspect_bank_statement', {sourceId:'s2.'+'x'.repeat(700), locale:'en'}, 'statement/inspect'],
  ['prepare_bank_statement_conversion', {sourceId:'s2.'+'x'.repeat(700), exportProfile:'wave_csv',locale:'en'}, 'conversion/prepare'],
  ['get_conversion_status', {jobId:'synthetic-job'}, 'conversion/status'],
  ['download_accounting_export', {jobId:'synthetic-job'}, 'conversion/download'],
];
for(const [operation,values,path] of cases) {
  test('forwards '+operation+' without altering capability IDs', async () => {
    const {context,calls}=execution(operation,values);
    await new KontoCsv().execute.call(context);
    assert.equal(calls.length,1);
    assert.equal(calls[0].request.url,'https://www.kontocsv.de/api/integrations/n8n/'+path);
    assert.deepEqual(calls[0].request.body,values);
  });
}
test('long quote ID is preserved and credit confirmation is not an expression',async()=>{
  const quoteId='q2.'+'x'.repeat(1000);
  const {context,calls}=execution('convert_bank_statement_for_accounting',{quoteId,confirmedByUser:true});
  await new KontoCsv().execute.call(context);
  assert.equal(calls[0].request.body.quoteId,quoteId);
  const prop=new KontoCsv().description.properties.find(p=>p.name==='confirmedByUser');
  assert.equal(prop.default,false);
  assert.equal(prop.noDataExpression,true);
});
test('rejects inherited operation names before making a request',async()=>{
  const {context,calls}=execution('constructor',{});
  await assert.rejects(()=>new KontoCsv().execute.call(context));
  assert.equal(calls.length,0);
});
test('all 24 server-supported export profiles are available',()=>{
  const profiles=new KontoCsv().description.properties.find(p=>p.name==='exportProfile').options.map(x=>x.value);
  assert.equal(new Set(profiles).size,24);
  for(const p of ['wave_csv','pennylane_fr','teamsystem_contabilita_in_cloud','quickbooks_qbo'])assert.ok(profiles.includes(p));
});
