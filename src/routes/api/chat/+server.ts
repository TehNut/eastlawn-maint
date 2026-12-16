import { env } from '$env/dynamic/private';
import { error } from '@sveltejs/kit';
import { and, asc, desc, eq } from 'drizzle-orm';
import { inUserLocation, requirePermission } from '$lib/server/access';
import { chatStream } from '$lib/server/ai-chat';
import { chatCompletion, generalPrompt, proposalTools } from '$lib/server/ai';
import { generalLookups, generalTools } from '$lib/server/ai-lookups';
import { equipment, location, maintenanceLog, serviceJob } from '$lib/server/db/schema';
import { addQuestion, saveReply } from '$lib/server/chats';
import { ChatQuestion } from '$lib/server/forms';
import { appToday } from '$lib/server/schedule';
import { loadLocations } from '$lib/server/locations';
import { currentModel } from '$lib/server/settings';

// An item can take several steps: find it, read it, search its manual, then answer.
const MAX_ROUNDS = 5;
// Enough for a real inventory. Past this the prompt says to use find_equipment instead.
const INDEX_LIMIT = 300;
// Recent history for the item a chat was opened from; get_equipment reaches the rest.
const ITEM_LOGS = 30;

// What the approval card shows beyond the arguments: the item it changes, by name, and for a new
// schedule the current jobs it leaves out, which applying it would delete. Only items this user
// can access, as applying checks again.
async function describeProposal(locals: App.Locals, tool: string, args: string) {
	const { equipmentId, jobs } = JSON.parse(args || '{}');
	if (typeof equipmentId !== 'string') return undefined;
	const [item] = await locals.db
		.select({ id: equipment.id, name: equipment.name, location: location.name })
		.from(equipment)
		.innerJoin(location, eq(equipment.locationId, location.id))
		.where(and(eq(equipment.id, equipmentId), inUserLocation(locals, equipment.locationId)));
	// null tells the card the model named an item that isn't there.
	if (!item || tool !== 'set_service_jobs' || !Array.isArray(jobs)) return { item: item ?? null };
	const kept = new Set(jobs.map((j: { id?: unknown }) => j?.id));
	const current = await locals.db
		.select({ id: serviceJob.id, name: serviceJob.name })
		.from(serviceJob)
		.where(eq(serviceJob.equipmentId, item.id))
		.orderBy(asc(serviceJob.sortOrder));
	return { item, removed: current.filter((j) => !kept.has(j.id)).map((j) => j.name) };
}

export const POST = async ({ request, locals }) => {
	requirePermission(locals, 'ai.use');
	const parsed = ChatQuestion.safeParse(await request.json().catch(() => null));
	if (!parsed.success) error(400, 'Invalid request');

	const model = await currentModel(locals.db, env);
	if (!model || !env.CF_ACCOUNT_ID || !env.CF_AI_TOKEN) error(503, 'AI is not configured');

	const rows = await locals.db
		.select({ id: equipment.id, name: equipment.name, location: location.name })
		.from(equipment)
		.innerJoin(location, eq(equipment.locationId, location.id))
		.where(inUserLocation(locals, equipment.locationId))
		.orderBy(asc(location.name), asc(equipment.name))
		.limit(INDEX_LIMIT + 1);

	// A chat opened from an item starts with that item's context; the tools are the same.
	const { equipmentId, chatId, content } = parsed.data;
	const item = equipmentId
		? await locals.db.query.equipment.findFirst({
				where: and(eq(equipment.id, equipmentId), inUserLocation(locals, equipment.locationId)),
				with: {
					location: true,
					manual: { columns: { name: true, chunkCount: true } },
					logs: { orderBy: [desc(maintenanceLog.performedOn)], limit: ITEM_LOGS },
					serviceJobs: { orderBy: [asc(serviceJob.sortOrder)] }
				}
			})
		: undefined;
	if (equipmentId && !item) error(404, 'Not found');

	const locations = await loadLocations(locals);
	const tools = [
		...generalTools,
		...proposalTools(
			locals.user,
			locations.map((l) => l.name)
		)
	];

	const { id, history } = await addQuestion(locals, equipmentId, chatId, content);
	const stream = chatStream({
		first: { chat: id },
		onFinish: (reply, proposed) => saveReply(locals, appToday(env), id, reply, proposed),
		describe: (tool, args) => describeProposal(locals, tool, args),
		complete: (history, tools) => chatCompletion(env, model, history, tools),
		lookups: generalLookups(locals),
		messages: [
			{
				role: 'system',
				content: generalPrompt(
					locals.user!,
					rows.slice(0, INDEX_LIMIT),
					rows.length > INDEX_LIMIT,
					appToday(env),
					tools.map((t) => t.function.name),
					item
				)
			},
			...history
		],
		tools,
		maxRounds: MAX_ROUNDS
	});
	return new Response(stream, {
		headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }
	});
};
