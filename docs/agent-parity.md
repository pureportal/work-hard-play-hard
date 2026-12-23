# Agent parity: northstar

| Layer | Count |
|---|---|
| Task tools | 0 |
| Operations listed as tools | 30 |
| Operations reachable through the catalog | 3 |
| View operations | 0 |
| Excluded operations | 37 |
| Operations in total | 70 |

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
| `refresh_plan` | Buying and paying for a plan happens in the app |
| `restore_plan` | Buying and paying for a plan happens in the app |
| `list_plan_offers` | Buying and paying for a plan happens in the app |
| `start_plan_checkout` | Buying and paying for a plan happens in the app |
| `get_plan_checkout` | Buying and paying for a plan happens in the app |
| `create_google_play_purchase_ids` | Buying and paying for a plan happens in the app |
| `disconnect_spotify` | Only the person connects and disconnects their Spotify account |
| `authorize_spotify_connection` | Only the person connects and disconnects their Spotify account |
| `get_spotify_settings` | The Spotify app decides how everyone in the office connects Spotify |
| `update_spotify_settings` | The Spotify app decides how everyone in the office connects Spotify |
| `get_github_connection` | Only the person connects and disconnects their GitHub account |
| `disconnect_github` | Only the person connects and disconnects their GitHub account |
| `authorize_github_connection` | Only the person connects and disconnects their GitHub account |
| `list_github_repositories` | The PR tray opens when you stand at it in the office |
| `get_github_tray` | The PR tray opens when you stand at it in the office |
| `get_github_settings` | GitHub settings hold a client secret |
| `update_github_settings` | GitHub settings hold a client secret |
| `update_whiteboard` | Boards are used by standing at them in the office |
| `upload_whiteboard_image` | Binary image upload |
| `add_checklist_item` | Boards are used by standing at them in the office |
| `remove_checklist_item` | Boards are used by standing at them in the office |
| `update_checklist_item` | Boards are used by standing at them in the office |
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
- `refresh_plan`
- `restore_plan`
- `list_plan_offers`
- `start_plan_checkout`
- `get_plan_checkout`
- `create_google_play_purchase_ids`
- `get_spotify_connection`
- `disconnect_spotify`
- `update_spotify_connection`
- `authorize_spotify_connection`
- `play_spotify_song`
- `get_spotify_settings`
- `update_spotify_settings`
- `disconnect_github`
- `authorize_github_connection`
- `list_github_repositories`
- `get_github_tray`
- `delete_webhook_subscription`
- `list_webhook_deliveries`
- `redeliver_webhook_delivery`
