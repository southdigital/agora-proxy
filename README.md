# agora-proxy

A Netlify serverless function that accepts a contact form submission and creates
(or updates) a contact in HubSpot CRM using a Private App token.

## Form fields → HubSpot properties

| Form field                                                       | HubSpot property            | Type     |
| --------------------------------------------------------------- | --------------------------- | -------- |
| Full Name                                                       | `firstname` + `lastname`    | standard |
| Company                                                         | `company`                   | standard |
| Work Email                                                      | `email`                     | standard |
| Your role                                                       | `jobtitle`                  | standard |
| Where do you sit in the value chain?                            | `value_chain_position`      | custom   |
| What workflow consumes the most operational time for your team? | `top_operational_workflow`  | custom   |

`Full Name` is split on the first space: first word → `firstname`, the rest → `lastname`.

## Setup

### 1. Add the token

In **Netlify → Site settings → Environment variables**, add:

```
HUBSPOT_PRIVATE_APP_TOKEN = pat-xxxxxxxx
```

(Optional) `ALLOWED_ORIGIN` — restricts CORS to your site, e.g. `https://yoursite.com`.
Defaults to `*`.

### 2. Create the two custom HubSpot properties (one time)

The standard properties already exist in HubSpot. The two open-ended questions do
not, so run:

```bash
HUBSPOT_PRIVATE_APP_TOKEN=pat-xxxx npm run setup:hubspot
```

This needs the `crm.schemas.contacts.write` scope on the Private App (your read/write
token already covers it).

## Required Private App scopes

- `crm.objects.contacts.read`
- `crm.objects.contacts.write`
- `crm.schemas.contacts.write` (for the one-time property setup)

## Endpoint

```
POST /api/submit-contact
Content-Type: application/json

{
  "fullName": "Jane Doe",
  "company": "Acme",
  "workEmail": "jane@acme.com",
  "role": "Head of Ops",
  "valueChain": "Distribution",
  "topWorkflow": "Order reconciliation"
}
```

Responses:

- `200 { ok: true, contactId }` — created (or `updated: true` if the email already existed)
- `400` — missing/invalid fields
- `500` / `502` — server or HubSpot error

The function also accepts `application/x-www-form-urlencoded` bodies.

## Local development

```bash
npm install -g netlify-cli   # if not installed
HUBSPOT_PRIVATE_APP_TOKEN=pat-xxxx netlify dev
```

Then open the form at the local URL, or POST directly to
`/.netlify/functions/submit-contact`.
