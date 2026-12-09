'use strict';

/**
 * Covers the HTTP layer: request headers, actionable HTTP errors, catalog
 * mapping and SSE parsing. No network access: global.fetch is stubbed.
 *
 * Run: node test/client.cjs
 */

const assert = require('assert');
const Module = require('module');
const path = require('path');

class CancellationError extends Error { }
class Disposable { constructor(fn) { this._fn = fn; } dispose() { if (this._fn) { this._fn(); } } }

const vscodeStub = {
	env: { language: 'en' },
	CancellationError,
	Disposable,
	window: {
		createOutputChannel: () => ({ info: () => { }, warn: () => { }, error: () => { }, debug: () => { }, appendLine: () => { }, show() { }, dispose() { } }),
	},
	workspace: {
		getConfiguration: () => ({ get: (_key, fallback) => fallback }),
	},
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
	if (request === 'vscode') {
		return vscodeStub;
	}
	return originalLoad.call(this, request, parent, isMain);
};

const { buildRequestHeaders } = require(path.join(__dirname, '..', 'out', 'client', 'headers.js'));
const { createHttpError } = require(path.join(__dirname, '..', 'out', 'client', 'error.js'));
const { fetchCatalog } = require(path.join(__dirname, '..', 'out', 'client', 'catalog.js'));
const { AllTokensClient } = require(path.join(__dirname, '..', 'out', 'client', 'core.js'));

function sseResponse(chunks) {
	const payload = chunks
		.map(chunk => `data: ${typeof chunk === 'string' ? chunk : JSON.stringify(chunk)}\n\n`)
		.join('');
	const bytes = new TextEncoder().encode(payload);
	let sent = false;
	return {
		ok: true,
		status: 200,
		statusText: 'OK',
		headers: { get: () => 'text/event-stream' },
		body: {
			getReader: () => ({
				read: async () => {
					if (sent) {
						return { done: true, value: undefined };
					}
					sent = true;
					return { done: false, value: bytes };
				},
			}),
		},
	};
}

async function main() {
	// ---- headers ----
	const headers = buildRequestHeaders('secret', { 'X-Proxy': 'proxy-token', Authorization: 'Basic nope' });
	assert.strictEqual(headers.Authorization, 'Bearer secret', 'user headers must not replace the API key');
	assert.strictEqual(headers['X-Proxy'], 'proxy-token');

	const jsonHeaders = buildRequestHeaders('secret', undefined, { 'Content-Type': 'application/json' });
	assert.strictEqual(jsonHeaders['Content-Type'], 'application/json');

	// ---- HTTP errors ----
	assert.ok(createHttpError(401, 'Unauthorized', '{}').message.includes('Check the API key'));
	assert.ok(createHttpError(402, 'Payment Required', '{}').message.includes('balance'));
	assert.ok(createHttpError(429, 'Too Many Requests', '{}').message.includes('Rate limit'));
	assert.ok(createHttpError(503, 'Service Unavailable', '{}').message.includes('server error'));
	assert.strictEqual(createHttpError(400, 'Bad Request', 'bad request').message, 'AllTokens HTTP 400: bad request');

	// ---- catalog ----
	let catalogRequest;
	global.fetch = async (url, init) => {
		catalogRequest = { url, init };
		return {
			ok: true,
			status: 200,
			text: async () => JSON.stringify({
				data: [{
					id: 'qwen/qwen4-max',
					name: 'Qwen4 Max',
					context_length: 1000000,
					supported_parameters: ['tools'],
					architecture: { input_modalities: ['text'] },
				}],
			}),
		};
	};
	const catalog = await fetchCatalog('https://api.example.test/v1', {
		apiKey: 'secret',
		headers: { 'X-Proxy': 'proxy-token' },
	});
	assert.strictEqual(catalog.length, 1);
	assert.strictEqual(catalog[0].id, 'qwen/qwen4-max');
	assert.strictEqual(catalogRequest.url, 'https://api.example.test/v1/models');
	assert.strictEqual(catalogRequest.init.headers.Authorization, 'Bearer secret');
	assert.strictEqual(catalogRequest.init.headers['X-Proxy'], 'proxy-token');

	// ---- streaming ----
	let chatRequest;
	global.fetch = async (url, init) => {
		chatRequest = { url, init };
		return sseResponse([
			{ choices: [{ delta: { reasoning_content: 'thinking...' }, finish_reason: null }] },
			{ choices: [{ delta: { content: 'Hello ' }, finish_reason: null }] },
			{
				choices: [{
					delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'get_time', arguments: '{"city"' } }] },
					finish_reason: null,
				}],
			},
			{
				choices: [{
					delta: { tool_calls: [{ index: 0, function: { arguments: ':"Tokyo"}' } }] },
					finish_reason: 'tool_calls',
				}],
			},
			{ choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
			'[DONE]',
		]);
	};

	const thinking = [];
	const content = [];
	const toolCalls = [];
	let usage;
	const client = new AllTokensClient({
		baseUrl: 'https://api.example.test/v1',
		apiKey: 'secret',
		headers: { 'X-Proxy': 'proxy-token' },
		timeoutMs: 5000,
	});
	const token = { isCancellationRequested: false, onCancellationRequested: () => new Disposable() };

	await client.streamChatCompletion(
		{
			model: 'qwen/qwen4-max',
			messages: [{ role: 'user', content: 'hi' }],
			maxTokens: 1000,
			tools: [{ type: 'function', function: { name: 'get_time', description: '', parameters: {} } }],
			temperature: 0.2,
		},
		{
			onContent: text => content.push(text),
			onThinking: text => thinking.push(text),
			onToolCall: call => toolCalls.push(call),
			onUsage: value => { usage = value; },
		},
		token,
	);

	assert.strictEqual(chatRequest.url, 'https://api.example.test/v1/chat/completions');
	assert.strictEqual(chatRequest.init.headers.Authorization, 'Bearer secret');
	assert.strictEqual(chatRequest.init.headers['X-Proxy'], 'proxy-token');
	const body = JSON.parse(chatRequest.init.body);
	assert.strictEqual(body.model, 'qwen/qwen4-max');
	assert.strictEqual(body.stream, true);
	assert.strictEqual(body.stream_options.include_usage, true);
	assert.strictEqual(body.max_tokens, 1000);
	assert.strictEqual(body.tool_choice, 'auto');
	assert.strictEqual(body.temperature, 0.2);

	assert.deepStrictEqual(thinking, ['thinking...']);
	assert.deepStrictEqual(content, ['Hello ']);
	assert.strictEqual(toolCalls.length, 1);
	assert.strictEqual(toolCalls[0].id, 'call_1');
	assert.strictEqual(toolCalls[0].name, 'get_time');
	assert.deepStrictEqual(JSON.parse(toolCalls[0].arguments), { city: 'Tokyo' });
	assert.deepStrictEqual(usage, { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 });

	// ---- no configured limit: max_tokens is omitted so the API applies the model ceiling ----
	global.fetch = async (_url, init) => {
		chatRequest = { url: _url, init };
		return sseResponse([{ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }]);
	};
	await client.streamChatCompletion(
		{ model: 'anthropic/claude-sonnet-5', messages: [{ role: 'user', content: 'hi' }] },
		{ onContent: () => { }, onThinking: () => { }, onToolCall: () => { } },
		token,
	);
	const autoBody = JSON.parse(chatRequest.init.body);
	assert.ok(!('max_tokens' in autoBody), 'max_tokens must be omitted when no limit is configured');
	assert.strictEqual(autoBody.model, 'anthropic/claude-sonnet-5');

	// ---- HTTP failure ----
	global.fetch = async () => ({
		ok: false,
		status: 401,
		statusText: 'Unauthorized',
		headers: { get: () => 'application/json' },
		text: async () => '{"error":"invalid key"}',
	});
	await assert.rejects(
		() => client.streamChatCompletion(
			{ model: 'qwen/qwen4-max', messages: [{ role: 'user', content: 'hi' }], maxTokens: 10 },
			{ onContent: () => { }, onThinking: () => { }, onToolCall: () => { } },
			token,
		),
		error => error.message.includes('AllTokens HTTP 401') && error.message.includes('Check the API key'),
	);

	console.log('client.cjs: OK');
}

main().catch(error => {
	console.error('FAILED:', error && error.stack ? error.stack : error);
	process.exitCode = 1;
});
