# KontoCSV for n8n

KontoCSV securely converts bank statements into accounting-ready exports. This community node uses native REST actions backed by the **existing KontoCSV OAuth2, credit wallet and validated conversion pipeline**. It does not create a separate billing implementation.

## Connect

1. Add the **KontoCSV OAuth2 API** credential in n8n.
2. Connect via the existing KontoCSV signup/login/SSO/consent flow (https://www.kontocsv.de/en/signup). After authorisation you return to n8n.
3. Receive a PDF or transaction CSV from Gmail, Drive, Dropbox, a Webhook or any preceding n8n node. Select **Statement → Upload** and set Input Binary Field (usually `data`). The file is transferred directly to private KontoCSV storage over a short-lived signed HTTPS URL.
4. Connect **Inspect** and **Prepare**. Select the accounting export profile; the node automatically maps the previous `sourceId` and returns the exact required credits.
5. After the account holder has explicitly authorized spending, enable **Confirm Credit Charge** in **Start Confirmed Conversion** and set **Maximum Credits per File**. The server compares the signed quote against this fixed limit before reserving credits. The quote ID is mapped automatically.
6. Use a Wait node and **Get Conversion Status** until the job finishes. **Download Export File** returns a validated accounting file as n8n binary data (default `data`), ready for a Drive, Dropbox, email or accounting workflow. No email job ID, copying IDs or manual browser download is needed.

## Ready-to-import workflow

Import [statement-to-accounting.json](examples/statement-to-accounting.json) from the repository into n8n. It uses a one-page fictional PDF served by KontoCSV. Assign your KontoCSV credential to every KontoCSV node. Inspect the quote first, then explicitly enable the charge in Start approved conversion if you accept the one-credit test. The template is inactive and confirmation is **off** by default. Execute the start once, then reuse its returned job ID for any status or download retry.

The included Wait/IF loop checks status every ten seconds and exits after at most thirty polls. It never loops back to the paid action. Non-ready quotes, rejected starts, review-required exports and timeouts are not passed to the binary download node. Replace Fetch synthetic PDF with your own incoming-file node, and connect the binary output to your accounting or storage destination. The template's quote branch is also limited to one credit for the synthetic example; adjust it together with the server-checked Maximum Credits per File for your real workflow.

### Other actions and safety

The two browser-upload actions and Get Export Download (short-lived URL) remain available for interactive or AI-agent handoffs and compatibility. Native binary upload/download uses a 100 MiB per-file transfer limit because these operations buffer files inside n8n. Larger files can use the existing browser-upload flow. Download Export File deliberately refuses exports requiring manual review; use Get Export Download for a human to inspect those files.

Do not enable automatic retries of the paid node or restart a whole failed workflow blindly: the server deduplicates the **same signed quote**, not every new upload or newly issued quote. In recurring workflows deduplicate incoming attachments by a stable source identifier, retain the original job ID, and resume status/download rather than creating a fresh quote. Credit purchases are never exposed. Use the read-only balance/status actions as AI tools; credit-charge confirmation and the maximum budget cannot be set by AI expressions.

Credit purchases take place on KontoCSV, not inside this node. A conversion without sufficient credits or explicit confirmation is rejected.

## OAuth integration

The node uses Dynamic Client Registration (DCR) and PKCE S256 against the existing central Better Auth OAuth provider. The server must have **`KONTOCSV_MCP_N8N_DCR=1`** enabled after release approval. DCR permits exact official n8n Cloud callbacks and n8n-compatible public-client self-hosted callbacks with explicit consent. Self-hosted destinations are unverified; HTTPS with the exact n8n callback path or HTTP loopback only. PKCE, account consent and the registered redirect remain mandatory.

This is **not** a generic MCP wrapper: the node calls the vendor-owned REST actions under `/api/integrations/n8n/`. These REST actions delegate authorization and execution to the existing protected KontoCSV conversion tools.

## Release

Package: `n8n-nodes-kontocsv` / MIT license
GitHub: https://github.com/world-discovery-llp/n8n-nodes-kontocsv

Before publication: deploy the additive REST adapter and restricted OAuth DCR policy, then test signup/login, failed authentication, credit shortage, explicit conversion confirmation and export quality. **Unverified community nodes cannot be installed on n8n Cloud**: use self-hosted n8n with its exact OAuth callback to exercise this node before verification. The n8n Cloud built-in MCP client can separately test the central OAuth flow. Package CI and the official n8n scanner must remain green.

GitHub Actions create a **staged** npm release with OIDC provenance. The owner must separately approve the staged version through npm 2FA. Only then submit the public npm URL to https://creators.n8n.io/nodes .

All 24 export profiles in the central connector contract are offered. The six end-to-end workflow steps and credit balance are the primary user-facing actions; browser upload and signed download links are optional handoff operations. This version adds native binary operations without removing the existing eight operations.

**Version 0.1.3:** native binary workflows, automatically mapped capabilities and an authenticated per-file credit limit.
