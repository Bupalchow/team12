# Call Me Alert Assistant - Apps Script layer

Apps Script is the only component that touches Gmail, Calendar, Meet, Chat and Sheets. The Next.js app calls it as a web app over HTTPS. Every request is `POST` JSON `{token, action, params}`. Every response is `{ok:true,data}` or `{ok:false,error}`.

## Setup

1. Create a project at script.google.com (sign in as the mailbox owner who will send invites).
2. Project Settings: tick "Show appsscript.json", then paste `appsscript.json`. Paste each `.gs` file (or `clasp push` this folder). The Calendar advanced service v3 is enabled by the manifest; if prompted, enable it under Services. Adjust `timeZone` in the manifest (it drives the 9-18 business hours).
3. Project Settings > Script Properties, add:

| Property | Notes |
|---|---|
| `API_TOKEN` | long random string; Next.js sends it as `token`; also the HMAC key for button links |
| `NEXT_APP_URL` | e.g. `https://app.example.com` (no trailing slash) |
| `NEXT_APP_TOKEN` | token Next.js expects on `/api/callbacks/tick` |
| `CHAT_WEBHOOK_AGENT`, `CHAT_WEBHOOK_MANAGER` | Chat webhook URLs (step 7) |
| `SUPPORT_MAILBOX_LABEL` | default `support` |
| `INTERNAL_DOMAINS` | optional, comma list (e.g. `mycompany.com`); defaults to the deploying user's domain. Senders in these domains, or in Escalation_Directory, are `outbound` |
| `SHEET_ID` | optional; `setup()` creates the sheet and sets it |
| `dryRun` | `true` makes createMeeting / sendEmail / Chat return what they would do, no side effects |

4. Run `setup()` in the editor. It creates the spreadsheet (SLA_Policy, Escalation_Directory, Callback_Ledger, Audit_Log) and seeds SLA P1=1h, P2=4h, P3=24h and a placeholder directory row. Edit the directory row to real emails.
5. Grant scopes when prompted (run `testEmail` or `setup` once).
6. Deploy > New deployment > Web app: Execute as **Me**, Who has access **Anyone**. Copy the `/exec` URL. Re-deploy a new version after code changes. Then run `installTriggers()` once.
7. Chat: open a space > Apps & integrations > Webhooks > add webhook; copy the URL into the property. Do this for the agent space and the manager space.
8. Create the Gmail label (`support`) and apply it (filter) to support mail.
9. Test:

```
curl -L -X POST "$EXEC_URL" -H "Content-Type: application/json" \
  -d '{"token":"'$API_TOKEN'","action":"getSlaPolicy","params":{}}'
```
(`-L` is needed because Apps Script redirects the response. Keep the POST body when following; curl `-L` with `-X POST` does this.) Also run `testFreeBusy`, `testChatCard`, `testCreateMeeting`, `testEmail` from the editor (set `dryRun=true` first to rehearse).

## Actions

All take `params` as shown; all return `data` as shown inside `{ok:true,data}`.

| Action | params | data |
|---|---|---|
| `listSupportMessages` | `{sinceISO, label?}` | array of `{messageId, threadId, caseId, subject, from, to, cc, date, direction, body}` (max 50 threads, body max 4000 chars, quoted history stripped) |
| `createDraft` | `{to, subject, body, threadId?}` | `{draftId, threadId, messageId}` |
| `sendEmail` | `{to, subject, body, cc?, htmlBody?}` | `{sent:true,to,subject}` (dry run: `{dryRun:true,wouldSend}`) |
| `freeBusy` | `{emails[], startISO, endISO}` | `{busy:{email:[{startISO,endISO}]}, proposedSlots:[{startISO,endISO}] (<=3, 30 min), timeZone, errors?}` |
| `findMeeting` | `{attendees[], caseId?, windowStartISO, windowEndISO}` | `{found, event:{id,title,startISO,endISO,meetLink,attendees,matchReason}\|null}` |
| `createMeeting` | `{title, description, startISO, endISO, attendees[], caseId}` | `{eventId, meetLink, htmlLink, deduped}` (when `deduped:true` also `startISO, endISO` of the existing event) |
| `updateMeeting` | `{eventId?, caseId?, startISO, endISO, reason?}` (eventId, else found by caseId) | `{eventId, meetLink, htmlLink, previousStartISO, previousEndISO, startISO, endISO, updated:true}`; dry run `{dryRun:true, wouldUpdate, ...}`; no event: `{ok:false,error}`. Sends updates to all attendees, keeps Meet link |
| `listRecentEvents` | `{sinceISO}` | array of `{id,title,startISO,endISO,meetLink,attendees,description,caseId,status,createdISO,updatedISO,organizer}` (Meet events only) |
| `sendAgentCard` | `{alert:{alertId,caseId,severity,direction,quote,deadlineISO,reasoning,proposedSlots[]}}` | `{posted:true,messageName}` |
| `sendManagerBrief` | `{brief:{alertId,caseId,agentEmail,managerEmail?,clientEmail,quote,deadlineISO,minutesOverdue,agentAvailability,summary?,reassignmentOptions:[{label,email?,url?}]}}` | `{chat:{...}, email:{...}}` |
| `sendChatText` | `{webhook:"agent"\|"manager", text}` | `{posted:true,messageName}` |
| `appendAudit` | `{alertId, caseId, event, actor, detail}` | `{appended:true,timestamp}` |
| `upsertLedgerRow` | `{alert:{alertId,caseId,severity,direction,quote,deadlineISO,status,agentEmail,clientEmail,meetLink,createdAt,resolvedBy}}` | `{alertId, op:"inserted"\|"updated", row}` (omitted fields keep old values; `updatedAt` auto) |
| `getSlaPolicy` | `{}` | `[{priority:"P1",hours:1},...]` |
| `getEscalationDirectory` | `{}` | `[{agentEmail,managerEmail,managerChatWebhook}]` |

Example:

```json
POST {"token":"...","action":"createMeeting","params":{"title":"Callback","description":"Client call","startISO":"2026-12-07T15:00:00Z","endISO":"2026-12-07T15:30:00Z","attendees":["agent@co.com","client@x.com"],"caseId":"CASE-1042"}}
-> {"ok":true,"data":{"eventId":"abc","meetLink":"https://meet.google.com/xxx-yyyy-zzz","htmlLink":"https://calendar.google.com/...","deduped":false}}
-> error: {"ok":false,"error":"Unauthorized"}
```

### Tick push
`pushTick` (every minute) POSTs `{token: NEXT_APP_TOKEN, sinceISO, newMessages:[...], recentEvents:[...]}` to `NEXT_APP_URL/api/callbacks/tick`. The cursor `LAST_PUSH_ISO` only advances on a 2xx, so Next.js must dedupe by `messageId` / event `id`+`updatedISO`.

### Button links
`NEXT_APP_URL/api/callbacks/action?alertId=..&op=approve|edit|dismiss&sig=<hex>` where `sig = HMAC-SHA256(alertId + op, API_TOKEN)` hex (plain string concatenation). Manager reassign links use `op=reassign:<email>` so the email is covered by the signature (unless you pass your own `url` in the option). Verify the sig server-side with a constant-time compare, and also enforce single use / expiry via the ledger.

## Security notes
- Web app access is "Anyone", so the `API_TOKEN` is the only gate. Use 32+ random bytes; rotate by changing the property (and Next.js env) and the HMAC links in flight become invalid.
- Tokens are compared without early exit; nothing secret is logged. Script Properties hold all secrets; none are in code.
- Chat webhook URLs contain a key: treat as secrets.
- Chat button links are GET links: the Next.js handler should show a confirm page before mutating state (link prefetchers) and check the HMAC.
- The script runs as the deploying user: it reads that user's labelled mail and sends invites as them. Use a dedicated service mailbox.
- Quotas: ~20k emails/day (Workspace 1,500 consumer), UrlFetch 20k/day, trigger runtime 90 min/day consumer. Every-minute polling is cheap since searches use `after:` and cap at 50 threads.
- `freeBusy` only sees calendars shared with the deploying user (free/busy visibility within the Workspace domain).
