# National Park Bot

National Park Bot helps travelers compare US national parks and draft a trip around their interests, starting point, and walking preferences. Ask a follow-up like **"Can we do that in two days?"** without repeating the destination.

[See the chat](#chat-preview) · [Cloudflare components](#cloudflare-components-and-references) · [Run locally](#run-locally)

## Chat preview

The bot narrows three parks near Seattle to Olympic National Park after the visitor asks for less walking. When the visitor asks what they discussed, it recalls both Seattle and Olympic.

![National Park Bot chat showing three parks near Seattle, a follow-up about short walks, and the bot recalling its Olympic National Park recommendation](docs/images/national-park-bot.png)

## Try a conversation

| You ask | What the bot can do |
| --- | --- |
| Which national parks are near Seattle? | Compare Olympic, Mount Rainier, and North Cascades. |
| We prefer scenic drives and short walks. Which one would you pick? | Narrow the earlier list and explain why a park might suit the group. |
| Give us a relaxed two-day itinerary there. | Use the chosen park and walking preference to draft a day-by-day plan. |
| Remind me where we started and which park you picked. | Refer back to the conversation, even after a page refresh. |

**Use this for trip ideas, not live conditions.** The bot uses Llama's general knowledge. It does not check weather, road or trail closures, accessibility, fees, hours, or permit availability. Confirm details with the [National Park Service](https://www.nps.gov/findapark/index.htm) before traveling.

## Cloudflare components and references

```text
Browser chat on Cloudflare Pages
  -> Pages Function: /api/chat
  -> BOT service binding
  -> Worker: rate limit and route the request
  -> Conversation Durable Object
       |-- SQLite: read recent messages and save each exchange
       |-- Workers AI: generate a reply with Llama 3.3
       `-- Alarm: clear inactive chat history
```

| Official Cloudflare docs | Why the bot uses it | In this repo |
| --- | --- | --- |
| [Pages](https://developers.cloudflare.com/pages/) | Hosts the browser chat as plain HTML, CSS, and JavaScript without a frontend build step. | [Chat screen](web/public/index.html) |
| [Pages Functions](https://developers.cloudflare.com/pages/functions/) | Handles `/api/chat` and uses a cookie to reconnect the browser to the same conversation after a refresh. | [Chat handler](web/functions/api/chat.ts) |
| [Service bindings](https://developers.cloudflare.com/pages/functions/bindings/#service-bindings) | `BOT` lets the Pages Function call the backend Worker without exposing a public Worker URL. | [Pages configuration](web/wrangler.jsonc) |
| [Workers](https://developers.cloudflare.com/workers/) | Routes each request to the right conversation using its chat ID. | [Worker entry point](src/index.ts) |
| [Workers AI](https://developers.cloudflare.com/workers-ai/) | The `AI` binding runs [Llama 3.3 70B Instruct](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) with park-specific instructions and recent messages. | [Prompt and model call](src/Conversation.ts) |
| [Durable Objects](https://developers.cloudflare.com/durable-objects/) | Gives each chat its own `Conversation` instance and prevents overlapping replies from getting out of order. | [Conversation class](src/Conversation.ts) |
| [SQLite storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) | Saves each question and answer together and loads recent messages without a separate database service. | [Message storage](src/Conversation.ts) |
| [Durable Object alarms](https://developers.cloudflare.com/durable-objects/api/alarms/) | Schedules cleanup after each successful exchange, even if the visitor never returns. | [Cleanup handler](src/Conversation.ts) |
| [Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) | `CHAT_LIMIT` checks new questions before inference. The configured limit is 20 requests per minute per visitor IP, enforced approximately at each Cloudflare location. | [Worker configuration](wrangler.jsonc) |
| [Workers Observability](https://developers.cloudflare.com/workers/observability/) | Enables Worker logs to help diagnose request failures. | [Observability settings](wrangler.jsonc) |

### What the bot remembers

The browser sends only the new question. The Durable Object adds the **10 most recent prior messages** to the model request. The page can restore up to **100 messages** after a refresh, so a detail visible on screen may be too old for the model to recall.

Chats belong to a browser cookie, not a signed-in account. **Clear chat** deletes the saved messages and expires the cookie. Otherwise, messages are scheduled for deletion about **24 hours after the last successful exchange**.

## Run locally

Use [Node.js 24 LTS](https://nodejs.org/) with npm and a Cloudflare account with Workers AI access. [Wrangler](https://developers.cloudflare.com/workers/wrangler/install-and-update/) is included in the project's development dependencies. The Worker runs locally, but **model calls run on Cloudflare** and count toward account usage.

**Terminal 1 - backend.** From the repository root:

```sh
npm ci
npx wrangler login
npm run dev
```

If `npm ci` cannot reach the registry recorded in the lockfile, run `npm install --package-lock=false` instead. This uses your configured registry and may resolve different dependency versions.

**Terminal 2 - chat site.** Start from the same repository root and leave the backend running:

```sh
cd web
npm run dev
```

Open the **Pages** address printed in Terminal 2, usually [http://localhost:8788](http://localhost:8788). Look for `BOT` marked `[connected]`. Port `8787` is normally the backend, not the chat screen.

If `BOT` is disconnected, check that the `service` name in [web/wrangler.jsonc](web/wrangler.jsonc) matches the Worker's `name` in [wrangler.jsonc](wrangler.jsonc). The two folders have separate `package.json` files so Wrangler starts the correct project in each terminal.

## Development and deployment

Run these commands from the repository root:

| Command | Purpose |
| --- | --- |
| `npm run cf-typegen` | Regenerate TypeScript definitions after changing Worker bindings. |
| `npx tsc --noEmit` | Check the Worker and Pages Function types. |
| `npm test -- --run` | Run the [chat routing, cookie, and input validation tests](test/index.spec.ts) without requesting a model answer. |

To publish your own instance, choose a unique Pages project name in `web/wrangler.jsonc`. Deploy the Worker first with `npm run deploy` from the root. Then run `npx wrangler pages deploy public` from `web` and follow the [Pages deployment instructions](https://developers.cloudflare.com/pages/get-started/direct-upload/). Deploying from `web` includes the Pages Function as well as the static site.
