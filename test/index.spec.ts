import { createExecutionContext, SELF } from "cloudflare:test";
import { describe, it, expect } from "vitest";
import { onRequest } from "../web/functions/api/chat";

const IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
const origin = "https://park.example";

function chat(method: string, cookie = "") {
	const request = new IncomingRequest(`${origin}/api/chat`, {
		method,
		headers: { Origin: origin, Cookie: cookie },
		body: method === "POST" ? " " : null,
	});
	const ctx = createExecutionContext();
	return onRequest({
		request,
		functionPath: "/api/chat",
		env: { BOT: SELF, ASSETS: { fetch } },
		params: {},
		data: {},
		waitUntil: ctx.waitUntil.bind(ctx),
		passThroughOnException: ctx.passThroughOnException.bind(ctx),
		next: async () => { throw new Error("Chat should not fall through to static assets"); },
	});
}

describe("Pages chat and Worker", () => {
	it("requires a chat ID on the Worker, supplied by Pages", async () => {
		const direct = await SELF.fetch("https://bot.internal/history");
		expect(direct.status).toBe(403);
		const first = await chat("GET");
		expect(await first.json()).toEqual({ messages: [] });
		const cookie = first.headers.get("Set-Cookie")?.split(";")[0];
		expect(cookie).toMatch(/^parkChat=.+/);
		const reload = await chat("GET", cookie);
		expect(reload.headers.get("Set-Cookie")?.split(";")[0]).toBe(cookie);
		const clear = await chat("DELETE", cookie);
		expect(await clear.json()).toEqual({ messages: [] });
		expect(clear.headers.get("Set-Cookie")).toContain("Max-Age=0");
	});

	it("routes POST to /ask and returns the Worker's input error without calling AI", async () => {
		const response = await chat("POST");
		expect(response.status).toBe(400);
		expect(await response.json()).toHaveProperty("error");
	});
});
