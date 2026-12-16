import assert from 'node:assert/strict';
import test from 'node:test';
import { chatStream } from './ai-chat.ts';

// A model that always wants to search again.
const searchReply = (round: number) =>
	new Response(
		`data: ${JSON.stringify({
			choices: [
				{
					delta: {
						tool_calls: [{ index: 0, id: `c${round}`, function: { name: 'look', arguments: '{}' } }]
					}
				}
			]
		})}\n\ndata: [DONE]\n\n`
	);

test('chatStream tells the model to answer on its last round', async () => {
	const requests: { messages: Record<string, unknown>[]; tools: string[] }[] = [];
	const stream = chatStream({
		complete: async (messages, tools) => {
			requests.push({ messages: [...messages], tools: tools.map((t) => t.function.name) });
			return searchReply(requests.length);
		},
		lookups: { look: { label: 'Looking', run: async () => ({ text: 'nothing' }) } },
		messages: [{ role: 'user', content: 'q' }],
		tools: [{ function: { name: 'look' } }, { function: { name: 'propose' } }],
		maxRounds: 3
	});
	await new Response(stream).text();

	assert.equal(requests.length, 3);
	const isNudge = (m: Record<string, unknown>) =>
		m.role === 'system' && String(m.content).startsWith('No more lookups');
	assert.deepEqual(
		requests.map((r) => r.messages.some(isNudge)),
		[false, false, true]
	);
	assert.ok(isNudge(requests[2].messages.at(-1)!));
	assert.deepEqual(requests[2].tools, ['propose']);
});
