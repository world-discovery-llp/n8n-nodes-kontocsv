import type { IDataObject, IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription } from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

type JsonRecord=Record<string,unknown>;

export function parseKontoCsvMcpResponse(raw:JsonRecord):JsonRecord {
  if(raw.error) throw new Error(String((raw.error as JsonRecord).message||'KontoCSV request denied'));
  const result=(raw.result||{}) as JsonRecord;
  if(result.isError===true) {
    const content=Array.isArray(result.content)?result.content as JsonRecord[]:[];
    throw new Error(content.map(x=>String(x.text||'')).join(' ')||'KontoCSV tool rejected request');
  }
  let data:unknown=result.structuredContent;
  if(!data) {
    const items=Array.isArray(result.content)?result.content as JsonRecord[]:[];
    const text=items.find(x=>x.type==='text');
    if(text) data=JSON.parse(String(text.text));
  }
  if(!data || typeof data!=='object' || Array.isArray(data)) throw new Error('Invalid KontoCSV tool response');
  return data as JsonRecord;
}

const formatOptions=[
  {name:'Standard CSV / Excel-ready',value:'standard_bank'},
  {name:'DATEV SKR03',value:'datev_skr03'},
  {name:'DATEV SKR04',value:'datev_skr04'},
  {name:'Lexware',value:'lexware'},
  {name:'MT940',value:'mt940'},
  {name:'CAMT.053 v8',value:'camt053_v8'},
  {name:'QuickBooks Online CSV',value:'quickbooks_online_csv'},
  {name:'QuickBooks QBO',value:'quickbooks_qbo'},
  {name:'Xero CSV',value:'xero_csv'},
];

export class KontoCsv implements INodeType {
  description:INodeTypeDescription={
    displayName:'KontoCSV',
    name:'kontoCsv',
    icon:'file:kontocsv.svg',
    group:['transform'],
    version:1,
    description:'Turn bank statements into accounting-ready data using existing KontoCSV credits',
    defaults:{name:'KontoCSV'},
    inputs:[NodeConnectionTypes.Main],
    outputs:[NodeConnectionTypes.Main],
    credentials:[{name:'kontoCsvOAuth2Api',required:true}],
    properties:[
      {displayName:'Operation',name:'operation',type:'options',default:'create_browser_upload_session',options:[
        {name:'Create Browser Upload Link',value:'create_browser_upload_session',description:'Open KontoCSV to upload a file securely'},
        {name:'Complete Browser Upload',value:'complete_browser_upload',description:'Check secure upload and return a source reference'},
        {name:'Inspect Statement',value:'inspect_bank_statement',description:'Inspect without spending credits'},
        {name:'Prepare Conversion',value:'prepare_bank_statement_conversion',description:'Check available credits and get a quote'},
        {name:'Get Credit Balance',value:'get_credit_balance',description:'Read existing credits'},
        {name:'Start Confirmed Conversion',value:'convert_bank_statement_for_accounting',description:'Spend existing credits only after explicit confirmation'},
        {name:'Get Conversion Status',value:'get_conversion_status',description:'Read job quality and progress'},
        {name:'Get Export Download',value:'download_accounting_export',description:'Get short-lived URL for validated export'}
      ]},
      {displayName:'Filename',name:'filename',type:'string',default:'statement.pdf',
        displayOptions:{show:{operation:['create_browser_upload_session']}}},
      {displayName:'Media Type',name:'mediaType',type:'options',options:[
        {name:'PDF',value:'application/pdf'},{name:'CSV',value:'text/csv'}
      ],default:'application/pdf',displayOptions:{show:{operation:['create_browser_upload_session']}}},
      {displayName:'Locale',name:'locale',type:'options',default:'en',options:['de','en','fr','es','it','nl'].map(x=>({name:x.toUpperCase(),value:x})),
        displayOptions:{show:{operation:['create_browser_upload_session','inspect_bank_statement','prepare_bank_statement_conversion','get_credit_balance']}}},
      {displayName:'Upload Session ID',name:'uploadSessionId',type:'string',required:true,default:'',
        displayOptions:{show:{operation:['complete_browser_upload']}}},
      {displayName:'Source ID',name:'sourceId',type:'string',required:true,default:'',
        displayOptions:{show:{operation:['inspect_bank_statement','prepare_bank_statement_conversion']}}},
      {displayName:'Export Profile',name:'exportProfile',type:'options',default:'standard_bank',options:formatOptions,
        displayOptions:{show:{operation:['prepare_bank_statement_conversion']}}},
      {displayName:'Quote ID',name:'quoteId',type:'string',default:'',required:true,
        displayOptions:{show:{operation:['convert_bank_statement_for_accounting']}}},
      {displayName:'I Explicitly Authorize the Credit Charge',name:'confirmedByUser',type:'boolean',default:false,required:true,
        description:'Converting reserves and captures KontoCSV credits according to the job result. Do not enable this without account-holder authorization.',
        displayOptions:{show:{operation:['convert_bank_statement_for_accounting']}}},
      {displayName:'Job ID',name:'jobId',type:'string',default:'',required:true,
        displayOptions:{show:{operation:['get_conversion_status','download_accounting_export']}}},
    ]
  };

  async execute(this:IExecuteFunctions):Promise<INodeExecutionData[][]> {
    const rows=this.getInputData();
    const out:INodeExecutionData[]=[];
    for(let i=0;i<rows.length;i++){
      try {
        const name=this.getNodeParameter('operation',i) as string;
        const args:JsonRecord={};
        switch(name){
          case 'create_browser_upload_session':
            args.filename=this.getNodeParameter('filename',i);
            args.mediaType=this.getNodeParameter('mediaType',i);
            args.locale=this.getNodeParameter('locale',i);
            break;
          case 'complete_browser_upload':
            args.uploadSessionId=this.getNodeParameter('uploadSessionId',i);
            break;
          case 'inspect_bank_statement':
            args.sourceId=this.getNodeParameter('sourceId',i);
            args.locale=this.getNodeParameter('locale',i);
            break;
          case 'prepare_bank_statement_conversion':
            args.sourceId=this.getNodeParameter('sourceId',i);
            args.exportProfile=this.getNodeParameter('exportProfile',i);
            args.locale=this.getNodeParameter('locale',i);
            break;
          case 'get_credit_balance':
            args.locale=this.getNodeParameter('locale',i);
            break;
          case 'convert_bank_statement_for_accounting':
            if(this.getNodeParameter('confirmedByUser',i)!==true) throw new Error('Explicit credit-charge confirmation is required.');
            args.quoteId=this.getNodeParameter('quoteId',i);
            args.confirmedByUser=true;
            break;
          case 'get_conversion_status':
          case 'download_accounting_export':
            args.jobId=this.getNodeParameter('jobId',i);
            break;
          default: throw new Error('Unsupported KontoCSV operation');
        }
        const response=await this.helpers.httpRequestWithAuthentication.call(this,'kontoCsvOAuth2Api',{
          url:'https://www.kontocsv.de/api/mcp/claude',method:'POST',
          headers:{'Content-Type':'application/json','Accept':'application/json'},
          body:{jsonrpc:'2.0',id:i+1,method:'tools/call',params:{name,arguments:args}},
          json:true,
        }) as JsonRecord;
        out.push({json:parseKontoCsvMcpResponse(response) as IDataObject,pairedItem:{item:i}});
      } catch(error){
        if(this.continueOnFail()) out.push({json:{error:(error as Error).message},pairedItem:{item:i}});
        else throw new NodeOperationError(this.getNode(),error as Error,{itemIndex:i});
      }
    }
    return [out];
  }
}
