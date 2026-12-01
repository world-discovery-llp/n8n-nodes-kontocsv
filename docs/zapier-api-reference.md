# KontoCSV native connector API reference — Zapier

Integration version: 0.0.5. Operator: World Discovery LLP. Support: support@kontocsv.de.

This describes the production REST contract used by the KontoCSV Zapier integration. The same REST adapter is shared with native n8n operations. The path segment `n8n` is part of the existing API namespace, not a restriction to that client. Example values are illustrative; replace them with valid account-bound references returned by the service.

## Authentication

OAuth 2.0 authorization code with PKCE S256 and token refresh. Use the registered application's client ID, exact redirect URI, state and code challenge. Do not put credentials in action inputs.

- GET `https://www.kontocsv.de/api/auth/oauth2/authorize`: client_id, redirect_uri, response_type=code, scope=`mcp:tools offline_access`, resource=`https://www.kontocsv.de/api/mcp/claude`, state and PKCE parameters.
- POST `https://www.kontocsv.de/api/auth/oauth2/token`: application/x-www-form-urlencoded. Authorization-code exchange includes grant_type=authorization_code, code, redirect_uri, client_id, confidential client credentials, resource and code_verifier. Refresh uses grant_type=refresh_token, refresh_token, client credentials and resource.
- Resource: `https://www.kontocsv.de/api/mcp/claude`. The registered OAuth application requests account-holder consent. The product enforces account ownership and credit availability. The integration does not accept bank login credentials or initiate bank payments.

## Requests and responses

Base: `https://www.kontocsv.de/api/integrations/n8n/`.

All operations below use HTTPS POST, Authorization: Bearer <access_token>, Content-Type: application/json, Accept: application/json. Responses are JSON objects. Use an empty object for operations with no parameters. Supported locale values: en, de, es, fr, it, nl; the native bridge defaults to en.

A sourceId, uploadSessionId and quoteId are expiring opaque capabilities, not user-editable identifiers. Keep them private and unchanged. jobId is an account-scoped conversion reference (maximum 200 characters at the REST bridge). Amounts of credits are integer counts, not currency values.

## Endpoint reference

| POST path | JSON request | Response and behavior |
| --- | --- | --- |
| account/identity | {} | accountLabel (authenticated account label). Used for the connection test. |
| account/credits | optional locale | totalCredits, reservedCredits, availableCredits (nonnegative integers), nextExpiry (timestamp or null). Read only. |
| statement/direct-upload-session | filename (1–255 chars), mediaType (application/pdf or text/csv), fileSizeBytes (positive integer), optional locale | sourceId, uploadUrl, expiresAt, maxBytes, storagePublicKey. Short-lived upload destination; no credit charge. |
| statement/upload-session | filename, mediaType, optional locale | uploadSessionId, browserUploadUrl, expiresAt, maxBytes. Browser handoff; no file sent in this request. |
| statement/complete-upload | uploadSessionId | sourceId, filename, mediaType, fileSizeBytes, expiresAt, after the browser upload completes. |
| statement/inspect | sourceId, optional locale | sourceId, documentKind, pageCount, transactionCountEstimate, accountCountEstimate, currency, openingBalanceDetected, closingBalanceDetected, strictBalanceFormatsPotentiallyAvailable, supportedExportProfiles, warnings. Unknown count/balance/currency values may be null. No conversion charge. |
| conversion/prepare | sourceId, exportProfile, optional locale | status=ready: quoteId, sourceId, exportProfile, requiredCredits, availableCredits, expiresAt, requiresExplicitConfirmation=true. Or status=insufficient_credits: sourceId, exportProfile, requiredCredits, availableCredits, requiresExplicitConfirmation=false. No conversion is started. |
| conversion/lookup | nativeConversionKey (64 lowercase hexadecimal characters) | status=not_found, starting_or_consumed (with jobId), or queued (jobId, creditsReserved, reused=true). Reads an existing account-bound claim; does not reserve credits. |
| conversion/start | quoteId, confirmedByUser=true, maximumCredits (approved positive integer, up to 1000000), nativeConversionKey (required by Zapier, 64 lowercase hexadecimal characters) | status=queued, jobId, creditsReserved; an existing native receipt may also carry reused. Other outcomes include payment_required (quoteId, requiredCredits, availableCredits) or reauthentication_required (reason). The server checks consent, quote validity, available credits and cap before starting. |
| conversion/status | jobId | jobId, status, progressPercent (0–100), message (nullable), exportReady (boolean), qualityStatus. Read only. |
| conversion/completed | {} | items array of recent validated native conversions. Each item includes id=jobId, jobId, status=completed, qualityStatus=validated, exportReady=true, filename, exportProfile, completedAt (ISO 8601 timestamp). Nullable metadata may be omitted by clients. Read only. |
| conversion/download | jobId | jobId, filename, mediaType, downloadUrl, expiresAt, qualityStatus (validated or review_required). The Zapier delivery action only accepts validated results. |

documentKind: bank_statement, credit_card_statement, payment_statement, csv_transactions, unsupported. The returned compatible export profiles are authoritative. Status values: queued, processing, completed, soft_fail, hard_fail, cancelled. Quality values: validated, review_required, failed, pending. Pending or review-required results must not be forwarded automatically.

### Direct binary upload and file download

The direct-upload-session endpoint returns a short-lived signed HTTPS storage URL and the storage public key. Send the original PDF/CSV bytes with PUT, Content-Type matching the file, apikey and Authorization: Bearer using the returned storagePublicKey, x-upsert:false. Do not send the user's OAuth token to storage. Do not follow redirects to unrelated hosts. Treat signed URLs as confidential; do not log or publish them. Only upload files the account holder is entitled to process.

The REST upload-session request validates sizes up to 100 MiB, but Zapier enforces a stricter 10 MiB native transfer limit for both incoming statements and hydrated exports. The connector accepts supported Zapier-hosted file references, checks file content and enforces the limit while streaming. Use the browser handoff for unsupported transfer sources or larger inputs, subject to product limits. On completion, download only from the signed HTTPS storage URL returned by conversion/download; GET, no OAuth credentials or unrelated redirect.

### Export profiles

Supported identifiers in this Zapier version (the inspection endpoint determines actual availability):
standard_bank, datev_skr03, datev_skr04, lexware, mt940, camt053_v8, quickbooks_qbo, quickbooks_online_csv, xero_csv, wave_csv, zoho_books_csv, exact_online, twinfield, yuki, e_boekhouden, holded, a3_bank, pennylane_fr, sage50_ciel_fr, cegid_loop_fr, fatture_in_cloud, teamsystem_contabilita_in_cloud, zucchetti_ago_infinity, passepartout_passcom_mexal.

## Recommended Zapier workflow

1. Connect the account via OAuth. Get Credit Balance reads account state without spending credits.
2. Convert Statement takes a PDF/CSV file reference, filename, export format, optional stable Request Reference, explicit account-holder credit authorization and maximum credits. The action performs lookup, secure upload, inspection, quote and confirmed start. It returns a job ID immediately; conversion is asynchronous.
3. New Validated Conversion polls the completed feed. Its stable id equals jobId; a previous job does not become a new event merely because the same document is uploaded again.
4. Get Validated Accounting File maps that jobId, checks completed/validated/exportReady, and supplies a Zapier file to the next storage or accounting action. File hydration rechecks the quality guard and obtains a fresh signed export URL.
5. Get Conversion Status reads a known job without starting another.

Native idempotency key construction for this connector:
`SHA256(JSON.stringify(["kontocsv-native-v1", SHA256(fileBytes), exportProfile, requestReference || ""]))`. Digests are lowercase hexadecimal strings. The optional Request Reference is a stable string of at most 256 characters. Same content, profile and reference reuse the existing claim even if the filename changes. Retry with the identical key; do not retry an uncertain start with a newly generated key. Intentionally distinct conversions require a deliberate distinct reference or document. A pending claim must be resolved rather than started again. Use an inactive test workflow with explicit credit approval and a synthetic statement for initial testing.

## Example requests and responses

Read the credit balance:
```http
POST /api/integrations/n8n/account/credits HTTP/1.1
Host: www.kontocsv.de
Authorization: Bearer <access_token>
Content-Type: application/json

{"locale":"en"}
```
```json
{"totalCredits":23,"reservedCredits":0,"availableCredits":23,"nextExpiry":null}
```

Check a job (replace the example reference):
```json
{"jobId":"sample-job"}
```
Example successful status:
```json
{"jobId":"sample-job","status":"completed","progressPercent":100,"message":null,"exportReady":true,"qualityStatus":"validated"}
```

## Error handling and security

- 400 INVALID_PARAMETERS: malformed JSON or invalid input.
- 401 AUTH_REQUIRED or other OAuth challenge: reconnect/refresh the authorized account when appropriate.
- 404 UNKNOWN_ACTION: unsupported operation.
- 413 PAYLOAD_TOO_LARGE: declared JSON request body over the 20,000 bound (oversized parsed input may also return 400). File bytes use the separate signed upload URL.
- 422 CREDIT_LIMIT_EXCEEDED (includes requiredCredits), INVALID_OR_EXPIRED_QUOTE, OPERATION_NOT_AVAILABLE: do not start a new conversion blindly. Check quote, consent, entitlement and document readiness.
- 502 UPSTREAM_INVALID_RESPONSE: invalid upstream result.
- 503 UPLOAD_NOT_CONFIGURED, NATIVE_CLAIM_UNAVAILABLE, COMPLETION_FEED_UNAVAILABLE: temporary unavailable operation. Retry bounded read requests; preserve the same conversion key for ambiguous start outcomes.
- Other upstream HTTP statuses may be preserved with a sanitized JSON error. A successful HTTP response can still contain an insufficient-credit or review-required state; inspect the response status fields.

No automatic credit purchase, card collection or financial transaction is exposed by the Zapier integration. The conversion consumes pre-existing service credits only after account-holder approval. Existing pricing, data protection and quality controls continue to apply. Use synthetic bank statements during evaluation. Never include a real bank credential, confidential customer file, access token or signed capability in a public example or support message.

Support: support@kontocsv.de. Homepage: https://www.kontocsv.de/.
