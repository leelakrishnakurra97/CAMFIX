# CAMFIX API Reference

All endpoints return JSON (`{ success: boolean, ... }`). Protected routes expect `Authorization: Bearer <jwt>`.

## Public Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Checks database connectivity (`200 ok` or `503 error`). |
| `GET` | `/api/config` | Returns non-sensitive runtime config (`{ demoMode }`). |
| `POST` | `/api/auth/register` | Public signup (rate-limited). Always creates role `STUDENT`. Body: `{ name, email, password (min 8) }`. |
| `POST` | `/api/auth/login` | Authenticates user (rate-limited). Returns `{ token, user }`. |

## Authenticated Endpoints

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| `GET` | `/api/auth/me` | Any | Returns current authenticated user profile. |
| `GET` | `/api/buildings` | Any | Building, floor, and room hierarchy. |
| `POST` | `/api/buildings` | `ADMIN` | Create building. |
| `POST` | `/api/buildings/:id/floors` | `ADMIN` | Create floor under building. |
| `POST` | `/api/buildings/floors/:floorId/rooms` | `ADMIN` | Create room under floor. |
| `GET` | `/api/assets` | Any | List campus assets with location details. |
| `GET` | `/api/assets/qr/:qrCode` | Any | Resolve QR code or Asset ID to building/floor/room/asset context. |
| `GET` | `/api/assets/:assetId/qr.png` | Any | Generate and return the asset QR code PNG dynamically (survives restarts without disk storage). |
| `POST` | `/api/assets` | `ADMIN` | Create asset (returns dynamic `qr_image_url`). |
| `PATCH` | `/api/assets/:id/status` | `ADMIN` | Enable or disable asset (`{ is_active: boolean }`). |
| `POST` | `/api/issues` | Any | Submit issue (JSON or `multipart/form-data` with optional `image`, JPEG/PNG/WEBP, max 5 MB). Runs priority, duplicate, auto-assignment, and SLA engines. |
| `GET` | `/api/issues` | Any | List issues with filters (`status`, `priority`, `category`, `building_id`, `team_id`, `sla`, `search`). `STUDENT` is always scoped to own issues. |
| `GET` | `/api/issues/:id` | Any | Issue detail, timeline, and linked duplicates. `STUDENT` can view only own issues (`403` otherwise). |
| `PATCH` | `/api/issues/:id/status` | `MAINTENANCE`, `ADMIN` | Update status/priority/assignment, upload `resolution_image`, or attach safe `https://` `resolution_url`. `RESOLVED` moves issue to `AWAITING_VERIFICATION` and sets `resolved_at`. |
| `POST` | `/api/issues/:id/verify` | `STUDENT` | Owner confirms (`confirmed: true` -> `CLOSED`) or rejects (`confirmed: false, reopen_reason` -> `REOPENED`) when status is `AWAITING_VERIFICATION`. |
| `GET` | `/api/assignments` | `MAINTENANCE`, `ADMIN` | List issue assignments. |
| `POST` | `/api/assignments` | `ADMIN` | Manually assign team or staff technician to an issue. |
| `GET` | `/api/sla/rules` | Any | List SLA rules. |
| `POST` | `/api/sla/rules` | `ADMIN` | Create or update an SLA rule (`warning_hours < resolution_hours`). |
| `GET` | `/api/sla/breaches` | `MAINTENANCE`, `ADMIN` | List active issues past `sla_deadline`. |
| `GET` | `/api/notifications` | Any | List current user's latest 30 notifications and unread count. |
| `PATCH` | `/api/notifications/:id/read` | Any | Mark one notification (or `all`) read for current user. |
| `GET` | `/api/users` | `MAINTENANCE`, `ADMIN` | `ADMIN` gets full roster with emails; `MAINTENANCE` gets staff roster without personal emails. |
| `POST` | `/api/users` | `ADMIN` | Create `STUDENT`, `MAINTENANCE`, or `ADMIN` account. |
| `GET` | `/api/users/teams` | Any | List maintenance teams. |
| `PUT` | `/api/users/:id/team` | `ADMIN` | Assign or clear a user's maintenance team. |
| `GET` | `/api/analytics/dashboard` | `MAINTENANCE`, `ADMIN` | KPIs (including computed `avgResolutionHours` or `null`), category/building counts, and 14-day trend. |
| `GET` | `/api/analytics/campus-map` | Any | Campus map with active counts. `STUDENT` sees only aggregate counts and their own issue details. |

## Error Codes

- `400` Validation error, invalid ID/URL/enum, spoofed image content, or invalid JSON.
- `401` Missing, invalid, or expired Bearer token.
- `403` Role or ownership check failed.
- `404` Resource or API endpoint not found.
- `409` Duplicate unique value (email/asset) or invalid workflow state transition.
- `413` Uploaded file exceeded `UPLOAD_MAX_MB` limit.
- `429` Rate limit exceeded.
