import { InteractiveBrowserCredential, useIdentityPlugin } from '@azure/identity';
import { cachePersistencePlugin } from '@azure/identity-cache-persistence';

// Enable persistent token cache (Windows Credential Manager)
useIdentityPlugin(cachePersistencePlugin);

const DATAVERSE_URL = process.env.DATAVERSE_URL;
const TENANT_ID = process.env.DATAVERSE_TENANT_ID;
const TABLE = process.env.DATAVERSE_TABLE;

function requireDataverseConfig(): { url: string; tenantId: string; table: string } {
  if (!DATAVERSE_URL || !TENANT_ID || !TABLE) {
    throw new Error('DATAVERSE_URL, DATAVERSE_TENANT_ID and DATAVERSE_TABLE must be set in environment variables (mcp-server/.env)');
  }
  return { url: DATAVERSE_URL, tenantId: TENANT_ID, table: TABLE };
}

let credential: InteractiveBrowserCredential | null = null;

function getCredential(): InteractiveBrowserCredential {
  const { tenantId } = requireDataverseConfig();
  if (!credential) {
    credential = new InteractiveBrowserCredential({
      tenantId,
      redirectUri: 'http://localhost:8401',
      tokenCachePersistenceOptions: { enabled: true },
    });
  }
  return credential;
}

async function getToken(): Promise<string> {
  const { url } = requireDataverseConfig();
  const token = await getCredential().getToken(`${url}/.default`);
  return token.token;
}

async function getGraphToken(): Promise<string> {
  requireDataverseConfig();
  const token = await getCredential().getToken('https://graph.microsoft.com/.default');
  return token.token;
}

export async function getUserProfile(): Promise<Record<string, unknown>> {
  const token = await getGraphToken();
  const res = await fetch('https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName,jobTitle,department,officeLocation', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Graph ${res.status}: ${await res.text()}`);
  return res.json() as Promise<Record<string, unknown>>;
}

const HEADERS_BASE = {
  Accept: 'application/json',
  'OData-MaxVersion': '4.0',
  'OData-Version': '4.0',
};

export async function listDemands(emailFilter?: string): Promise<{ value: Record<string, unknown>[] }> {
  const { url: dvUrl } = requireDataverseConfig();
  const token = await getToken();
  let url = `${dvUrl}/api/data/v9.2/${TABLE}?$orderby=createdon desc`;
  if (emailFilter) {
    const safe = emailFilter.replace(/'/g, "''");
    url += `&$filter=cr457_employeeemail eq '${safe}'`;
  }
  const res = await fetch(url, {
    headers: { ...HEADERS_BASE, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Dataverse ${res.status}: ${await res.text()}`);
  return res.json() as Promise<{ value: Record<string, unknown>[] }>;
}

export async function createDemand(data: Record<string, unknown>): Promise<{ created: boolean; id: string | null }> {
  const { url: dvUrl } = requireDataverseConfig();
  const token = await getToken();
  const res = await fetch(`${dvUrl}/api/data/v9.2/${TABLE}`, {
    method: 'POST',
    headers: { ...HEADERS_BASE, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Dataverse ${res.status}: ${await res.text()}`);
  const location = res.headers.get('OData-EntityId') ?? res.headers.get('Location') ?? null;
  const id = location ? (location.match(/\(([^)]+)\)$/)?.[1] ?? null) : null;
  return { created: true, id };
}

export async function updateDemand(id: string, data: Record<string, unknown>): Promise<{ updated: boolean }> {
  const { url: dvUrl } = requireDataverseConfig();
  const token = await getToken();
  const res = await fetch(`${dvUrl}/api/data/v9.2/${TABLE}(${id})`, {
    method: 'PATCH',
    headers: { ...HEADERS_BASE, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Dataverse ${res.status}: ${await res.text()}`);
  return { updated: true };
}
