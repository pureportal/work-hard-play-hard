# Northstar MCP tools

Generated from `openapi/northstar.tools.json`.

## Tools

| Tool | Title | Access | Description |
|---|---|---|---|
| `create_direct_conversation` | Open a direct conversation | Write | Returns your direct conversation with a person, creating it if it does not exist yet. |
| `delete_webhook_subscription` | Delete a webhook subscription | Write, destructive | Stops sending events to the subscription's URL and deletes it. |
| `get_approval_rates` | Get approval rates | Read | Returns the percent of votes each kind of public proposal needs to pass. |
| `get_branding_settings` | Get branding | Read | Returns the office's name, colors, sign-in layout and logo. |
| `get_conversation` | Get a conversation | Read | Returns one conversation with its type and participants. |
| `get_me` | Get your profile | Read | Returns you as a member of the office: name, role, status and where you are. |
| `get_meeting` | Get a meeting | Read | Returns one meeting with its room, status and participants. |
| `get_member` | Get a person | Read | Returns one person's status, whether they are online and where they are. |
| `get_message` | Get a message | Read | Returns one message with its author and conversation. |
| `get_plan` | Get the plan | Read | Returns the office's plan with the features and limits it includes. |
| `get_registration_settings` | Get registration settings | Read | Returns the role new members get when they join the office. |
| `get_room` | Get a room | Read | Returns one room with its floor, capacity, occupants and meeting. |
| `get_spotify_connection` | Get your Spotify connection | Read | Returns whether your Spotify account is connected, whether you share the song you are playing, and your Jam invite. |
| `list_conversations` | List conversations | Read | Lists the chat conversations you can read: the team chat, room chats, meeting chats and your direct conversations, most recent first. |
| `list_event_types` | List event types | Read | Lists the events this app can send to a webhook subscription, with what each one means. |
| `list_meetings` | List meetings | Read | Lists the office's video meetings with their room, status and who is in them. |
| `list_members` | List people | Read | Lists the people in the office with their status (available, busy, dnd, away), whether they are online and which floor, room and meeting they are in. |
| `list_messages` | List messages | Read | Lists a conversation's messages, newest first. |
| `list_rooms` | List rooms | Read | Lists the office's rooms with their floor, capacity, who is in them right now and whether they are meeting rooms. |
| `list_webhook_deliveries` | List webhook deliveries | Read | Lists recent deliveries of one subscription, newest first, with status, attempts and the last error. |
| `list_webhook_subscriptions` | List webhook subscriptions | Read | Lists the webhook subscriptions of the signed-in user with their URL, event types and whether delivery is disabled. |
| `redeliver_webhook_delivery` | Redeliver a webhook delivery | Write | Sends a past delivery again as a new delivery with a new ID. |
| `remove_logo` | Remove the logo | Write, destructive | Removes the office's logo; the app shows its name instead. |
| `search_messages` | Search messages | Read | Finds messages containing the given text in every conversation you can read, newest first. |
| `set_character` | Change your character | Write | Sets how your character looks in the office: face, hairstyle, headwear, upper body, lower body and shoes. |
| `set_status` | Set your status | Write | Sets your status for everyone in the office: available, busy, dnd or away. |
| `update_approval_rates` | Change approval rates | Write | Sets the percent of votes each kind of public proposal needs to pass; 0 applies proposals at once. |
| `update_branding_settings` | Change branding | Write | Sets the office's name, colors and sign-in layout; the logo stays. |
| `update_registration_settings` | Change registration settings | Write | Sets the role new members get when they join the office. |
| `update_spotify_connection` | Change what you share from Spotify | Write | Turns sharing the song you are playing on or off, and adds a Jam invite to it or removes it with null. |

## Events

| Event | Description |
|---|---|
| `northstar.meeting.ended` | The last person left a meeting. |
| `northstar.meeting.started` | The first person joined a meeting. |
| `northstar.message.posted` | Someone posted a chat message. |
| `northstar.presence.changed` | Someone set their status. |
