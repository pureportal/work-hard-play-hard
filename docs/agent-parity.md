# Agent parity: northstar

| Layer | Count |
|---|---|
| Task tools | 0 |
| Operations listed as tools | 19 |
| Operations reachable through the catalog | 2 |
| View operations | 0 |
| Excluded operations | 8 |
| Operations in total | 29 |

## Excluded

| Operation | Reason |
|---|---|
| `get_game_guide` | Progress through the Northstar app's guided tour only matters to the app |
| `set_game_guide` | Progress through the Northstar app's guided tour only matters to the app |
| `list_connected_apps` | Only the person manages which apps can act for them |
| `list_connected_app_tool_calls` | Only the person manages which apps can act for them |
| `revoke_connected_app` | Only the person manages which apps can act for them |
| `create_access_token` | Only the person manages which apps can act for them |
| `get_authorization_request` | Only the person manages which apps can act for them |
| `decide_authorization_request` | Only the person manages which apps can act for them |

## Not used by any UI

- `get_me`
- `list_members`
- `get_member`
- `list_rooms`
- `get_room`
- `list_conversations`
- `get_conversation`
- `list_messages`
- `search_messages`
- `get_message`
- `list_meetings`
- `get_meeting`
- `list_connected_app_tool_calls`
- `delete_webhook_subscription`
- `list_webhook_deliveries`
- `redeliver_webhook_delivery`
