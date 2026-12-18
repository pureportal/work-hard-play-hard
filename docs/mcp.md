# MCP

Northstar serves a remote MCP server at `https://<office>/mcp`. Agents see who
is in the office, change your status, read and post chat messages and follow
meetings with the same rules as the app.

## Connecting

Use the full MCP URL when adding the connector:

```text
https://office.example.com/mcp
```

Settings → Agents and integrations has four sections:

- **Connected apps** lists every OAuth client and access token with its access,
  last use and tool calls, and revokes it.
- **Access tokens** creates a personal access token for clients without OAuth.
  It is shown once and expires after 30, 90 or 365 days.
- **Connect an agent** links and copies the setup for common clients, for
  example `claude mcp add --transport http northstar https://office.example.com/mcp`.
- **Webhooks** sends office events to an HTTPS URL, shows the signing secret
  once and lists recent deliveries with redelivery.

`/settings/connected-apps`, `/settings/access-tokens`,
`/settings/connect-agent` and `/settings/webhooks` open these sections.

## Authorization

Northstar is its own authorization server. Clients discover it through
`/.well-known/oauth-protected-resource/mcp` and
`/.well-known/oauth-authorization-server`, and register through Client ID
Metadata Documents or dynamic client registration at `/oauth/register`.
Authorization uses PKCE S256 and binds every token to the `/mcp` resource.

The consent page at `/oauth/consent` shows the client, how it was verified and
the requested access. Every connection works in the instance's office; access is
checked again on every call, so removing someone from the office ends their
connections.

| Scope         | Access                                                              |
| ------------- | ------------------------------------------------------------------- |
| `mcp:read`    | See people, rooms, conversations, messages and meetings             |
| `mcp:write`   | Change your status and open direct conversations                    |
| `mcp:execute` | Post messages as you and create webhook subscriptions               |

The desktop and Android apps sign in as the first-party client `northstar-app`
with the scope `app` for `/api/v1`. Their tokens never work on `/mcp`, and MCP
tokens never work for the apps.

## Tools

Every operation is its own tool.

| Area          | Tools                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| People        | `get_me`, `list_members`, `get_member`, `set_status`                                                                                      |
| Rooms         | `list_rooms`, `get_room`                                                                                                                  |
| Conversations | `list_conversations`, `get_conversation`, `create_direct_conversation`, `list_messages`, `search_messages`, `get_message`, `post_message` |
| Meetings      | `list_meetings`, `get_meeting`                                                                                                            |
| Events        | `list_event_types`, `list_webhook_subscriptions`, `create_webhook_subscription`, `delete_webhook_subscription`, `list_webhook_deliveries`, `redeliver_webhook_delivery` |

Message bodies are written by people and reach agents marked as untrusted data.
Moving through the office, joining calls and the games stay in the app.

## Events

Northstar sends these events to webhook subscriptions, signed with Standard
Webhooks. A subscription receives an event only when its owner could see it in
the app.

| Event                        | Sent when                         | Data                                                     |
| ---------------------------- | --------------------------------- | -------------------------------------------------------- |
| `northstar.message.posted`   | A message is posted               | `conversationId`, `conversationType`, `authorId`, `authorName` |
| `northstar.meeting.started`  | The first person joins a meeting  | `room`                                                   |
| `northstar.meeting.ended`    | The last person leaves a meeting  | `room`                                                   |
| `northstar.presence.changed` | Someone changes their status      | `memberId`, `availability`                               |

Every event names its subject with `uri`, `webUrl` and title. Failed deliveries
are retried for three days; then the subscription is disabled and the server
logs it.

## Resources and prompts

People, rooms, conversations, messages and meetings are resources
(`northstar://<type>/<id>`) that clients can attach as context.

- `catch_up` summarises what happened in your conversations, optionally since a
  given time, without posting anything.
- `find_person` tells where someone is, what they are doing and how to reach
  them.

## Deployment

1. Set `CLIENT_URL` to the public HTTPS origin of the office. It is the OAuth
   issuer and the MCP resource origin.
2. Route `/api/`, `/mcp`, `/oauth/authorize`, `/oauth/token`,
   `/oauth/register`, `/oauth/revoke`, `/.well-known/oauth-*`, `/open/`,
   `/icon.svg` and `/icon-512.png` to the server without rewriting the public
   host. `/oauth/consent` and `/settings/*` are client pages. The bundled
   `nginx.conf` does this.
3. Do not put `/mcp` behind an authentication layer that replaces its OAuth
   challenges.

`NORTHSTAR_MCP_ALLOWED_HOSTS` adds comma-separated public host aliases that the
MCP endpoint accepts.

`NORTHSTAR_LAN_DISCOVERY=on` advertises the MCP server on the local network as
`_pureportal-mcp._tcp`, so Machdoch lists it under Detected. The advertisement
carries this machine's host name and the scheme and port of `CLIENT_URL`;
`CLIENT_URL` must use that host name for the connection to work. In Docker the
server needs host networking for mDNS.

Every tool call is recorded with its client and tool for 30 days and shown in
Connected apps. A client's first call and bursts of writes are logged as
`Unusual MCP activity`.

## Checks

| Command                                          | Checks                                                                |
| ------------------------------------------------ | --------------------------------------------------------------------- |
| `pnpm api:check`                                 | API style, document drift and the generated client                    |
| `pnpm --filter @workhard/server conformance`     | The kit conformance suite against the server; part of `pnpm test`     |
| `pnpm --filter @workhard/server tools:snapshot`  | Rewrites `openapi/northstar.tools.json` after tool changes            |
| `pnpm --filter @workhard/client test:parity`     | Every API call the office and settings pages make is an agent operation |
| `pnpm --filter @workhard/client parity:report`   | Rewrites `docs/agent-parity.md` from the last parity run              |
| `pnpm --filter @workhard/server evals --out <dir>` | The agent eval suite against a seeded office                        |

CI runs the API check and conformance on every change. The compose job checks
the consent and settings pages, framing protection and the agent routes through
nginx.

Parity and evals need PostgreSQL through `POSTGRES_DB_HOST`, `POSTGRES_DB_PORT`,
`POSTGRES_DB_USERNAME` and `POSTGRES_DB_PASSWORD`; they create their own
databases (`northstar_parity`, `northstar_evals_template`, `northstar_evals`)
and run the built server, so build it first with
`pnpm --filter @workhard/server build`. Parity also needs a built client
(`pnpm --filter @workhard/client build`) and Microsoft Edge. Evals sign in as
the seeded owner and restart the server on a fresh copy of the office before
every task; add `--harness claude`, `claude-no-search`, `codex` or `copilot` to
run one harness, then `pnpm --filter @workhard/server evals:gate <dir>/results.json`.
