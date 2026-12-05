const assert = require('node:assert/strict');
const test = require('node:test');

const { VeriBulk, parseCsv, parseEmails } = require('../dist/nodes/VeriBulk/VeriBulk.node.js');
const { VeriBulkApi } = require('../dist/credentials/VeriBulkApi.credentials.js');

function createContext(parameters, response = { ok: true }, { continueOnFail = false } = {}) {
	const requests = [];
	const context = {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name, _index, fallback) =>
			Object.prototype.hasOwnProperty.call(parameters, name) ? parameters[name] : fallback,
		getNode: () => ({ name: 'VeriBulk test', type: 'n8n-nodes-veribulk.veriBulk', typeVersion: 1 }),
		continueOnFail: () => continueOnFail,
		helpers: {
			httpRequestWithAuthentication: async (credentialName, request) => {
				assert.equal(credentialName, 'veriBulkApi');
				requests.push(request);
				if (response instanceof Error) throw response;
				return response;
			},
			prepareBinaryData: async (buffer, fileName, mimeType) => ({
				data: buffer.toString('base64'),
				fileName,
				mimeType,
			}),
		},
	};
	return { context, requests };
}

test('credential authenticates with a bearer header and tests the account endpoint', () => {
	const credential = new VeriBulkApi();
	assert.equal(
		credential.authenticate.properties.headers.Authorization,
		'=Bearer {{$credentials.apiKey}}',
	);
	assert.equal(
		credential.test.request.baseURL + credential.test.request.url,
		'https://veribulk.com/v1/account',
	);
});

test('verifies one email address', async () => {
	const fixture = createContext(
		{ resource: 'email', operation: 'verify', email: ' jane@acme.com ' },
		{
			email: 'jane@acme.com',
			status: 'valid',
		},
	);
	const result = await new VeriBulk().execute.call(fixture.context);
	assert.equal(fixture.requests[0].method, 'POST');
	assert.equal(fixture.requests[0].url, '/v1/verify');
	assert.deepEqual(fixture.requests[0].body, { email: 'jane@acme.com' });
	assert.equal(result[0][0].json.status, 'valid');
});

test('creates a bulk job with normalized emails', async () => {
	const fixture = createContext(
		{
			resource: 'bulkJob',
			operation: 'create',
			emails: 'a@x.com, b@y.org\nc@z.net;',
			jobName: 'List',
		},
		{ id: 'job-1', status: 'queued' },
	);
	await new VeriBulk().execute.call(fixture.context);
	assert.equal(fixture.requests[0].url, '/v1/bulk');
	assert.deepEqual(fixture.requests[0].body, {
		emails: ['a@x.com', 'b@y.org', 'c@z.net'],
		name: 'List',
	});
});

test('gets a bulk job and the account', async () => {
	const job = createContext({ resource: 'bulkJob', operation: 'get', jobId: 'job-1' });
	await new VeriBulk().execute.call(job.context);
	assert.equal(job.requests[0].url, '/v1/bulk/job-1');
	const account = createContext({ resource: 'account', operation: 'get' });
	await new VeriBulk().execute.call(account.context);
	assert.equal(account.requests[0].url, '/v1/account');
});

test('downloads results as rows', async () => {
	const csv =
		'email,status,reason\njane@acme.com,valid,mailbox_accepts_mail\n"x,y"@b.com,invalid,"a ""q"""\n';
	const fixture = createContext(
		{
			resource: 'bulkJob',
			operation: 'download',
			jobId: 'job-1',
			filter: 'safe',
			outputFormat: 'rows',
		},
		csv,
	);
	const result = await new VeriBulk().execute.call(fixture.context);
	assert.deepEqual(fixture.requests[0].qs, { filter: 'safe' });
	assert.equal(fixture.requests[0].json, false);
	assert.equal(result[0].length, 2);
	assert.deepEqual(result[0][0].json, {
		email: 'jane@acme.com',
		status: 'valid',
		reason: 'mailbox_accepts_mail',
	});
	assert.equal(result[0][1].json.email, 'x,y@b.com');
	assert.equal(result[0][1].json.reason, 'a "q"');
});

test('downloads results as a binary file', async () => {
	const fixture = createContext(
		{
			resource: 'bulkJob',
			operation: 'download',
			jobId: 'job-1',
			filter: 'all',
			outputFormat: 'binary',
			binaryPropertyName: 'data',
		},
		'email,status\n',
	);
	const result = await new VeriBulk().execute.call(fixture.context);
	assert.equal(result[0][0].binary.data.fileName, 'veribulk-job-1-all.csv');
	assert.equal(Buffer.from(result[0][0].binary.data.data, 'base64').toString(), 'email,status\n');
});

test('rejects an empty email list', async () => {
	const fixture = createContext({ resource: 'bulkJob', operation: 'create', emails: ' , ' });
	await assert.rejects(new VeriBulk().execute.call(fixture.context), /at least one email/);
});

test('continueOnFail returns the error on the item', async () => {
	const fixture = createContext(
		{ resource: 'account', operation: 'get' },
		new Error('401 invalid_api_key'),
		{
			continueOnFail: true,
		},
	);
	const result = await new VeriBulk().execute.call(fixture.context);
	assert.match(result[0][0].json.error, /invalid_api_key/);
});

test('helpers', () => {
	assert.deepEqual(parseEmails('a@x.com b@y.org'), ['a@x.com', 'b@y.org']);
	assert.deepEqual(parseCsv(''), []);
});
