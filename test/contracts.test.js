const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const p=fs.readFileSync('nodes/KontoCsv/KontoCsv.node.ts','utf8');
const auth=fs.readFileSync('credentials/KontoCsvOAuth2Api.credentials.ts','utf8');
test('Uses existing commerce-safe browser-upload and credit pipeline',()=>{
 assert.match(p,/https:\/\/www\.kontocsv\.de\/api\/mcp\/claude/);
 assert.match(p,/prepare_bank_statement_conversion/);
 assert.match(p,/convert_bank_statement_for_accounting/);
 assert.match(p,/get_conversion_status/);
 assert.doesNotMatch(p,/create_credit_checkout/);
});
test('Explicit user confirmation before an accounting-credit charge',()=>{
 assert.match(p,/confirmedByUser.*!==true/);
 assert.match(p,/args\.confirmedByUser=true/);
});
test('OAuth requires authorization code PKCE, with no hardcoded client credentials',()=>{
 assert.match(auth,/oAuth2Api/);
 assert.match(auth,/grantType[\s\S]*?pkce/);
 assert.doesNotMatch(auth,/clientSecret.*default:'[^']+'/);
});
