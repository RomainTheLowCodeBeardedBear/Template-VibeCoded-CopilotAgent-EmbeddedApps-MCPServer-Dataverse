import { SNCF_BASE_URL, getAuthHeader } from './config.js';

async function sncfFetch(path: string): Promise<unknown> {
  const url = `${SNCF_BASE_URL}${path}`;
  const response = await fetch(url, {
    headers: { Authorization: getAuthHeader() },
  });
  if (!response.ok) {
    throw new Error(`SNCF API ${response.status}: ${response.statusText} — ${url}`);
  }
  return response.json();
}

export async function searchPlaces(q: string): Promise<unknown> {
  const params = new URLSearchParams({ q, count: '10' });
  return sncfFetch(`/coverage/sncf/places?${params}`);
}

export async function searchJourneys(
  from: string,
  to: string,
  datetime?: string,
  count = 5,
): Promise<unknown> {
  const params = new URLSearchParams({ from, to, count: String(count) });
  if (datetime) params.set('datetime', datetime);
  return sncfFetch(`/coverage/sncf/journeys?${params}`);
}

export async function getDepartures(
  stopAreaId: string,
  datetime?: string,
  count = 10,
): Promise<unknown> {
  const params = new URLSearchParams({ count: String(count) });
  if (datetime) params.set('datetime', datetime);
  return sncfFetch(
    `/coverage/sncf/stop_areas/${encodeURIComponent(stopAreaId)}/departures?${params}`,
  );
}
