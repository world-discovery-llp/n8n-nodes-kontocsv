# KontoCSV for n8n

KontoCSV securely converts bank statements into accounting-ready exports. This community node uses native REST actions backed by the **existing KontoCSV OAuth2, credit wallet and validated conversion pipeline**. It does not create a separate billing implementation.

## Convert a bank statement in one step

1. Connect the **KontoCSV OAuth2 API** credential.
2. Connect an incoming PDF/CSV binary item (e.g. from Gmail, Drive, Dropbox or HTTP Request) to **KontoCSV → Statement → Convert**.
3. Choose the export format and maximum credits per file. Enable **Confirm Credit Charge** only if you authorize spending existing credits. The default binary input field is `data`.

The node performs the secure upload, inspection, signed quote, credit-limit check, conversion, bounded status polling and validated binary download internally. The output is an accounting file in the binary field `data`, ready for your next workflow node. No manual IDs, no Wait/IF nodes and no browser handoff are needed for the standard workflow.

### Ready-to-import example

Import [statement-to-accounting.json](examples/statement-to-accounting.json). It contains exactly three nodes: Manual Trigger → Fetch synthetic PDF → Convert bank statement. Assign your KontoCSV credential once, and enable the one-credit charge only after approval. The included PDF is fictional. Connect the result to your desired accounting or storage destination. The template is inactive and charge authorization is off by default.

### Advanced controls and failure handling

The optional Options collection controls language and the output binary field. Existing individual upload/inspect/prepare/start/status/download operations remain compatible for advanced integrations, long-running jobs and recovery; see [advanced-conversion-control.json](examples/advanced-conversion-control.json). The standard action checks status for up to five minutes after the paid start (bounded requests), and never forwards an unvalidated or review-required export. On a timeout or interrupted response, check the existing job using the reference in the error, or your KontoCSV dashboard if a start receipt was not received. Do not retry the whole paid action blindly; Retry On Fail must be disabled. The server deduplicates the same signed quote, not every new upload. Deduplicate incoming documents in recurring workflows.

Native binary transfers are limited to 100 MiB per file. Larger files can use the advanced browser handoff. Credit purchases are not exposed; the account-holder confirmation and fixed per-file limit cannot be set by AI expressions. Use the read-only credit balance/status actions as AI-agent tools.

## OAuth integration

The node uses Dynamic Client Registration (DCR) and PKCE S256 against the existing central Better Auth OAuth provider. The server must have **`KONTOCSV_MCP_N8N_DCR=1`** enabled after release approval. DCR permits exact official n8n Cloud callbacks and n8n-compatible public-client self-hosted callbacks with explicit consent. Self-hosted destinations are unverified; HTTPS with the exact n8n callback path or HTTP loopback only. PKCE, account consent and the registered redirect remain mandatory.

This is **not** a generic MCP wrapper: the node calls the vendor-owned REST actions under `/api/integrations/n8n/`. These REST actions delegate authorization and execution to the existing protected KontoCSV conversion tools.

## Release

Package: `n8n-nodes-kontocsv` / MIT license
GitHub: https://github.com/world-discovery-llp/n8n-nodes-kontocsv

Before publication: deploy the additive REST adapter and restricted OAuth DCR policy, then test signup/login, failed authentication, credit shortage, explicit conversion confirmation and export quality. **Unverified community nodes cannot be installed on n8n Cloud**: use self-hosted n8n with its exact OAuth callback to exercise this node before verification. The n8n Cloud built-in MCP client can separately test the central OAuth flow. Package CI and the official n8n scanner must remain green.

GitHub Actions create a **staged** npm release with OIDC provenance. The owner must separately approve the staged version through npm 2FA. Only then submit the public npm URL to https://creators.n8n.io/nodes .

All 24 export profiles remain available. Convert is the default Statement operation; the original individual actions remain available for advanced and recovery workflows.

**Version 0.1.4:** one-node statement-to-accounting conversion, with the existing server-verified credit cap and export-quality guard.
