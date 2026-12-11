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
const { createHttpError, parsePlatformError } = require(path.join(__dirname, '..', 'out', 'client', 'error.js'));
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

// A stream that keeps sending chunks slower than the timeout must finish:
// the configured timeout is an inactivity budget, not a total duration cap.
function pacedSseResponse(frameCount, delayMs) {
	let index = 0;
	return {
		ok: true,
		status: 200,
		statusText: 'OK',
		headers: { get: () => 'text/event-stream' },
		body: {
			getReader: () => ({
				read: async () => {
					if (index >= frameCount) {
						return { done: true, value: undefined };
					}
					index += 1;
					await new Promise(resolve => setTimeout(resolve, delayMs));
					const frame = index === frameCount
						? { choices: [{ delta: {}, finish_reason: 'stop' }] }
						: { choices: [{ delta: { content: `${index} ` }, finish_reason: null }] };
					return { done: false, value: new TextEncoder().encode(`data: ${JSON.stringify(frame)}\n\n`) };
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

	// AllTokens answers a paid model on a key without funds with 402 and a generic
	// `invalid_request` body: the payment verdict must lead, the body is a footnote.
	const payment = createHttpError(
		402,
		'Payment Required',
		'{"error":{"code":400,"type":"invalid_request","message":"The request contains invalid parameters."}}',
	);
	assert.ok(payment.message.startsWith('AllTokens HTTP 402 — '), 'the payment verdict comes first');
	assert.ok(payment.message.includes('Insufficient AllTokens balance'), 'the cause is named as balance');
	assert.ok(payment.message.includes('alltokens/free'), 'the free fallback is offered');
	assert.ok(payment.message.includes('platform said: invalid_request: The request contains invalid parameters.'),
		'the platform body is kept as a readable footnote');

	// A real JSON error body is rendered without the braces.
	assert.strictEqual(
		createHttpError(400, 'Bad Request', '{"error":{"code":400,"type":"request_failed","message":"Failed to process the request to the model."}}').message,
		'AllTokens HTTP 400: request_failed: Failed to process the request to the model.',
	);
	assert.deepStrictEqual(parsePlatformError('{"error":{"type":"insufficient_balance","message":"Insufficient balance to complete the request."}}'),
		{ type: 'insufficient_balance', message: 'Insufficient balance to complete the request.' });
	assert.strictEqual(parsePlatformError('not json'), undefined);
	assert.strictEqual(parsePlatformError('{"ok":true}'), undefined);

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
	assert.ok(!('metadata' in body), 'metadata is omitted when nothing is configured');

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

	// ---- inactivity timeout, not a total-duration cap ----
	const slowClient = new AllTokensClient({
		baseUrl: 'https://api.example.test/v1',
		apiKey: 'secret',
		timeoutMs: 80,
	});
	global.fetch = async () => pacedSseResponse(6, 40);
	const slowText = [];
	await slowClient.streamChatCompletion(
		{ model: 'anthropic/claude-haiku-5.5', messages: [{ role: 'user', content: 'hi' }] },
		{ onContent: text => slowText.push(text), onThinking: () => { }, onToolCall: () => { } },
		token,
	);
	assert.strictEqual(slowText.length, 5, 'a live stream lasting longer than the timeout must not be cut');

	// ---- a stalled stream still fails with an actionable message ----
	const stalledClient = new AllTokensClient({
		baseUrl: 'https://api.example.test/v1',
		apiKey: 'secret',
		timeoutMs: 40,
	});
	global.fetch = async () => ({
		ok: true,
		status: 200,
		statusText: 'OK',
		headers: { get: () => 'text/event-stream' },
		body: {
			getReader: () => ({
				read: () => new Promise((_resolve, reject) => {
					setTimeout(() => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), 120);
				}),
			}),
		},
	});
	await assert.rejects(
		() => stalledClient.streamChatCompletion(
			{ model: 'anthropic/claude-haiku-5.5', messages: [{ role: 'user', content: 'hi' }] },
			{ onContent: () => { }, onThinking: () => { }, onToolCall: () => { } },
			token,
		),
		error => error.message.includes('no data received for') && error.message.includes('requestTimeoutMs'),
	);

	// ---- an error frame inside the stream is surfaced, not silently dropped ----
	global.fetch = async () => sseResponse([
		{ choices: [{ delta: { content: 'partial' }, finish_reason: null }] },
		{ error: { message: 'Provider returned 529 overloaded', code: 529 } },
	]);
	await assert.rejects(
		() => client.streamChatCompletion(
			{ model: 'anthropic/claude-haiku-5.5', messages: [{ role: 'user', content: 'hi' }] },
			{ onContent: () => { }, onThinking: () => { }, onToolCall: () => { } },
			token,
		),
		error => error.message.includes('AllTokens stream error') && error.message.includes('529 overloaded'),
	);

	// ---- routing metadata is forwarded and the real routed model is logged ----
	global.fetch = async (_url, init) => {
		chatRequest = { url: _url, init };
		return sseResponse([
			{ model: 'openai/gpt-6.2-sol', provider: 'OpenAI', choices: [{ delta: { content: 'OK' }, finish_reason: 'stop' }] },
		]);
	};
	await client.streamChatCompletion(
		{
			model: 'alltokens/auto',
			messages: [{ role: 'user', content: 'hi' }],
			metadata: { objective: 'cheapest', allowed_models: ['openai/*'] },
		},
		{ onContent: () => { }, onThinking: () => { }, onToolCall: () => { } },
		token,
	);
	const metaBody = JSON.parse(chatRequest.init.body);
	assert.deepStrictEqual(metaBody.metadata, { objective: 'cheapest', allowed_models: ['openai/*'] });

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
