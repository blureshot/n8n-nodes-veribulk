import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const BASE_URL = 'https://veribulk.com';

export function parseEmails(value: string): string[] {
	return value
		.split(/[\n,;\s]+/)
		.map((email) => email.trim())
		.filter(Boolean);
}

export function parseCsv(text: string): IDataObject[] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const char = text[i];
		if (quoted) {
			if (char === '"' && text[i + 1] === '"') {
				field += '"';
				i++;
			} else if (char === '"') {
				quoted = false;
			} else {
				field += char;
			}
		} else if (char === '"') {
			quoted = true;
		} else if (char === ',') {
			row.push(field);
			field = '';
		} else if (char === '\n' || char === '\r') {
			if (char === '\r' && text[i + 1] === '\n') i++;
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
		} else {
			field += char;
		}
	}
	if (field !== '' || row.length) {
		row.push(field);
		rows.push(row);
	}
	const [header, ...data] = rows.filter((r) => r.length > 1 || r[0] !== '');
	if (!header) return [];
	return data.map((values) => {
		const record: IDataObject = {};
		header.forEach((key, index) => {
			record[key] = values[index] ?? '';
		});
		return record;
	});
}

const filterOptions = [
	{ name: 'All', value: 'all', description: 'Every address' },
	{ name: 'Catch-All', value: 'catch_all', description: 'Domains that accept any address' },
	{ name: 'Invalid', value: 'invalid', description: 'Invalid and disposable addresses' },
	{ name: 'Partial', value: 'partial', description: 'Rows processed so far, while the job runs' },
	{ name: 'Safe', value: 'safe', description: 'Valid, not a role account, not disposable' },
	{ name: 'Unknown', value: 'unknown', description: 'Inconclusive results (refunded)' },
	{ name: 'Valid', value: 'valid', description: 'Status valid' },
];

export class VeriBulk implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'VeriBulk',
		name: 'veriBulk',
		icon: { light: 'file:../../icons/veribulk.svg', dark: 'file:../../icons/veribulk.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Verify email addresses and clean lists with VeriBulk',
		defaults: { name: 'VeriBulk' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'veriBulkApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Account', value: 'account' },
					{ name: 'Bulk Job', value: 'bulkJob' },
					{ name: 'Email', value: 'email' },
				],
				default: 'email',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['email'] } },
				options: [
					{
						name: 'Verify',
						value: 'verify',
						action: 'Verify an email address',
						description: 'Run syntax, DNS, MX, disposable, role and mailbox checks on one address',
					},
				],
				default: 'verify',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['bulkJob'] } },
				options: [
					{
						name: 'Create',
						value: 'create',
						action: 'Create a bulk verification job',
						description: 'Start a background job for a list of addresses',
					},
					{
						name: 'Download Results',
						value: 'download',
						action: 'Download bulk job results',
						description: 'Get the results CSV, filtered by status',
					},
					{
						name: 'Get',
						value: 'get',
						action: 'Get a bulk job',
						description: 'Get progress, counts and status of a job',
					},
				],
				default: 'create',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['account'] } },
				options: [
					{
						name: 'Get',
						value: 'get',
						action: 'Get account details',
						description: 'Get credit balance, bulk job count and webhook URL',
					},
				],
				default: 'get',
			},
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				placeholder: 'name@email.com',
				required: true,
				default: '',
				description: 'Address to verify. Results with status unknown are not charged.',
				displayOptions: { show: { resource: ['email'], operation: ['verify'] } },
			},
			{
				displayName: 'Email Addresses',
				name: 'emails',
				type: 'string',
				typeOptions: { rows: 4 },
				required: true,
				default: '',
				description:
					'Addresses separated by new lines, commas, semicolons or spaces. Duplicates are removed before credits are reserved.',
				displayOptions: { show: { resource: ['bulkJob'], operation: ['create'] } },
			},
			{
				displayName: 'Job Name',
				name: 'jobName',
				type: 'string',
				default: '',
				description: 'Optional label shown in the VeriBulk dashboard',
				displayOptions: { show: { resource: ['bulkJob'], operation: ['create'] } },
			},
			{
				displayName: 'Job ID',
				name: 'jobId',
				type: 'string',
				required: true,
				default: '',
				description: 'ID returned by the Create operation',
				displayOptions: { show: { resource: ['bulkJob'], operation: ['get', 'download'] } },
			},
			{
				displayName: 'Filter',
				name: 'filter',
				type: 'options',
				options: filterOptions,
				default: 'all',
				displayOptions: { show: { resource: ['bulkJob'], operation: ['download'] } },
			},
			{
				displayName: 'Output',
				name: 'outputFormat',
				type: 'options',
				options: [
					{ name: 'One Item per Row', value: 'rows', description: 'Parse the CSV into items' },
					{ name: 'Binary CSV File', value: 'binary', description: 'Return the CSV as a file' },
				],
				default: 'rows',
				displayOptions: { show: { resource: ['bulkJob'], operation: ['download'] } },
			},
			{
				displayName: 'Put Output File in Field',
				name: 'binaryPropertyName',
				type: 'string',
				default: 'data',
				hint: 'The name of the output binary field to put the file in',
				displayOptions: {
					show: { resource: ['bulkJob'], operation: ['download'], outputFormat: ['binary'] },
				},
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const output: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const resource = this.getNodeParameter('resource', itemIndex) as string;
				const operation = this.getNodeParameter('operation', itemIndex) as string;
				const options: IHttpRequestOptions = {
					baseURL: BASE_URL,
					url: '',
					method: 'GET',
					json: true,
				};

				if (resource === 'email' && operation === 'verify') {
					const email = (this.getNodeParameter('email', itemIndex) as string).trim();
					if (!email) {
						throw new NodeOperationError(this.getNode(), 'Email is required.', { itemIndex });
					}
					options.method = 'POST';
					options.url = '/v1/verify';
					options.body = { email };
				} else if (resource === 'bulkJob' && operation === 'create') {
					const emails = parseEmails(this.getNodeParameter('emails', itemIndex) as string);
					if (emails.length === 0) {
						throw new NodeOperationError(this.getNode(), 'Add at least one email address.', {
							itemIndex,
						});
					}
					const body: IDataObject = { emails };
					const name = this.getNodeParameter('jobName', itemIndex, '') as string;
					if (name) body.name = name;
					options.method = 'POST';
					options.url = '/v1/bulk';
					options.body = body;
				} else if (resource === 'bulkJob' && operation === 'get') {
					const jobId = encodeURIComponent(this.getNodeParameter('jobId', itemIndex) as string);
					options.url = `/v1/bulk/${jobId}`;
				} else if (resource === 'bulkJob' && operation === 'download') {
					const jobId = this.getNodeParameter('jobId', itemIndex) as string;
					const filter = this.getNodeParameter('filter', itemIndex) as string;
					const format = this.getNodeParameter('outputFormat', itemIndex) as string;
					const csv = (await this.helpers.httpRequestWithAuthentication.call(this, 'veriBulkApi', {
						baseURL: BASE_URL,
						url: `/v1/bulk/${encodeURIComponent(jobId)}/download`,
						method: 'GET',
						qs: { filter },
						json: false,
						encoding: 'text',
					})) as string;
					if (format === 'binary') {
						const property = this.getNodeParameter('binaryPropertyName', itemIndex) as string;
						const binary = await this.helpers.prepareBinaryData(
							Buffer.from(String(csv), 'utf8'),
							`veribulk-${jobId}-${filter}.csv`,
							'text/csv',
						);
						output.push({
							json: { jobId, filter },
							binary: { [property]: binary },
							pairedItem: itemIndex,
						});
					} else {
						for (const row of parseCsv(String(csv))) {
							output.push({ json: row, pairedItem: itemIndex });
						}
					}
					continue;
				} else if (resource === 'account' && operation === 'get') {
					options.url = '/v1/account';
				} else {
					throw new NodeOperationError(this.getNode(), 'Unsupported VeriBulk operation.', {
						itemIndex,
					});
				}

				const response = (await this.helpers.httpRequestWithAuthentication.call(
					this,
					'veriBulkApi',
					options,
				)) as IDataObject;
				output.push({ json: response, pairedItem: itemIndex });
			} catch (error) {
				if (this.continueOnFail()) {
					output.push({
						json: { ...items[itemIndex].json, error: (error as Error).message },
						pairedItem: itemIndex,
					});
					continue;
				}
				if (error instanceof NodeOperationError) {
					throw new NodeOperationError(this.getNode(), error.message, { itemIndex });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex });
			}
		}

		return [output];
	}
}
