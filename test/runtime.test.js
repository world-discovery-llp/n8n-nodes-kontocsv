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
