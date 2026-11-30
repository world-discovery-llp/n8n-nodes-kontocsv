const { test } = require('node:test');
const assert = require('node:assert/strict');
const { KontoCsv } = require('../dist/nodes/KontoCsv/KontoCsv.node.js');

function execution(operation, values, response = { result: 'ok' }) {
  const calls = [];
  const context = {
    getInputData: () => [{ json: { source: 'synthetic-fixture' } }],
    getNode: () => ({ name: 'KontoCSV' }),
    continueOnFail: () => false,
    getNodeParameter: (name) => name === 'operation' ? operation : name === 'maximumCredits' ? (values.maximumCredits ?? 1) : values[name],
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
    quoteId: 'synthetic-quote', maximumCredits: 1, confirmedByUser: true,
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

const uploadUrl='https://synthetic.supabase.co/storage/v1/object/upload/sign/private/synthetic.pdf?token=test-token';
const downloadUrl='https://synthetic.supabase.co/storage/v1/object/sign/private/synthetic.csv?token=test-token';
function binaryExecution(operation, values, response, {fileName='statement.pdf',fileBytes=Buffer.from('%PDF-synthetic-only'),transferUrl,downloadBytes=Buffer.from('Booking date;Amount\n2026-01-05;250.00\n')}={}) {
  const {context,calls}=execution(operation,values,response);
  const storageCalls=[];
  context.helpers.assertBinaryData=(i,field)=>{assert.equal(field,'data');return {fileName,mimeType:'application/pdf',data:fileBytes.toString('base64')}};
  context.helpers.getBinaryDataBuffer=async()=>fileBytes;
  context.helpers.httpRequest=async request=>{storageCalls.push(request);return request.method==='GET'?downloadBytes:{ok:true};};
  context.helpers.prepareBinaryData=async (bytes,filename,mimeType)=>({data:bytes.toString('base64'),fileName:filename,mimeType});
  return {context,calls,storageCalls,fileBytes,downloadBytes};
}
test('native upload accepts binary from upstream and returns only source metadata, not storage credentials',async()=>{
 const {context,calls,storageCalls,fileBytes}=binaryExecution('upload_statement',{binaryPropertyName:'data',locale:'en'},{sourceId:'s2.synthetic',uploadUrl,storagePublicKey:'public-test-key',expiresAt:'2026-11-30T10:30:00Z'});
 const [items]=await new KontoCsv().execute.call(context);
 assert.equal(calls.length,1);
 assert.match(calls[0].request.url,/statement\/direct-upload-session$/);
 assert.deepEqual(calls[0].request.body,{filename:'statement.pdf',mediaType:'application/pdf',fileSizeBytes:fileBytes.length,locale:'en'});
 assert.equal(storageCalls.length,1);
 assert.deepEqual(storageCalls[0].body,fileBytes);
 assert.equal(storageCalls[0].method,'PUT');
 assert.equal(storageCalls[0].disableFollowRedirect,true);
 assert.equal(storageCalls[0].headers.Authorization,'Bearer public-test-key');
 assert.deepEqual(items[0].json,{sourceId:'s2.synthetic',filename:'statement.pdf',mediaType:'application/pdf',fileSizeBytes:fileBytes.length,expiresAt:'2026-11-30T10:30:00Z'});
 assert.deepEqual(items[0].pairedItem,{item:0});
});
test('native upload rejects unsupported or empty files before issuing any upload capability',async()=>{
 for(const opts of [{fileName:'statement.exe'},{fileBytes:Buffer.alloc(0)}]){
   const x=binaryExecution('upload_statement',{binaryPropertyName:'data',locale:'en'},{},opts);
   await assert.rejects(()=>new KontoCsv().execute.call(x.context));
   assert.equal(x.calls.length,0);
   assert.equal(x.storageCalls.length,0);
 }
});
test('direct upload and export download reject untrusted storage destinations before transfer',async()=>{
 for(const url of ['http://synthetic.supabase.co/storage/v1/object/upload/sign/a?token=t','https://evil.example/storage/v1/object/upload/sign/a?token=t','https://synthetic.supabase.co.evil.example/storage/v1/object/upload/sign/a?token=t','https://synthetic.supabase.co/storage/v1/object/upload/sign/a','https://synthetic.supabase.co/storage/v1/object/sign/a?token=t']){
   const x=binaryExecution('upload_statement',{binaryPropertyName:'data',locale:'en'},{sourceId:'s2.synthetic',uploadUrl:url,storagePublicKey:'public-test-key'});
   await assert.rejects(()=>new KontoCsv().execute.call(x.context));
   assert.equal(x.storageCalls.length,0);
 }
});
test('validated export returns native binary and no signed URL or OAuth header',async()=>{
 const x=binaryExecution('download_export_file',{jobId:'synthetic-job',outputBinaryPropertyName:'data'},{jobId:'synthetic-job',downloadUrl,filename:'statement.csv',mediaType:'text/csv',qualityStatus:'validated'});
 const [items]=await new KontoCsv().execute.call(x.context);
 assert.equal(x.calls.length,1);
 assert.match(x.calls[0].request.url,/conversion\/download$/);
 assert.equal(x.storageCalls[0].method,'GET');
 assert.equal(x.storageCalls[0].disableFollowRedirect,true);
 assert.equal(x.storageCalls[0].headers,undefined);
 assert.equal(items[0].binary.data.fileName,'statement.csv');
 assert.equal(Buffer.from(items[0].binary.data.data,'base64').toString(),x.downloadBytes.toString());
 assert.equal(items[0].json.downloadUrl,undefined);
 assert.deepEqual(items[0].pairedItem,{item:0});
});
test('review-required exports cannot enter unattended accounting import',async()=>{
 const x=binaryExecution('download_export_file',{jobId:'synthetic-job',outputBinaryPropertyName:'data'},{jobId:'synthetic-job',downloadUrl,filename:'statement.csv',mediaType:'text/csv',qualityStatus:'review_required'});
 await assert.rejects(()=>new KontoCsv().execute.call(x.context));
 assert.equal(x.storageCalls.length,0);
});
test('workflow IDs are mapped automatically while credit confirmation stays a fixed owner setting',()=>{
 const props=new KontoCsv().description.properties;
 for(const field of ['sourceId','quoteId','jobId','uploadSessionId'])assert.equal(props.find(x=>x.name===field).default,'={{ $json.'+field+' }}');
 assert.equal(props.find(x=>x.name==='confirmedByUser').default,false);
 assert.equal(props.find(x=>x.name==='confirmedByUser').noDataExpression,true);
});
test('native binary transfer errors do not surface signed capability URLs',async()=>{
 const x=binaryExecution('upload_statement',{binaryPropertyName:'data',locale:'en'},{sourceId:'s2.synthetic',uploadUrl,storagePublicKey:'public-test-key'});
 x.context.helpers.httpRequest=async()=>{throw Error(uploadUrl)};
 await assert.rejects(()=>new KontoCsv().execute.call(x.context),err=>!String(err.message).includes('test-token'));
});

test('credit budget is a fixed positive integer and invalid budgets stop before a start request',async()=>{
 const prop=new KontoCsv().description.properties.find(p=>p.name==='maximumCredits');
 assert.equal(prop.default,1);assert.equal(prop.noDataExpression,true);
 for(const maximumCredits of [0,-1,1.5,1000001,'1']){
   const x=execution('convert_bank_statement_for_accounting',{quoteId:'synthetic',confirmedByUser:true,maximumCredits});
   await assert.rejects(()=>new KontoCsv().execute.call(x.context));assert.equal(x.calls.length,0);
 }
});
