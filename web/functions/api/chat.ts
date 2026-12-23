type SiteEnv = { BOT: Fetcher };

// Reuse the browser's chat after a refresh. A new visitor gets a new conversation.
function getChatId(request: Request): string {
  const cookies = request.headers.get('Cookie') ?? '';
  const saved = cookies.match(/(?:^|;\s*)parkChat=([a-f0-9-]{36})(?:;|$)/)?.[1];
  return saved ?? crypto.randomUUID();
}

export const onRequest: PagesFunction<SiteEnv> = async ({ request, env }) => {
  const { method } = request;
  const site = new URL(request.url);
  if (!['GET', 'POST', 'DELETE'].includes(method)) {
    return Response.json({ error: 'Unsupported method.' }, {
      status: 405, headers: { Allow: 'GET, POST, DELETE' }
    });
  }
  if (method !== 'GET' && request.headers.get('Origin') !== site.origin) {
    return Response.json({ error: 'Send or clear messages from the chat page.' }, { status: 403 });
  }

  // The browser uses /api/chat. The BOT binding forwards to the Worker's two routes.
  const chatId = getChatId(request);
  const path = method === 'POST' ? '/ask' : '/history';
  const reply = await env.BOT.fetch(`https://bot.internal${path}`, {
    method,
    headers: {
      'X-Chat': chatId,
      'X-Visitor-IP': request.headers.get('CF-Connecting-IP') ?? 'local'
    },
    body: method === 'POST' ? request.body : null
  });

  const response = new Response(reply.body, reply);
  const secure = site.protocol === 'https:' ? '; Secure' : '';
  const age = method === 'DELETE' && reply.ok ? 0 : 86_400;
  response.headers.set('Set-Cookie',
    `parkChat=${chatId}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
};
