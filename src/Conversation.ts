import { DurableObject } from 'cloudflare:workers';


const SYSTEM = `You are National Park Bot, a friendly guide to US national parks.
Use the visitor's recent messages to remember their starting city, interests,
walking preferences and trip length. Never invent a preference.

When asked for nearby parks, suggest up to three with one reason each.
Distinguish parks near a city from parks inside it. Do not call a city park
or a national historic site a national park.
For a follow-up, use the park already discussed. If the choice is unclear,
ask one short question. For itineraries, suggest a relaxed day-by-day draft.

You have no live data. Never claim to know current closures, road conditions,
weather, permit availability, fees or opening hours. For those questions,
explain the limitation and point to https://www.nps.gov/ for official updates.
If unsure, say so. Keep the answer short and practical.`;

type Message = {
    role: 'user' | 'assistant',
    content: string,
}


export class Conversation extends DurableObject<Env> { 

    private busy = false;
    
    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);
        ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL
        )`);    
    }

    private recent(limit: number){
        return this.ctx.storage.sql.exec<Message>(
        'SELECT role, content FROM messages ORDER BY id DESC LIMIT ?', limit
        ).toArray().reverse();    
    }

    async fetch(request: Request): Promise<Response> {
        const path = new URL(request.url).pathname;
        const store = this.ctx.storage;
        if(path === '/history' && request.method === 'GET'){
            return Response.json({ messages: this.recent(100) });
        }

        if(this.busy){
            return Response.json({ error: 'Wait for previous request to complete' }, { status: 409 });
        }

        if(path ==='/history' && request.method === 'DELETE'){
            store.sql.exec('DELETE FROM messages');
            return Response.json({ messages: [] });
        }

        if(path !=='/ask' || request.method !== 'POST'){
            return Response.json({ error: 'Unsupported request' }, { status: 405 });
        }

        this.busy = true;
        try {
            const question = (await request.text()).trim();
            if(!question || question.length > 1000){
                return Response.json({ error: 'Use 1 to 1000 characters' }, { status: 400 });
            }

            const result = await this.env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
                messages: [
                    { role: 'system', content: SYSTEM },
                    ...this.recent(10),
                    { role: 'user', content: question }
                ], max_tokens: 400
            });

            const text = typeof result === 'string' ? result : 'response' in result ? result.response : '';
            if(!text.trim()){
                return Response.json({ error: 'Empty response from AI' }, { status: 502 });
            }
            await store.setAlarm(Date.now() + 24 * 60 * 60 * 1000); // 24 hours in milliseconds
            store.transactionSync(()=>{
                const insert = 'INSERT INTO messages (role, content) VALUES (?, ?)';
                store.sql.exec(insert, 'user', question);
                store.sql.exec(insert, 'assistant', text);
            });
            return Response.json({ response: text });
        }
        finally {
            this.busy = false;
        }
    }

    async alarm() {
        const store = this.ctx.storage;
        if (this.busy) return store.setAlarm(Date.now() + 60 * 1000); // Retry in 1 minute
        const next = await store.getAlarm();
        if (next === null || next <= Date.now()) store.sql.exec('DELETE FROM messages');
    }
}
