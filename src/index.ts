/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npm run deploy` to publish your worker
 *
 * Bind resources to your worker in `wrangler.jsonc`. After adding bindings, a type definition for the
 * `Env` object can be regenerated with `npm run cf-typegen`.
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */

export { Conversation } from './Conversation';

export default {
	async fetch(request: Request, env: Env) {
		const chatId = request.headers.get('X-Chat');
		if(!chatId) {
			return Response.json({ error: "Missing X-Chat header" }, { status: 403 });
		}
		if(request.method === 'POST'){
			const key = request.headers.get('X-Visitor-IP') ?? chatId;
			const quota = await env.CHAT_LIMIT.limit({key});
			if(!quota.success){
				return Response.json({ error: "wait a minute before asking again" }, { status: 429 });
			}
		}

		return env.CONVERSATIONS.getByName(chatId).fetch(request);
	}
} satisfies ExportedHandler<Env>;
