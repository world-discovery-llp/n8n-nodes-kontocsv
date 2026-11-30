import type {
  IDataObject,
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
  INode,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError, sleepUnlessExecutionCancelled } from 'n8n-workflow';

const paths: Record<string, string> = {
  convert_statement: 'statement/direct-upload-session',
  upload_statement: 'statement/direct-upload-session',
  create_browser_upload_session: 'statement/upload-session',
  complete_browser_upload: 'statement/complete-upload',
  inspect_bank_statement: 'statement/inspect',
  get_credit_balance: 'account/credits',
  prepare_bank_statement_conversion: 'conversion/prepare',
  convert_bank_statement_for_accounting: 'conversion/start',
  get_conversion_status: 'conversion/status',
  download_accounting_export: 'conversion/download',
  download_export_file: 'conversion/download',
};

const maxTransferBytes = 100 * 1024 * 1024;

// Signed storage destinations only come from an authenticated KontoCSV response.
// Never send the KontoCSV OAuth bearer token or follow a redirect to storage.
function signedStorageUrl(node: INode, value: unknown, operation: 'upload' | 'download'): string {
  if (typeof value !== 'string') throw new NodeOperationError(node, 'Invalid secure storage URL');
  let url: URL;
  try { url = new URL(value); } catch { throw new NodeOperationError(node, 'Invalid secure storage URL'); }
  const expectedPath = operation === 'upload'
    ? '/storage/v1/object/upload/sign/'
    : '/storage/v1/object/sign/';
  if (
    url.protocol !== 'https:' || url.username || url.password ||
    (url.port && url.port !== '443') ||
    !/^[a-z0-9-]+\.supabase\.co$/i.test(url.hostname) ||
    !url.pathname.startsWith(expectedPath) ||
    !url.searchParams.get('token')
  ) throw new NodeOperationError(node, 'Invalid secure storage destination');
  return url.toString();
}

const exportProfiles = [
  { name: 'CAMT.053 V8', value: 'camt053_v8' },
  { name: 'DATEV SKR03', value: 'datev_skr03' },
  { name: 'DATEV SKR04', value: 'datev_skr04' },
  { name: 'Lexware', value: 'lexware' },
  { name: 'MT940', value: 'mt940' },
  { name: 'QuickBooks Online CSV', value: 'quickbooks_online_csv' },
  { name: 'QuickBooks QBO', value: 'quickbooks_qbo' },
  { name: 'Standard CSV / Excel-Ready', value: 'standard_bank' },
  { name: 'Xero CSV', value: 'xero_csv' },
  { name: 'Wave CSV', value: 'wave_csv' },
  { name: 'Zoho Books CSV', value: 'zoho_books_csv' },
  { name: 'Exact Online', value: 'exact_online' },
  { name: 'Twinfield', value: 'twinfield' },
  { name: 'Yuki', value: 'yuki' },
  { name: 'E-Boekhouden', value: 'e_boekhouden' },
  { name: 'Holded', value: 'holded' },
  { name: 'A3 Bank', value: 'a3_bank' },
  { name: 'Pennylane', value: 'pennylane_fr' },
  { name: 'Sage 50 / Ciel', value: 'sage50_ciel_fr' },
  { name: 'Cegid Loop', value: 'cegid_loop_fr' },
  { name: 'Fatture in Cloud', value: 'fatture_in_cloud' },
  { name: 'TeamSystem Contabilità in Cloud', value: 'teamsystem_contabilita_in_cloud' },
  { name: 'Zucchetti AGO Infinity', value: 'zucchetti_ago_infinity' },
  { name: 'Passepartout Passcom / Mexal', value: 'passepartout_passcom_mexal' },
];

export class KontoCsv implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'KontoCSV',
    name: 'kontoCsv',
    icon: { light: 'file:kontocsv.svg', dark: 'file:kontocsv.svg' },
    group: ['transform'],
    version: 1,
    description: 'Convert a PDF or CSV bank statement to an accounting file in one step',
    defaults: { name: 'KontoCSV' },
    subtitle: '={{$parameter["operation"]}}',
    usableAsTool: true,
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'kontoCsvOAuth2Api', required: true }],
    properties: [
      {
        displayName: 'Resource',
        name: 'resource',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'Account', value: 'account' },
          { name: 'Conversion', value: 'conversion' },
          { name: 'Statement', value: 'statement' },
        ],
        default: 'statement',
      },
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['account'] } },
        options: [
          {
            name: 'Get Credit Balance',
            value: 'get_credit_balance',
            description: 'Check existing and available credits',
            action: 'Get the account credit balance',
          },
        ],
        default: 'get_credit_balance',
      },
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['conversion'] } },
        options: [
          {
            name: 'Download Export File',
            value: 'download_export_file',
            description: 'Return the validated export as binary data for the next workflow node',
            action: 'Download an accounting export file',
          },
          {
            name: 'Get Conversion Status',
            value: 'get_conversion_status',
            description: 'Read conversion progress and status',
            action: 'Get the accounting conversion status',
          },
          {
            name: 'Get Export Download',
            value: 'download_accounting_export',
            description: 'Get a short-lived URL for a manual or AI-agent handoff',
            action: 'Get a validated accounting export download',
          },
          {
            name: 'Prepare',
            value: 'prepare_bank_statement_conversion',
            description: 'Quote credits needed without charging them',
            action: 'Prepare an accounting conversion quote',
          },
          {
            name: 'Start Confirmed Conversion',
            value: 'convert_bank_statement_for_accounting',
            description: 'Spend credits only after an explicit confirmation',
            action: 'Start an explicitly authorized conversion',
          },
        ],
        default: 'prepare_bank_statement_conversion',
      },
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['statement'] } },
        options: [
          {
            name: 'Complete Browser Upload',
            value: 'complete_browser_upload',
            description: 'Complete a secure customer upload',
            action: 'Complete a secure browser upload',
          },
          {
            name: 'Convert',
            value: 'convert_statement',
            description: 'Convert a PDF or CSV bank statement into a validated accounting file in one step',
            action: 'Convert a bank statement',
          },
          {
            name: 'Create Browser Upload Link',
            value: 'create_browser_upload_session',
            description: 'Generate a secure upload session',
            action: 'Create a secure browser upload link',
          },
          {
            name: 'Inspect',
            value: 'inspect_bank_statement',
            description: 'Inspect a statement without using credits',
            action: 'Inspect a bank statement',
          },
          {
            name: 'Upload',
            value: 'upload_statement',
            description: 'Upload a PDF or CSV file received from a previous workflow node (up to 100 MiB)',
            action: 'Upload a statement from workflow binary data',
          },
        ],
        default: 'convert_statement',
      },
      {
        displayName: 'Input Binary Field',
        name: 'binaryPropertyName',
        type: 'string',
        default: 'data',
        required: true,
        description: 'Name of the binary property containing the PDF or CSV from the previous node',
        displayOptions: { show: { operation: ['upload_statement', 'convert_statement'] } },
      },
      {
        displayName: 'Output Binary Field',
        name: 'outputBinaryPropertyName',
        type: 'string',
        default: 'data',
        required: true,
        description: 'Name of the binary property for the resulting accounting file',
        displayOptions: { show: { operation: ['download_export_file'] } },
      },
      {
        displayName: 'Filename',
        name: 'filename',
        type: 'string',
        default: 'statement.pdf',
        displayOptions: { show: { operation: ['create_browser_upload_session'] } },
      },
      {
        displayName: 'Media Type',
        name: 'mediaType',
        type: 'options',
        options: [
          { name: 'CSV', value: 'text/csv' },
          { name: 'PDF', value: 'application/pdf' },
        ],
        default: 'application/pdf',
        displayOptions: { show: { operation: ['create_browser_upload_session'] } },
      },
      {
        displayName: 'Locale',
        name: 'locale',
        type: 'options',
        default: 'en',
        options: ['DE', 'EN', 'ES', 'FR', 'IT', 'NL'].map((name) => ({
          name,
          value: name.toLowerCase(),
        })),
        displayOptions: {
          show: {
            operation: [
              'upload_statement',
              'create_browser_upload_session',
              'inspect_bank_statement',
              'prepare_bank_statement_conversion',
              'get_credit_balance',
            ],
          },
        },
      },
      {
        displayName: 'Upload Session ID',
        name: 'uploadSessionId',
        type: 'string',
        default: '={{ $json.uploadSessionId }}',
        description: 'Automatically mapped from the previous node; override only when resuming an existing operation',
        required: true,
        displayOptions: { show: { operation: ['complete_browser_upload'] } },
      },
      {
        displayName: 'Source ID',
        name: 'sourceId',
        type: 'string',
        default: '={{ $json.sourceId }}',
        description: 'Automatically mapped from the previous node; override only when resuming an existing operation',
        required: true,
        displayOptions: {
          show: { operation: ['inspect_bank_statement', 'prepare_bank_statement_conversion'] },
        },
      },
      {
        displayName: 'Export Profile',
        name: 'exportProfile',
        type: 'options',
        default: 'standard_bank',
        options: exportProfiles,
        displayOptions: { show: { operation: ['prepare_bank_statement_conversion', 'convert_statement'] } },
      },
      {
        displayName: 'Quote ID',
        name: 'quoteId',
        type: 'string',
        default: '={{ $json.quoteId }}',
        description: 'Automatically mapped from the previous node; override only when resuming an existing operation',
        required: true,
        displayOptions: { show: { operation: ['convert_bank_statement_for_accounting'] } },
      },
      {
        displayName: 'Maximum Credits per File',
        name: 'maximumCredits',
        type: 'number',
        default: 1,
        typeOptions: { minValue: 1, maxValue: 1000000, numberPrecision: 0 },
        noDataExpression: true,
        description: 'Owner-approved spending limit per statement. KontoCSV checks this against the signed quote before reserving credits.',
        displayOptions: { show: { operation: ['convert_bank_statement_for_accounting', 'convert_statement'] } },
      },
      {
        displayName: 'Confirm Credit Charge',
        name: 'confirmedByUser',
        type: 'boolean',
        noDataExpression: true,
        default: false,
        required: true,
        description: 'Whether the account holder explicitly approved spending existing KontoCSV credits for this conversion. Never delegate this decision to an AI expression.',
        displayOptions: { show: { operation: ['convert_bank_statement_for_accounting', 'convert_statement'] } },
      },
      {
        displayName: 'Options',
        name: 'options',
        type: 'collection',
        placeholder: 'Add Option',
        default: {},
        displayOptions: { show: { operation: ['convert_statement'] } },
        options: [
          { displayName: 'Locale', name: 'locale', type: 'options', default: 'en', options: ['DE', 'EN', 'ES', 'FR', 'IT', 'NL'].map(name => ({ name, value: name.toLowerCase() })) },
          { displayName: 'Output Binary Field', name: 'outputBinaryPropertyName', type: 'string', default: 'data', description: 'Name of the binary property containing the finished accounting file' },
        ],
      },
      {
        displayName: 'Job ID',
        name: 'jobId',
        type: 'string',
        default: '={{ $json.jobId }}',
        description: 'Automatically mapped from the previous node; override only when resuming an existing operation',
        required: true,
        displayOptions: {
          show: { operation: ['get_conversion_status', 'download_accounting_export', 'download_export_file'] },
        },
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const input = this.getInputData();
    const output: INodeExecutionData[] = [];

    for (let i = 0; i < input.length; i++) {
      let compound = false;
      let startAttempted = false;
      let jobId: string | undefined;
      try {
        const operation = this.getNodeParameter('operation', i) as string;
        compound = operation === 'convert_statement';
        const path = Object.hasOwn(paths, operation) ? paths[operation] : undefined;
        if (!path) throw new NodeOperationError(this.getNode(), 'Unsupported KontoCSV operation', { itemIndex: i });

        const request = async (endpoint: string, payload: IDataObject): Promise<IDataObject> => {
          const result = await this.helpers.httpRequestWithAuthentication.call(this, 'kontoCsvOAuth2Api', {
            url: `https://www.kontocsv.de/api/integrations/n8n/${endpoint}`,
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: payload,
            json: true,
            timeout: 60_000,
          }) as IDataObject;
          if (!result || typeof result !== 'object' || Array.isArray(result)) {
            throw new NodeOperationError(this.getNode(), 'Invalid KontoCSV response', { itemIndex: i });
          }
          return result;
        };
        const compoundOptions = compound ? (this.getNodeParameter('options', i, {}) || {}) as IDataObject : {};
        const signal = compound ? this.getExecutionCancelSignal?.() : undefined;
        const checkCancelled = () => {
          if (signal?.aborted) throw new NodeOperationError(this.getNode(), 'Execution cancelled', { itemIndex: i });
        };
        let approvedCredits = 0;
        if (compound) {
          if (this.getNodeParameter('confirmedByUser', i) !== true) {
            throw new NodeOperationError(this.getNode(), 'Authorize the credit charge before converting a file', { itemIndex: i });
          }
          approvedCredits = this.getNodeParameter('maximumCredits', i) as number;
          if (!Number.isSafeInteger(approvedCredits) || approvedCredits < 1 || approvedCredits > 1000000) {
            throw new NodeOperationError(this.getNode(), 'Set a positive maximum credit budget per file', { itemIndex: i });
          }
          if (this.getNode().retryOnFail) {
            throw new NodeOperationError(this.getNode(), 'Disable Retry On Fail for this paid action. Resume an existing job instead of starting another conversion.', { itemIndex: i });
          }
          if (compoundOptions.outputBinaryPropertyName !== undefined && (typeof compoundOptions.outputBinaryPropertyName !== 'string' || !compoundOptions.outputBinaryPropertyName || ['__proto__', 'constructor', 'prototype'].includes(compoundOptions.outputBinaryPropertyName))) {
            throw new NodeOperationError(this.getNode(), 'Invalid output binary field', { itemIndex: i });
          }
          checkCancelled();
        }
        const body: IDataObject = {};
        let uploadBytes: Buffer | undefined;
        let uploadFilename = '';
        let uploadMediaType = '';
        switch (operation) {
          case 'convert_statement':
          case 'upload_statement': {
            const field = this.getNodeParameter('binaryPropertyName', i) as string;
            const file = this.helpers.assertBinaryData(i, field);
            const filename = file.fileName?.split(/[\\\\/]/).pop() || '';
            const lower = filename.toLowerCase();
            uploadMediaType = lower.endsWith('.pdf') ? 'application/pdf' : lower.endsWith('.csv') ? 'text/csv' : '';
            if (!uploadMediaType || filename.length > 255) {
              throw new NodeOperationError(this.getNode(), 'Choose a PDF or CSV binary file with a valid filename', { itemIndex: i });
            }
            if (file.id) {
              const metadata = await this.helpers.getBinaryMetadata(file.id);
              if (metadata.fileSize > maxTransferBytes) throw new NodeOperationError(this.getNode(), 'File exceeds the 100 MiB native transfer limit', { itemIndex: i });
            } else if (file.data.length > Math.ceil(maxTransferBytes / 3) * 4 + 4) {
              throw new NodeOperationError(this.getNode(), 'File exceeds the 100 MiB native transfer limit', { itemIndex: i });
            }
            uploadBytes = await this.helpers.getBinaryDataBuffer(i, field);
            if (!uploadBytes.length || uploadBytes.length > maxTransferBytes) {
              throw new NodeOperationError(this.getNode(), 'Choose a non-empty file up to 100 MiB', { itemIndex: i });
            }
            uploadFilename = filename;
            body.filename = filename;
            body.mediaType = uploadMediaType;
            body.fileSizeBytes = uploadBytes.length;
            body.locale = compound ? (typeof compoundOptions.locale === 'string' ? compoundOptions.locale : 'en') : this.getNodeParameter('locale', i) as string;
            break;
          }
          case 'create_browser_upload_session':
            body.filename = this.getNodeParameter('filename', i) as string;
            body.mediaType = this.getNodeParameter('mediaType', i) as string;
            body.locale = this.getNodeParameter('locale', i) as string;
            break;
          case 'complete_browser_upload':
            body.uploadSessionId = this.getNodeParameter('uploadSessionId', i) as string;
            break;
          case 'inspect_bank_statement':
            body.sourceId = this.getNodeParameter('sourceId', i) as string;
            body.locale = this.getNodeParameter('locale', i) as string;
            break;
          case 'prepare_bank_statement_conversion':
            body.sourceId = this.getNodeParameter('sourceId', i) as string;
            body.exportProfile = this.getNodeParameter('exportProfile', i) as string;
            body.locale = this.getNodeParameter('locale', i) as string;
            break;
          case 'get_credit_balance':
            body.locale = this.getNodeParameter('locale', i) as string;
            break;
          case 'convert_bank_statement_for_accounting':
            if (this.getNodeParameter('confirmedByUser', i) !== true) {
              throw new NodeOperationError(this.getNode(), 'Account-holder credit-charge confirmation is required', { itemIndex: i });
            }
            body.quoteId = this.getNodeParameter('quoteId', i) as string;
            const maximumCredits = this.getNodeParameter('maximumCredits', i) as number;
            if (!Number.isSafeInteger(maximumCredits) || maximumCredits < 1 || maximumCredits > 1000000) {
              throw new NodeOperationError(this.getNode(), 'Set a positive maximum credit budget per file', { itemIndex: i });
            }
            body.maximumCredits = maximumCredits;
            body.confirmedByUser = true;
            break;
          case 'get_conversion_status':
          case 'download_accounting_export':
          case 'download_export_file':
            body.jobId = this.getNodeParameter('jobId', i) as string;
            break;
        }

        let response = await request(path, body);
        let creditsReserved: number | undefined;
        if (operation === 'upload_statement' || compound) {
          const url = signedStorageUrl(this.getNode(), response.uploadUrl, 'upload');
          const publicKey = response.storagePublicKey;
          if (typeof publicKey !== 'string' || !publicKey || typeof response.sourceId !== 'string' || !uploadBytes) {
            throw new NodeOperationError(this.getNode(), 'Invalid secure upload session', { itemIndex: i });
          }
          try {
            await this.helpers.httpRequest({
              url,
              method: 'PUT',
              headers: {
                'Content-Type': uploadMediaType,
                apikey: publicKey,
                Authorization: 'Bearer ' + publicKey,
                'x-upsert': 'false',
                'cache-control': 'max-age=3600',
              },
              body: uploadBytes,
              disableFollowRedirect: true,
              timeout: 120_000,
            });
          } catch {
            throw new NodeOperationError(this.getNode(), 'Secure file upload failed; no credits were charged', { itemIndex: i });
          }
          if (!compound) {
            output.push({ json: {
              sourceId: response.sourceId, filename: uploadFilename, mediaType: uploadMediaType,
              fileSizeBytes: uploadBytes.length, expiresAt: response.expiresAt,
            }, pairedItem: { item: i } });
            continue;
          }
          checkCancelled();
          const inspected = await request('statement/inspect', { sourceId: response.sourceId, locale: body.locale });
          if (typeof inspected.sourceId !== 'string' || !inspected.sourceId) {
            throw new NodeOperationError(this.getNode(), 'Statement could not be inspected', { itemIndex: i });
          }
          checkCancelled();
          const exportProfile = this.getNodeParameter('exportProfile', i) as string;
          const quote = await request('conversion/prepare', { sourceId: inspected.sourceId, exportProfile, locale: body.locale });
          const required = quote.requiredCredits;
          if (quote.status !== 'ready' || typeof quote.quoteId !== 'string' || !quote.quoteId ||
              quote.exportProfile !== exportProfile || typeof required !== 'number' || !Number.isSafeInteger(required) || required < 1 ||
              typeof quote.availableCredits !== 'number' || quote.availableCredits < required) {
            throw new NodeOperationError(this.getNode(), 'Conversion unavailable: check the document, export format and available credits. No conversion was started.', { itemIndex: i });
          }
          if (required > approvedCredits) {
            throw new NodeOperationError(this.getNode(), `This statement needs ${required} credits, above your limit of ${approvedCredits}. No conversion was started.`, { itemIndex: i });
          }
          checkCancelled();
          startAttempted = true;
          // Exactly one paid start. Never issue a new quote after a lost response.
          const receipt = await request('conversion/start', { quoteId: quote.quoteId, maximumCredits: approvedCredits, confirmedByUser: true });
          if (receipt.status === 'payment_required') {
            startAttempted = false;
            throw new NodeOperationError(this.getNode(), 'Insufficient credits. No conversion was started.', { itemIndex: i });
          }
          if (typeof receipt.jobId === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(receipt.jobId)) jobId = receipt.jobId;
          if (receipt.status !== 'queued' || !jobId || receipt.creditsReserved !== required) {
            throw new NodeOperationError(this.getNode(), 'Unexpected conversion receipt', { itemIndex: i });
          }
          creditsReserved = required;
          const deadline = Date.now() + 300_000;
          let validated = false;
          // Immediate first status check, then bounded polling. No new paid start.
          for (let poll = 0; poll < 60 && Date.now() < deadline; poll++) {
            checkCancelled();
            const status = await request('conversion/status', { jobId });
            if (status.jobId !== jobId) throw new NodeOperationError(this.getNode(), 'Conversion status identity mismatch', { itemIndex: i });
            if (status.status === 'completed' && status.exportReady === true && status.qualityStatus === 'validated') {
              validated = true;
              break;
            }
            if (status.status !== 'queued' && status.status !== 'processing') {
              throw new NodeOperationError(this.getNode(), 'Conversion requires review or did not complete successfully. No accounting file was forwarded.', { itemIndex: i });
            }
            const delay = Math.min(5000, Math.max(0, deadline - Date.now()));
            if (delay === 0) break;
            checkCancelled();
            await sleepUnlessExecutionCancelled(this, delay);
          }
          if (!validated) throw new NodeOperationError(this.getNode(), 'Conversion is still processing after the wait limit', { itemIndex: i });
          checkCancelled();
          response = await request('conversion/download', { jobId });
          if (response.jobId !== jobId) throw new NodeOperationError(this.getNode(), 'Export identity mismatch', { itemIndex: i });
        }
        if (operation === 'download_export_file' || compound) {
          // A soft-fail export must go through manual review rather than a
          // downstream unattended accounting import.
          if (response.qualityStatus !== 'validated') {
            throw new NodeOperationError(this.getNode(), 'Export requires review; use Get Export Download for manual review', { itemIndex: i });
          }
          const url = signedStorageUrl(this.getNode(), response.downloadUrl, 'download');
          const filename = response.filename;
          const mediaType = response.mediaType;
          if (typeof filename !== 'string' || !filename || /[\\/]/.test(filename) || typeof mediaType !== 'string') {
            throw new NodeOperationError(this.getNode(), 'Invalid export metadata', { itemIndex: i });
          }
          const field = compound ? (typeof compoundOptions.outputBinaryPropertyName === 'string' ? compoundOptions.outputBinaryPropertyName : 'data') : this.getNodeParameter('outputBinaryPropertyName', i) as string;
          if (!field || ['__proto__', 'constructor', 'prototype'].includes(field)) {
            throw new NodeOperationError(this.getNode(), 'Invalid output binary field', { itemIndex: i });
          }
          let bytes: Buffer;
          try {
            const downloaded = await this.helpers.httpRequest({ url, method: 'GET', encoding: 'arraybuffer', disableFollowRedirect: true, timeout: 120_000 });
            if (!Buffer.isBuffer(downloaded) && !(downloaded instanceof ArrayBuffer)) throw new NodeOperationError(this.getNode(), 'Invalid response body', { itemIndex: i });
            bytes = Buffer.isBuffer(downloaded) ? downloaded : Buffer.from(downloaded);
            if (!bytes.length || bytes.length > maxTransferBytes) throw new NodeOperationError(this.getNode(), 'Export size invalid', { itemIndex: i });
          } catch {
            throw new NodeOperationError(this.getNode(), 'Secure export file download failed', { itemIndex: i });
          }
          output.push({ json: {
            jobId: response.jobId, filename, mediaType, qualityStatus: response.qualityStatus,
            fileSizeBytes: bytes.length,
            ...(compound ? { status: 'completed', creditsReserved } : {}),
          }, binary: { [field]: await this.helpers.prepareBinaryData(bytes, filename, mediaType) }, pairedItem: { item: i } });
        } else {
          output.push({ json: response, pairedItem: { item: i } });
        }
      } catch (error) {
        // Never leak a signed quote/storage URL in an error; after a paid start,
        // always preserve the job reference so the operator can resume safely.
        const safeError = compound && startAttempted
          ? new NodeOperationError(this.getNode(), jobId
            ? `Conversion job ${jobId}: no validated file returned. Check its status or download the existing export; do not rerun this paid action.`
            : 'Conversion start could not be confirmed. Check your KontoCSV jobs before retrying; do not start a second conversion blindly.', { itemIndex: i })
          : compound && !(error instanceof NodeOperationError)
            ? new NodeOperationError(this.getNode(), 'KontoCSV preflight failed. No conversion was started.', { itemIndex: i })
            : error;
        if (this.continueOnFail()) {
          output.push({
            json: { error: safeError instanceof Error ? safeError.message : 'Unknown error', ...(jobId ? { jobId } : {}) },
            pairedItem: { item: i },
          });
        } else {
          throw new NodeOperationError(this.getNode(), safeError as Error, { itemIndex: i });
        }
      }
    }
    return [output];
  }
}
