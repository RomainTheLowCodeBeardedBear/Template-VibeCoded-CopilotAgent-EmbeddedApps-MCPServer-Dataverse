# Skill: Dataverse OData - Integration from an MCP Server

> Reference for connecting a Node.js MCP Server to Microsoft Dataverse through OData v4. Interactive browser auth, CRUD, filters. Based on SNCFTrainAgentV3.

> **Note:** The table and column names in this document (`cr457_...`) are those from the demo environment. In your project, replace `cr457_` with your own organization prefix and adapt the column names to your table - they match what Dataverse generates automatically.

---

## Overview

```
MCP Server (Node.js)
      │
      │ HTTP OData v4
      ▼
Dataverse Web API
https://{org}.crm{N}.dynamics.com/api/data/v9.2/
      │
      ▼
Custom table (e.g. cr457_travelagentdemo_demands)
```

---

## 1. Authentication - InteractiveBrowserCredential

This approach opens a browser popup for Azure AD login. It uses the **public MSAL client** built into Azure Identity - **no need to create a dedicated App Registration with a secret**.

### Recommended mode: persistent cache (silent)

With `@azure/identity-cache-persistence`, the token is stored in the **Windows Credential Manager** (or Keychain on macOS). The popup only appears on first launch, then refresh is **automatic and silent** (~90 days before the refresh token expires).

```typescript
import { InteractiveBrowserCredential, useIdentityPlugin } from '@azure/identity';
import { cachePersistencePlugin } from '@azure/identity-cache-persistence';

// Enable persistent cache (Windows Credential Manager / macOS Keychain)
useIdentityPlugin(cachePersistencePlugin);

const DATAVERSE_URL = process.env.DATAVERSE_URL;
const TENANT_ID = process.env.DATAVERSE_TENANT_ID;
const TABLE = process.env.DATAVERSE_TABLE;

let credential: InteractiveBrowserCredential | null = null;

function getCredential(): InteractiveBrowserCredential {
  if (!credential) {
    credential = new InteractiveBrowserCredential({
      tenantId: TENANT_ID,
      redirectUri: 'http://localhost:8401',
      tokenCachePersistenceOptions: { enabled: true },
    });
  }
  return credential;
}

async function getToken(): Promise<string> {
  const token = await getCredential().getToken(`${DATAVERSE_URL}/.default`);
  return token.token;
}
```

Installation:
```bash
npm install @azure/identity @azure/identity-cache-persistence
```

> ⚠️ **Environment variables:** `DATAVERSE_URL`, `DATAVERSE_TENANT_ID`, and `DATAVERSE_TABLE` must be defined in `mcp-server/.env`. No hardcoded fallback. See `.env.sample` for the format.

### Alternative mode: without persistent cache

Without the cache plugin, the browser popup reappears every time the MCP server restarts (every F5). The token is only kept in memory for the duration of the session.

```typescript
import { InteractiveBrowserCredential } from '@azure/identity';

// Same code as above, but WITHOUT:
// - import cachePersistencePlugin
// - useIdentityPlugin(cachePersistencePlugin)
// - tokenCachePersistenceOptions
```

### How it works

`InteractiveBrowserCredential` uses a **public Azure AD application** (MSAL client_id) already registered by Microsoft. It does not need a client secret. The `redirectUri` (`http://localhost:8401`) must be registered in that public app.

**For a standard M365 tenant:** the `http://localhost` URI (without port) is often already allowed in the public MSAL app. If not, and if you have access to the Azure Portal:
- Look for the "Microsoft Power Apps" App Registration or create a "Public client / Native" App Registration
- Add `http://localhost:8401` to **Redirect URIs** ("Authentication" tab → "Mobile and desktop applications")

### ⚠️ Auth pitfalls
- `redirectUri` must use a port **different** from the MCP port (3001). Use 8401 or another free port.
- With the persistent cache, the popup appears only on the **first launch**. Later runs are silent.
- Without the persistent cache, the popup appears every time the server restarts.
- If the token expires or is revoked, the popup appears again automatically.
- To switch accounts: delete the entry from Windows Credential Manager (search for "msal" or "azure").
- **Error `800608ad`**: see the dedicated section at the bottom of this document.

---

## 2. Base headers

```typescript
const HEADERS_BASE = {
  Accept: 'application/json',
  'OData-MaxVersion': '4.0',
  'OData-Version': '4.0',
  'Content-Type': 'application/json',
};

async function getHeaders() {
  const token = await getToken();
  return {
    ...HEADERS_BASE,
    Authorization: `Bearer ${token}`,
  };
}
```

---

## 3. Dataverse API URL

```
Base URL : {DATAVERSE_URL}/api/data/v9.2/
Table    : {DATAVERSE_URL}/api/data/v9.2/{tableName}
Record   : {DATAVERSE_URL}/api/data/v9.2/{tableName}({id})
```

The table name is the **plural logical name** of the Dataverse table, for example: `cr457_travelagentdemo_demands`.

---

## 4. Column naming - critical pitfall

Column names in OData requests are the Dataverse **logical names**, not the display names.

> ⚠️ **Adapt columns to your environment**: the examples below use the `cr457_` prefix from the demo environment. Your columns will use a different prefix (for example: `crf5a_`, `new_`...). To get your logical names: in [make.powerapps.com](https://make.powerapps.com), open your table > **Columns** > **Export columns** (CSV). Give that CSV to an AI so it can automatically replace the names in the code (`mcp-server.ts`, HTML widgets).

| Display name | Logical name (in OData) |
|---|---|
| Departure station | `cr457_departure_station` |
| Arrival station | `cr457_arrival_station` |
| Travel date | `cr457_travel_date` |
| Collaborator email | `cr457_collaborator_email` |
| Status | `statuscode` |
| Creation date | `createdon` |
| Record ID | `cr457_travelagentdemo_demandsid` |

**Find the real names**: in Power Apps → Tables → select the table → columns → copy the "Name" field (not the "Display name").

### ⚠️ System columns have special names
- Primary key: `{prefix}_{tablename}id` (for example: `cr457_travelagentdemo_demandsid`)
- Creation date: `createdon` (no prefix)
- Modified on: `modifiedon`
- Status: `statecode` (active/inactive) and `statuscode` (status reason)

---

## 5. LIST - retrieve records

```typescript
export async function listDemands(emailFilter?: string) {
  const headers = await getHeaders();
  let url = `${DATAVERSE_URL}/api/data/v9.2/${TABLE}`;

  // Select columns (avoid loading everything)
  const select = [
    'cr457_travelagentdemo_demandsid',
    'cr457_departure_station',
    'cr457_arrival_station',
    'cr457_travel_date',
    'cr457_collaborator_email',
    'createdon',
  ].join(',');

  url += `?$select=${select}&$orderby=createdon desc`;

  // Optional filter
  if (emailFilter) {
    const escaped = emailFilter.replace(/'/g, "''"); // escape apostrophes
    url += `&$filter=cr457_collaborator_email eq '${escaped}'`;
  }

  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`Dataverse list failed: ${res.status}`);
  return res.json() as Promise<{ value: Record<string, unknown>[] }>;
}
```

---

## 6. CREATE - create a record

```typescript
export async function createDemand(data: {
  from: string; to: string; date: string;
  departure: string; arrival: string;
  train?: string; email: string;
}) {
  const headers = await getHeaders();

  const body = {
    cr457_departure_station:  data.from,
    cr457_arrival_station:    data.to,
    cr457_travel_date:        data.date,
    cr457_departure_time:     data.departure,
    cr457_arrival_time:       data.arrival,
    cr457_train_number:       data.train ?? '',
    cr457_collaborator_email: data.email,
  };

  const res = await fetch(`${DATAVERSE_URL}/api/data/v9.2/${TABLE}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Dataverse create failed: ${res.status} - ${errText}`);
  }

  // Dataverse returns 204 No Content on successful creation
  // The ID is in the OData-EntityId header
  const entityId = res.headers.get('OData-EntityId');
  const id = entityId?.match(/\(([^)]+)\)/)?.[1] ?? null;
  return { id };
}
```

---

## 7. UPDATE - update a record

```typescript
export async function updateDemand(id: string, data: Partial<{
  from: string; to: string; date: string; email: string;
}>) {
  const headers = await getHeaders();

  const body: Record<string, string> = {};
  if (data.from)  body.cr457_departure_station  = data.from;
  if (data.to)    body.cr457_arrival_station    = data.to;
  if (data.date)  body.cr457_travel_date        = data.date;
  if (data.email) body.cr457_collaborator_email = data.email;

  const res = await fetch(`${DATAVERSE_URL}/api/data/v9.2/${TABLE}(${id})`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Dataverse update failed: ${res.status} - ${errText}`);
  }
  // 204 No Content = success
}
```

---

## 8. Date formatting

Dataverse expects **ISO 8601 UTC** dates for DateTime columns:

```typescript
// Date only (no time)
const dateOnly = new Date('2026-05-05').toISOString(); // "2026-05-05T00:00:00.000Z"

// Be careful: "travel_date" dates can be stored as a plain string
// depending on the column configuration (Date Only vs DateTime)
// Check the column type in Power Apps
```

---

## 9. Dataverse error handling

```typescript
if (!res.ok) {
  const errText = await res.text();
  let errMsg = `HTTP ${res.status}`;
  try {
    const errJson = JSON.parse(errText);
    errMsg = errJson?.error?.message ?? errMsg;
  } catch (_) {}
  throw new Error(errMsg);
}
```

Dataverse errors look like this:
```json
{
  "error": {
    "code": "0x80060891",
    "message": "The column 'xxx' doesn't exist..."
  }
}
```

---

## 10. Dependencies

```json
{
  "dependencies": {
    "@azure/identity": "^4.13.1"
  }
}
```

Only `@azure/identity` is required. `node-fetch` is not needed with Node.js 18+ (native fetch).

---

## 11. Create the Dataverse table (prerequisite)

Before integrating Dataverse into the code, you need to create the table in Power Apps.

### Steps in Power Apps
1. Go to [make.powerapps.com](https://make.powerapps.com)
2. Select the target environment
3. **Tables** → **New table** → Give it a name (for example: "Travel Agent Demands")
4. For each column: **+ Add a column** → choose the type

### Common column types

| Need | Power Apps type |
|--------|----------------|
| Short text (city, email, train number) | **Text line** |
| Date + time | **Date and time** |
| Date only | **Date only** |
| Integer number | **Whole number** |
| Status (fixed choice) | **Choice** |

### Find a column's logical name

The logical name (used in OData) is different from the display name:
- Power Apps → Tables → select the table → **Columns**
- "Name" column = logical name (for example: `cr457_departure_station`)
- "Display name" column = what the user sees (for example: "Departure station")

**Logical name format:** `{publisher_prefix}_{column_name}`
- `publisher_prefix` is defined by your solution publisher (for example: `cr457`)
- It is visible in Power Apps → **Solutions** → your publisher → **Prefix**

### Table name in OData

The OData name is the table's **plural logical name**. To find it:
- Power Apps → Tables → select the table → **Advanced settings**
- Look for "Plural logical name" (for example: `cr457_travelagentdemo_demands`)

---

## 12. Error `800608ad` - Dataverse access denied

**Error message:**
```
Microsoft.Crm.CrmException: 800608ad
http://go.microsoft.com/fwlink/?LinkID=398563&error=Microsoft.Crm.CrmException%3a800608ad&client=platform
```

**Cause:** The authenticated account does **not have sufficient permissions** on the Dataverse table or environment. This is not a code issue - it is a security role issue.

**Solutions:**

1. **Check security roles in Power Apps:**
   - [make.powerapps.com](https://make.powerapps.com) → **Settings** → **Users + permissions** → **Security roles**
   - The user must have a role with Create/Read/Write access on the relevant table

2. **Assign the "System Customizer" or "System Administrator" role** for development/test use

3. **Check the environment:** make sure the Dataverse URL points to the environment where the table exists (not another tenant/env)

4. **Check that the account is a member of the environment:**
   - Power Platform Admin Center → Environments → select the env → **Users**
   - The account must appear in the list

