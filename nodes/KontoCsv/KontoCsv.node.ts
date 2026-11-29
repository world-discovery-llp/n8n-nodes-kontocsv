import type {
  IDataObject,
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const paths: Record<string, string> = {
  create_browser_upload_session: 'statement/upload-session',
  complete_browser_upload: 'statement/complete-upload',
  inspect_bank_statement: 'statement/inspect',
  get_credit_balance: 'account/credits',
  prepare_bank_statement_conversion: 'conversion/prepare',
  convert_bank_statement_for_accounting: 'conversion/start',
  get_conversion_status: 'conversion/status',
  download_accounting_export: 'conversion/download',
};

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
    description: 'Convert bank statements into accounting-ready exports with existing credits',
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
            name: 'Get Conversion Status',
            value: 'get_conversion_status',
            description: 'Read conversion progress and status',
            action: 'Get the accounting conversion status',
          },
          {
            name: 'Get Export Download',
            value: 'download_accounting_export',
            description: 'Get a guarded short-lived download URL',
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
        ],
        default: 'create_browser_upload_session',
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
        default: '',
        required: true,
        displayOptions: { show: { operation: ['complete_browser_upload'] } },
      },
      {
        displayName: 'Source ID',
        name: 'sourceId',
        type: 'string',
        default: '',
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
        displayOptions: { show: { operation: ['prepare_bank_statement_conversion'] } },
      },
      {
        displayName: 'Quote ID',
        name: 'quoteId',
        type: 'string',
        default: '',
        required: true,
        displayOptions: { show: { operation: ['convert_bank_statement_for_accounting'] } },
      },
      {
        displayName: 'Confirm Credit Charge',
        name: 'confirmedByUser',
        type: 'boolean',
        noDataExpression: true,
        default: false,
        required: true,
        description: 'Whether the account holder explicitly approved spending existing KontoCSV credits for this conversion. Never delegate this decision to an AI expression.',
        displayOptions: { show: { operation: ['convert_bank_statement_for_accounting'] } },
      },
      {
        displayName: 'Job ID',
        name: 'jobId',
        type: 'string',
        default: '',
        required: true,
        displayOptions: {
          show: { operation: ['get_conversion_status', 'download_accounting_export'] },
        },
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const input = this.getInputData();
    const output: INodeExecutionData[] = [];

    for (let i = 0; i < input.length; i++) {
      try {
        const operation = this.getNodeParameter('operation', i) as string;
        const path = Object.hasOwn(paths, operation) ? paths[operation] : undefined;
        if (!path) throw new NodeOperationError(this.getNode(), 'Unsupported KontoCSV operation', { itemIndex: i });

        const body: IDataObject = {};
        switch (operation) {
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
            body.confirmedByUser = true;
            break;
          case 'get_conversion_status':
          case 'download_accounting_export':
            body.jobId = this.getNodeParameter('jobId', i) as string;
            break;
        }

        const response = await this.helpers.httpRequestWithAuthentication.call(this, 'kontoCsvOAuth2Api', {
          url: `https://www.kontocsv.de/api/integrations/n8n/${path}`,
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body,
          json: true,
        }) as IDataObject;
        if (!response || typeof response !== 'object' || Array.isArray(response)) {
          throw new NodeOperationError(this.getNode(), 'Invalid KontoCSV response', { itemIndex: i });
        }
        output.push({ json: response, pairedItem: { item: i } });
      } catch (error) {
        if (this.continueOnFail()) {
          output.push({
            json: { error: error instanceof Error ? error.message : 'Unknown error' },
            pairedItem: { item: i },
          });
        } else {
          throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
        }
      }
    }
    return [output];
  }
}
