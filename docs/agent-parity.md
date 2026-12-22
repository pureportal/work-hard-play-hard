# Agent parity: northstar

| Layer | Count |
|---|---|
| Task tools | 0 |
| Operations listed as tools | 27 |
| Operations reachable through the catalog | 2 |
| View operations | 0 |
| Excluded operations | 15 |
| Operations in total | 44 |

## Excluded

| Operation | Reason |
|---|---|
| `post_image` | Binary image upload |
| `get_game_guide` | Progress through the Northstar app's guided tour only matters to the app |
| `set_game_guide` | Progress through the Northstar app's guided tour only matters to the app |
| `upload_logo` | Binary image upload |
| `get_sign_in_connection` | Sign-in providers hold a client secret and decide how people sign in |
| `save_sign_in_connection` | Sign-in providers hold a client secret and decide how people sign in |
| `remove_sign_in_connection` | Sign-in providers hold a client secret and decide how people sign in |
| `get_step_up_methods` | Confirming who you are stays with the person |
| `list_connected_app_alerts` | Only the person manages which apps can act for them |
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
- `get_registration_settings`
- `update_registration_settings`
- `get_branding_settings`
- `update_branding_settings`
- `upload_logo`
- `remove_logo`
- `remove_sign_in_connection`
- `get_step_up_methods`
- `delete_webhook_subscription`
- `list_webhook_deliveries`
- `redeliver_webhook_delivery`
