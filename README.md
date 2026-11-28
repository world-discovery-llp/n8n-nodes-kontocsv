# KontoCSV for n8n

Eight operations reuse the existing production KontoCSV MCP accounting pipeline. This integration neither calculates new prices nor uses a new credit ledger. Conversions reserve existing credits only after explicit authorization; MT940/CAMT.053 retain the strict bank-balance validation of KontoCSV.

## New user onboarding

The user signs up at https://www.kontocsv.de/en/signup and signs in through the existing KontoCSV OAuth authorization dialog. The n8n integration requires a publisher-registered OAuth2 client with **authorization-code and PKCE S256**. **Do not** enable unrestricted dynamic client registration. Register the n8n callback URI in the KontoCSV OAuth provider and use the resulting client credentials in n8n's OAuth2 connection.

The integration uses `https://www.kontocsv.de/api/mcp/claude`, the existing browser-upload directory profile, not the full commerce MCP. Upload remains private to KontoCSV; browser upload is completed before inspection and conversion. No Checkout tool is exposed. New accounts need purchased credits to convert.

## Release requirements

1. Create a public repository for `n8n-nodes-kontocsv` and configure its actual URL in package.json.
2. Register OAuth client(s), configure callback redirect and verify real PKCE login, refresh, file upload and credit debit in a test account.
3. Run `npm ci && npm run build && npm test`, configure GitHub OIDC + npm provenance release, publish npm package and submit through https://creators.n8n.io/nodes .
4. Do not publish as verified until accepted by n8n.

Draft: not live, not submitted; no user financial data in fixtures.
