# Dataverse integration in an MCP Server (Node.js / TypeScript)

> **Goal:** Read from and write to Dataverse tables from a TypeScript MCP server,
> to allow an M365 Copilot agent to manage business data (for example: travel requests).

---

## Target architecture

```
M365 Copilot (chat)
  ↓ calls an MCP tool
MCP Server (Express + TypeScript)
  ↓ MSAL Client Credentials (service principal)
Dataverse Web API (OData v9.2)
  ↓ Power Platform table (e.g. cr_demandevoyage)
Dataverse Environment (Power Platform)
```

---

## 1. Prerequisites & Azure / Power Platform setup

### 1.1 Register an application in Azure AD

1. **Azure Portal** → Azure Active Directory → App registrations → **New registration**
2. Name: e.g. `sncf-agent-dataverse`
3. Supported account types: **Single tenant**
4. No Redirect URI (daemon app)
5. Write down the **Application (client) ID** and **Directory (tenant) ID**

6. **Certificates & secrets** → New client secret → copy the value immediately

7. **API permissions** → Add permission → **Dynamics CRM** → Delegated → `user_impersonation`
   → then **Grant admin consent**

### 1.2 Create an Application User in Dataverse (no license required)

> ⚠️ Application Users (service principals) **do not require a Power Platform license**.

1. **Power Platform Admin Center** → Environments → \[your env\] → Settings → Users + permissions → **Application users**
2. **New app user** → select the registered Azure AD app
3. Assign a **Security Role**: `Basic User` at minimum + custom role depending on needs
   (for example: Read/Write on your custom tables)

### 1.3 Find your Dataverse environment URL

In Power Platform Admin Center → Environments → \[your env\] → **Environment URL**:
```
https://yourorg.crm.dynamics.com
```

---

## 2. MCP Server configuration

### 2.1 Environment variables (`.env`)

```env
# Dataverse
DATAVERSE_URL=https://yourorg.crm.dynamics.com
DATAVERSE_TENANT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
DATAVERSE_CLIENT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
DATAVERSE_CLIENT_SECRET=your_client_secret_here

# SNCF API
SNCF_API_KEY=your_sncf_key_here
PORT=3978
```

### 2.2 Dependencies to add

```bash
npm install @azure/msal-node
npm install --save-dev @types/node
```

`package.json` - add to `dependencies`:
```json
"@azure/msal-node": "^2.0.0"
```

---

## 3. TypeScript code - Dataverse layer

### 3.1 `src/dataverse-client.ts` - Auth + generic client

```typescript
import { ConfidentialClientApplication } from '@azure/msal-node';

const DATAVERSE_URL    = process.env.DATAVERSE_URL    ?? '';
const TENANT_ID        = process.env.DATAVERSE_TENANT_ID    ?? '';
const CLIENT_ID        = process.env.DATAVERSE_CLIENT_ID    ?? '';
const CLIENT_SECRET    = process.env.DATAVERSE_CLIENT_SECRET ?? '';

const API_VERSION = 'v9.2';
const BASE_API    = `${DATAVERSE_URL}/api/data/${API_VERSION}`;

// ── MSAL client (service principal / client credentials) ──
const msalApp = new ConfidentialClientApplication({
  auth: {
    clientId:     CLIENT_ID,
    authority:    `https://login.microsoftonline.com/${TENANT_ID}`,
    clientSecret: CLIENT_SECRET,
  },
});

async function getToken(): Promise<string> {
  const result = await msalApp.acquireTokenByClientCredential({
    scopes: [`${DATAVERSE_URL}/.default`],
  });
  if (!result?.accessToken) throw new Error('Dataverse: token acquisition failed');
  return result.accessToken;
}

function dvHeaders(token: string): Record<string, string> {
  return {
    Authorization:    `Bearer ${token}`,
    Accept:           'application/json',
    'Content-Type':   'application/json; charset=utf-8',
    'OData-MaxVersion': '4.0',
    'OData-Version':    '4.0',
  };
}

// ── Generic CRUD ──────────────────────────────────────────

/** Read records with OData filter/select/orderby */
export async function dvQuery<T = Record<string, unknown>>(
  entitySet: string,
  options?: {
    select?:  string;   // e.g. "cr_titre,cr_statut,cr_date"
    filter?:  string;   // e.g. "cr_statut eq 'In Progress'"
    orderby?: string;   // e.g. "createdon desc"
    top?:     number;
    expand?:  string;   // e.g. "cr_demandeur($select=fullname)"
  },
): Promise<T[]> {
  const token = await getToken();
  const params = new URLSearchParams();
  if (options?.select)  params.set('$select',  options.select);
  if (options?.filter)  params.set('$filter',  options.filter);
  if (options?.orderby) params.set('$orderby', options.orderby);
  if (options?.top)     params.set('$top',     String(options.top));
  if (options?.expand)  params.set('$expand',  options.expand);

  const url = `${BASE_API}/${entitySet}${params.size ? '?' + params : ''}`;
  const res = await fetch(url, { headers: dvHeaders(token) });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Dataverse GET ${entitySet} - ${res.status}: ${err}`);
  }
  const data = await res.json() as { value: T[] };
  return data.value;
}

/** Read a record by GUID */
export async function dvGet<T = Record<string, unknown>>(
  entitySet: string,
  id: string,
  select?: string,
): Promise<T> {
  const token = await getToken();
  const qs = select ? `?$select=${encodeURIComponent(select)}` : '';
  const url = `${BASE_API}/${entitySet}(${id})${qs}`;
  const res = await fetch(url, { headers: dvHeaders(token) });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Dataverse GET ${entitySet}(${id}) - ${res.status}: ${err}`);
  }
  return res.json() as Promise<T>;
}

/** Create a record → returns the created GUID */
export async function dvCreate(
  entitySet: string,
  data: Record<string, unknown>,
): Promise<string> {
  const token = await getToken();
  const res = await fetch(`${BASE_API}/${entitySet}`, {
    method:  'POST',
    headers: { ...dvHeaders(token), Prefer: 'return=representation' },
    body:    JSON.stringify(data),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Dataverse POST ${entitySet} - ${res.status}: ${err}`);
  }
  // The ID is in the OData-EntityId header: ".../entityset(guid)"
  const entityIdHeader = res.headers.get('OData-EntityId') ?? '';
  const match = entityIdHeader.match(/\(([^)]+)\)$/);
  return match?.[1] ?? '';
}

/** Update a record (partial PATCH) */
export async function dvUpdate(
  entitySet: string,
  id: string,
  data: Record<string, unknown>,
): Promise<void> {
  const token = await getToken();
  const res = await fetch(`${BASE_API}/${entitySet}(${id})`, {
    method:  'PATCH',
    headers: dvHeaders(token),
    body:    JSON.stringify(data),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Dataverse PATCH ${entitySet}(${id}) - ${res.status}: ${err}`);
  }
}

/** Delete a record */
export async function dvDelete(entitySet: string, id: string): Promise<void> {
  const token = await getToken();
  const res = await fetch(`${BASE_API}/${entitySet}(${id})`, {
    method:  'DELETE',
    headers: dvHeaders(token),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Dataverse DELETE ${entitySet}(${id}) - ${res.status}: ${err}`);
  }
}
```

### 3.2 `src/dataverse-api.ts` - Business functions (example: travel requests)

```typescript
import { dvQuery, dvGet, dvCreate, dvUpdate } from './dataverse-client.js';

// Prefix of your Power Platform solution (e.g. "cr" or "cus" or your publisher prefix)
const PREFIX = 'cr';

// Table name (entity set = plural logical name)
const TABLE = `${PREFIX}_demandevoyages`;

export interface DemandeVoyage {
  [`${typeof PREFIX}_demandevoyageid`]: string;
  [`${typeof PREFIX}_titre`]:    string;
  [`${typeof PREFIX}_origine`]:  string;
  [`${typeof PREFIX}_destination`]: string;
  [`${typeof PREFIX}_datedepart`]:  string;
  [`${typeof PREFIX}_statut`]:   string;  // "Draft" | "In Progress" | "Approved" | "Rejected"
  createdon?: string;
}

/** List travel requests (optional: filter by status or user) */
export async function listerDemandes(
  statut?: string,
  userId?: string,
): Promise<DemandeVoyage[]> {
  const filters: string[] = [];
  if (statut)  filters.push(`${PREFIX}_statut eq '${statut}'`);
  if (userId)  filters.push(`_${PREFIX}_demandeur_value eq '${userId}'`);

  return dvQuery<DemandeVoyage>(TABLE, {
    select:  `${PREFIX}_demandevoyageid,${PREFIX}_titre,${PREFIX}_origine,${PREFIX}_destination,${PREFIX}_datedepart,${PREFIX}_statut,createdon`,
    filter:  filters.length ? filters.join(' and ') : undefined,
    orderby: 'createdon desc',
    top:     20,
  });
}

/** Get the details of a request */
export async function obtenirDemande(id: string): Promise<DemandeVoyage> {
  return dvGet<DemandeVoyage>(TABLE, id);
}

/** Create a new travel request */
export async function creerDemande(payload: {
  titre:       string;
  origine:     string;
  destination: string;
  dateDepart:  string;  // ISO format: "2026-05-15"
  commentaire?: string;
}): Promise<string> {
  return dvCreate(TABLE, {
    [`${PREFIX}_titre`]:       payload.titre,
    [`${PREFIX}_origine`]:     payload.origine,
    [`${PREFIX}_destination`]: payload.destination,
    [`${PREFIX}_datedepart`]:  payload.dateDepart,
    [`${PREFIX}_statut`]:      'Draft',
    [`${PREFIX}_commentaire`]: payload.commentaire ?? '',
  });
}

/** Update the status of a request */
export async function mettreAJourStatut(
  id:     string,
  statut: 'In Progress' | 'Approved' | 'Rejected' | 'Cancelled',
): Promise<void> {
  return dvUpdate(TABLE, id, { [`${PREFIX}_statut`]: statut });
}
```

---

## 4. Register MCP tools in `mcp-server.ts`

```typescript
import { listerDemandes, creerDemande, mettreAJourStatut } from './dataverse-api.js';

// In createMcpServer():

server.registerTool(
  'listerDemandesVoyage',
  {
    description: 'Lists current travel requests. Can filter by status (Draft, In Progress, Approved, Rejected).',
    inputSchema: {
      statut: z.string().optional().describe("Filter by status: 'Draft' | 'In Progress' | 'Approved' | 'Rejected'"),
    },
  },
  async ({ statut }) => {
    const demandes = await listerDemandes(statut);
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(demandes) }],
      structuredContent: { demandes } as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'creerDemandeVoyage',
  {
    description: 'Creates a new travel request in Dataverse.',
    inputSchema: {
      titre:       z.string().describe('Request title, e.g. "Mission Lyon - Tech Conference"'),
      origine:     z.string().describe('Departure city'),
      destination: z.string().describe('Arrival city'),
      dateDepart:  z.string().describe('Departure date in YYYY-MM-DD format'),
      commentaire: z.string().optional().describe('Travel comment or reason'),
    },
  },
  async (payload) => {
    const id = await creerDemande(payload);
    return {
      content: [{ type: 'text' as const, text: `Request created with ID: ${id}` }],
      structuredContent: { id, statut: 'Draft' } as Record<string, unknown>,
    };
  },
);

server.registerTool(
  'mettreAJourDemandeVoyage',
  {
    description: 'Updates the status of an existing travel request.',
    inputSchema: {
      id:     z.string().describe('Request GUID'),
      statut: z.enum(['In Progress', 'Approved', 'Rejected', 'Cancelled']).describe('New status'),
    },
  },
  async ({ id, statut }) => {
    await mettreAJourStatut(id, statut as any);
    return {
      content: [{ type: 'text' as const, text: `Status updated: ${statut}` }],
      structuredContent: { id, statut } as Record<string, unknown>,
    };
  },
);
```

---

## 5. Create the table in Power Platform

### Via Power Apps Maker Portal

1. **make.powerapps.com** → \[your environment\] → Tables → New table
2. Display name: `Travel request`
3. Logical name: `cr_demandevoyage` (with your publisher prefix)
4. Add the columns:

| Display name | Logical name | Type |
|---|---|---|
| Title | cr_titre | Text (required) |
| Origin | cr_origine | Text |
| Destination | cr_destination | Text |
| Departure date | cr_datedepart | Date only |
| Status | cr_statut | Choice or Text |
| Comment | cr_commentaire | Multiline text |
| Requester | cr_demandeur | Lookup → User |

> ⚠️ To find the exact **entity set** name (plural for the API):
> Table → Settings → **Entity Set Name** - that is what goes in the OData URL.

---

## 6. Useful OData requests

```
# List all records
GET /api/data/v9.2/cr_demandevoyages

# Filter by status
GET /api/data/v9.2/cr_demandevoyages?$filter=cr_statut eq 'In Progress'

# Select columns + sort
GET /api/data/v9.2/cr_demandevoyages?$select=cr_titre,cr_statut&$orderby=createdon desc&$top=10

# Retrieve a record by GUID
GET /api/data/v9.2/cr_demandevoyages(00000000-0000-0000-0000-000000000000)

# Create
POST /api/data/v9.2/cr_demandevoyages
Body: { "cr_titre": "Mission Lyon", "cr_statut": "Draft", ... }

# Update
PATCH /api/data/v9.2/cr_demandevoyages(guid)
Body: { "cr_statut": "Approved" }

# Delete
DELETE /api/data/v9.2/cr_demandevoyages(guid)
```

---

## 7. Pitfalls and solutions

### 7.1 Error 401 Unauthorized
- Verify that the scope is `https://yourorg.crm.dynamics.com/.default` (with the correct domain)
- Verify that the client secret has not expired in Azure AD
- Verify that `user_impersonation` has been consented by an admin

### 7.2 Error 403 Forbidden
- The Application User does not have rights on the table
- Solution: assign a security role with Read/Write on the table in Power Platform Admin Center

### 7.3 Entity set name not found (404)
- The table plural name is not necessarily `name + s`
- Go to: make.powerapps.com → Table → Settings → **Entity Set Name**
- Or call `GET /api/data/v9.2/EntityDefinitions?$filter=LogicalName eq 'cr_demandevoyage'&$select=EntitySetName`

### 7.4 The MSAL token is cached
`ConfidentialClientApplication` automatically caches the token in memory.
This is the desired behavior - no need to manage expiration yourself.

### 7.5 Pagination (more than 5000 records)
Dataverse returns an `@odata.nextLink` in the response. Example handling:

```typescript
async function queryAll<T>(url: string, headers: Record<string, string>): Promise<T[]> {
  const results: T[] = [];
  let nextUrl: string | null = url;
  while (nextUrl) {
    const res = await fetch(nextUrl, { headers });
    const data = await res.json() as { value: T[], '@odata.nextLink'?: string };
    results.push(...data.value);
    nextUrl = data['@odata.nextLink'] ?? null;
  }
  return results;
}
```

---

## 8. Configuration checklist

- [ ] Azure AD app registered (client ID, tenant ID, secret)
- [ ] `Dynamics CRM / user_impersonation` permission granted (admin consent)
- [ ] Application User created in Power Platform (no license required)
- [ ] Security role assigned to the Application User
- [ ] Table(s) created in Dataverse with the required columns
- [ ] `DATAVERSE_URL`, `DATAVERSE_TENANT_ID`, `DATAVERSE_CLIENT_ID`, `DATAVERSE_CLIENT_SECRET` in `.env`
- [ ] `@azure/msal-node` installed (`npm install @azure/msal-node`)
- [ ] Entity Set Name verified in maker portal for each table

---

## 9. Useful links

- [Dataverse Web API Overview](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/overview)
- [Authenticate with OAuth - Dataverse](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/authenticate-oauth)
- [Manage Application Users](https://learn.microsoft.com/en-us/power-platform/admin/manage-application-users)
- [Query Data with Web API](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/query-data-web-api)
- [Create/Update/Delete records](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/create-entity-web-api)
- [MSAL Node - GitHub](https://github.com/AzureAD/microsoft-authentication-library-for-js/tree/dev/lib/msal-node)
