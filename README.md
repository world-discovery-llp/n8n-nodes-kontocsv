# KontoCSV for n8n

KontoCSV securely converts bank statements into accounting-ready exports. This community node uses native REST actions backed by the **existing KontoCSV OAuth2, credit wallet and validated conversion pipeline**. It does not create a separate billing implementation.

## Connect

1. Add the **KontoCSV OAuth2 API** credential in n8n.
2. Connect via the existing KontoCSV signup/login/SSO/consent flow (https://www.kontocsv.de/en/signup). After authorisation you return to n8n.
3. Create a secure browser upload link. Uploads remain on KontoCSV and are not passed in raw form through n8n.
4. Inspect the statement, prepare a credit quote and, only after the account holder explicitly authorises the charge, start the conversion.
5. Check the status and download only an export approved by KontoCSV's quality gates.

Credit purchases take place on KontoCSV, not inside this node. A conversion without sufficient credits or explicit confirmation is rejected.

## OAuth integration

The node uses Dynamic Client Registration (DCR) and PKCE S256 against the existing central Better Auth OAuth provider. The server must have **`KONTOCSV_MCP_N8N_DCR=1`** enabled after release approval. DCR is *restricted to exact official n8n Cloud callbacks*; arbitrary third-party redirect hosts are rejected. Self-hosted n8n instances require an explicitly registered OAuth client, not an unrestricted registration endpoint.

This is **not** a generic MCP wrapper: the node calls the vendor-owned REST actions under `/api/integrations/n8n/`. These REST actions delegate authorization and execution to the existing protected KontoCSV conversion tools.

## Release

Package: `n8n-nodes-kontocsv` / MIT license
GitHub: https://github.com/world-discovery-llp/n8n-nodes-kontocsv

Before publication: deploy the additive REST adapter and restricted OAuth DCR policy, then test signup/login, failed authentication, credit shortage, explicit conversion confirmation and export quality. **Unverified community nodes cannot be installed on n8n Cloud**: use self-hosted n8n with an explicitly registered OAuth callback to exercise this node before verification. The n8n Cloud built-in MCP client can separately test the central OAuth flow. Package CI and the official n8n scanner must remain green.

GitHub Actions create a **staged** npm release with OIDC provenance. The owner must separately approve the staged version through npm 2FA. Only then submit the public npm URL to https://creators.n8n.io/nodes .

**Status: source prepared, not publicly released.**
