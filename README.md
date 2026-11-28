# KontoCSV for n8n

Use KontoCSV's secure bank statement conversion in n8n, reusing the existing credit wallet, accounting formats and validation pipeline. This node provides a native REST interface to the same **central Better Auth/OAuth service** used by KontoCSV's other connectors.

## Connect
1. Create an account at https://www.kontocsv.de/en/signup or sign in with the normal KontoCSV OAuth dialog.
2. Create an n8n credential with OAuth2 PKCE and the dedicated n8n application registration/callback. No secrets are embedded in this package.
3. Create a secure browser upload session. A customer uploads the document on KontoCSV's own website; the statement does not flow through Zapier/n8n in raw form.
4. Inspect the statement and prepare a quote. Then, only with the account holder's explicit confirmation and sufficient existing credits, start conversion and download the validated export.

MT940/CAMT.053 and other output profiles retain all existing balance and quality guards. No direct Stripe checkout and no separate credit accounting are exposed here.

## Integration interface
Vendor-owned REST actions live under `/api/integrations/n8n/{resource}/{action}`. Their implementation uses the same authenticated KontoCSV tools, credit guards and download validation as the production MCP clients; the n8n node itself is not an MCP protocol proxy.

## Release
Public MIT source: https://github.com/world-discovery-llp/n8n-nodes-kontocsv . Before publishing 0.1.0, deploy the additive REST adapter, verify new-user signup and OAuth PKCE callback, inspect a synthetic test statement, verify insufficient credits and one expressly confirmed conversion, run `npm ci && npm run build && npm test`, the official community scanner and runtime checks. Publish from GitHub Actions using npm provenance, then submit the npm URL at https://creators.n8n.io/nodes .

Status: **pre-release**. No production billing or integration rollout has been authorized by this README.
