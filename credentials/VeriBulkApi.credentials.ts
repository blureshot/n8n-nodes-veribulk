import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class VeriBulkApi implements ICredentialType {
	name = 'veriBulkApi';

	displayName = 'VeriBulk API';

	icon: Icon = { light: 'file:../icons/veribulk.svg', dark: 'file:../icons/veribulk.dark.svg' };

	documentationUrl =
		'https://veribulk.com/api-docs/?utm_source=n8n&utm_medium=community_node&utm_campaign=veribulk_n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'A VeriBulk API key. Create one in your VeriBulk dashboard under API Keys and Webhooks.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://veribulk.com',
			url: '/v1/account',
			method: 'GET',
		},
	};
}
