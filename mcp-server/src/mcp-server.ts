import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { searchPlaces, searchJourneys, getDepartures } from './sncf-api.js';
import { listDemands, createDemand, updateDemand, getUserProfile } from './dataverse-api.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const widgetHtml = readFileSync(join(__dirname, '../assets/sncf-journeys-widget.html'), 'utf8');
const demandsListHtml = readFileSync(join(__dirname, '../assets/demands-list-widget.html'), 'utf8');
const demandFormHtml = readFileSync(join(__dirname, '../assets/demand-form-widget.html'), 'utf8');

const WIDGET_URI       = 'ui://sncf/journeys.html';
const DEMANDS_LIST_URI = 'ui://sncf/demands-list.html';
const DEMAND_FORM_URI  = 'ui://sncf/demand-form.html';

export function createMcpServer(): McpServer {
  const server = new McpServer({ name: 'sncf', version: '1.0.0' });

  registerAppResource(
    server,
    'SNCF Journeys Widget',
    WIDGET_URI,
    { description: 'Interactive HTML widget to display SNCF journeys' },
    async () => ({
      contents: [
        {
          uri: WIDGET_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: widgetHtml,
          _meta: { ui: { csp: { resourceDomains: ['unpkg.com', 'cdn.jsdelivr.net', 'basemaps.cartocdn.com', 'a.basemaps.cartocdn.com', 'b.basemaps.cartocdn.com', 'c.basemaps.cartocdn.com', 'd.basemaps.cartocdn.com'] } } },
        },
      ],
    }),
  );

  registerAppResource(
    server,
    'Demands List Widget',
    DEMANDS_LIST_URI,
    { description: 'Dataverse travel requests list widget' },
    async () => ({
      contents: [
        {
          uri: DEMANDS_LIST_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: demandsListHtml,
          _meta: { ui: { csp: { resourceDomains: ['unpkg.com', 'cdn.jsdelivr.net'] } } },
        },
      ],
    }),
  );

  registerAppResource(
    server,
    'Demand Form Widget',
    DEMAND_FORM_URI,
    { description: 'Travel request creation form widget' },
    async () => ({
      contents: [
        {
          uri: DEMAND_FORM_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: demandFormHtml,
          _meta: { ui: { csp: { resourceDomains: ['unpkg.com', 'cdn.jsdelivr.net', 'basemaps.cartocdn.com', 'a.basemaps.cartocdn.com', 'b.basemaps.cartocdn.com', 'c.basemaps.cartocdn.com', 'd.basemaps.cartocdn.com'] } } },
        },
      ],
    }),
  );

  server.registerTool(
    'searchPlaces',
    {
      description:
        "Converts a city or station name into a technical SNCF/Navitia ID. ALWAYS call this first before searchJourneys or getDepartures. For searchJourneys (city-to-city trips), use the admin ID (for example: admin:fr:75056 for Paris, admin:fr:69123 for Lyon). For getDepartures (departures from a specific station), use a stop_area (for example: stop_area:SNCF:87391003 for Paris Montparnasse).",
      inputSchema: {
        q: z.string().describe('Name of the city or station to search for'),
      },
    },
    async ({ q }) => {
      try {
        const data = await searchPlaces(q);
        console.log(`[searchPlaces] q=${q}`, JSON.stringify(data).substring(0, 300));
        const all = ((data as any)?.places ?? []);
        // Admin region IDs work better for searchJourneys (city-to-city TGV routing).
        // Stop_area IDs are needed for getDepartures (real-time board for a specific station).
        // Return both, admins first.
        const admins = all.filter((p: any) => p.embedded_type === 'administrative_region').slice(0, 3);
        const stops = all.filter((p: any) => p.embedded_type === 'stop_area').slice(0, 4);
        const places = [...admins, ...stops].map((p: any) => ({
          id: p.id,
          name: p.name,
          type: p.embedded_type,
        }));
        return {
          content: [{ type: 'text' as const, text: JSON.stringify({ places }) }],
          structuredContent: data as Record<string, unknown>,
        };
      } catch (err: any) {
        console.error(`[searchPlaces] ERROR q=${q}:`, err.message);
        return { content: [{ type: 'text' as const, text: `ERROR searchPlaces: ${err.message}` }] };
      }
    },
  );

  registerAppTool(
    server,
    'searchJourneys',
    {
      description:
        'Calculates train journeys between two places. Use the IDs returned by searchPlaces. Displays an interactive HTML widget with the schedules.',
      inputSchema: {
        from: z.string().describe('Origin ID (for example: admin:fr:75056 for Paris)'),
        to: z.string().describe('Destination ID (for example: admin:fr:69123 for Lyon)'),
        datetime: z
          .string()
          .optional()
          .describe('Departure date/time in YYYYMMDDTHHmmss format (for example: 20260501T090000)'),
        count: z.number().optional().describe('Number of journeys to return (default: 5)'),
      },
      _meta: {
        ui: { resourceUri: WIDGET_URI },
      },
    },
    async ({ from, to, datetime, count }) => {
      try {
        const data = await searchJourneys(from, to, datetime, count ?? 5);
        console.log(`[searchJourneys] from=${from} to=${to} dt=${datetime}`, JSON.stringify(data).substring(0, 500));
        // Condensed summary for the LLM (text) + full data for the widget (structuredContent)
        const journeys = ((data as any)?.journeys ?? []).slice(0, 5).map((j: any) => {
          const ptSection = j.sections?.find((s: any) => s.type === 'public_transport');
          return {
            departure: j.departure_date_time,
            arrival: j.arrival_date_time,
            duration_min: Math.round((j.duration ?? 0) / 60),
            train: ptSection?.display_informations?.headsign ?? null,
            mode: ptSection?.display_informations?.commercial_mode ?? null,
            from: ptSection?.from?.stop_point?.name ?? null,
            to: ptSection?.to?.stop_point?.name ?? null,
          };
        });
        return {
          content: [{ type: 'text' as const, text: JSON.stringify({ journeys }) }],
          structuredContent: data as Record<string, unknown>,
        };
      } catch (err: any) {
        console.error(`[searchJourneys] ERROR from=${from} to=${to}:`, err.message);
        return { content: [{ type: 'text' as const, text: `ERROR searchJourneys: ${err.message}` }] };
      }
    },
  );

  server.registerTool(
    'getDepartures',
    {
      description:
        "Real-time departures board for a station. Use a stop_area ID returned by searchPlaces (for example: stop_area:SNCF:87391003 for Paris Montparnasse).",
      inputSchema: {
        stop_area_id: z.string().describe('stop_area ID (for example: stop_area:SNCF:87391003)'),
        datetime: z.string().optional().describe('Date/time in YYYYMMDDTHHmmss format'),
        count: z.number().optional().describe('Number of departures to return (default: 10)'),
      },
    },
    async ({ stop_area_id, datetime, count }) => {
      try {
        const data = await getDepartures(stop_area_id, datetime, count ?? 10);
        console.log(`[getDepartures] stop=${stop_area_id}`, JSON.stringify(data).substring(0, 300));
        const departures = ((data as any)?.departures ?? []).slice(0, 10).map((d: any) => ({
          time: d.stop_date_time?.departure_date_time,
          direction: d.display_informations?.direction,
          headsign: d.display_informations?.headsign,
          mode: d.display_informations?.commercial_mode,
        }));
        return {
          content: [{ type: 'text' as const, text: JSON.stringify({ departures }) }],
          structuredContent: data as Record<string, unknown>,
        };
      } catch (err: any) {
        console.error(`[getDepartures] ERROR stop=${stop_area_id}:`, err.message);
        return { content: [{ type: 'text' as const, text: `ERROR getDepartures: ${err.message}` }] };
      }
    },
  );

  registerAppTool(
    server,
    'listDemands',
    {
      description:
        "Retrieves and displays the list of travel requests from Dataverse in a visual widget. Can be filtered by email. Call it when the user asks to see their requests or those of a specific person.",
      inputSchema: {
        email: z.string().optional().describe('Filter requests by employee email (for example: user@company.com). Omit to list all requests.'),
      },
      _meta: {
        ui: { resourceUri: DEMANDS_LIST_URI },
      },
    },
    async ({ email }) => {
      try {
        // Auto-resolve email from Microsoft Graph if not provided
        let filterEmail = email;
        if (!filterEmail) {
          try {
            const profile = await getUserProfile();
            filterEmail = (profile.mail ?? profile.userPrincipalName) as string;
            console.log(`[listDemands] Email auto-resolved via Graph: ${filterEmail}`);
          } catch (graphErr: any) {
            console.warn(`[listDemands] Graph /me failed, listing all demands: ${graphErr.message}`);
          }
        }
        const result = await listDemands(filterEmail);
        const demands = result.value ?? [];
        console.log(`[listDemands] ${demands.length} requests retrieved${filterEmail ? ` for ${filterEmail}` : ''}`);
        const data = { demands };
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(data) }],
          structuredContent: data as Record<string, unknown>,
        };
      } catch (err: any) {
        console.error(`[listDemands] ERROR:`, err.message);
        return { content: [{ type: 'text' as const, text: `ERROR listDemands: ${err.message}` }] };
      }
    },
  );

  server.registerTool(
    'createDemand',
    {
      description:
        "Creates a new travel request in Dataverse. Call it after the user confirms through showDemandForm.",
      inputSchema: {
        demandName:              z.string().optional().describe("Request name/title — generate automatically, for example: 'Paris → Lille · 08:14 – 4 May 2026'"),
        employeeEmail:           z.string().optional().describe('Employee email — auto-resolved through Microsoft Graph if not provided'),
        outboundDepartureCity:   z.string().describe('Outbound departure city'),
        outboundArrivalCity:     z.string().describe('Outbound arrival city'),
        outboundDepartureDate:   z.string().optional().describe('Outbound departure date (ISO 8601, for example: 2026-05-15T00:00:00Z)'),
        outboundDepartureTime:   z.string().optional().describe('Outbound departure time (for example: 08:00)'),
        outboundArrivalTime:     z.string().optional().describe('Outbound arrival time (for example: 09:56)'),
        outboundTransportNumber: z.string().optional().describe('Outbound transport number (for example: TGV 6601, OUIGO 7803)'),
        returnDepartureCity:     z.string().optional().describe('Return departure city'),
        returnArrivalCity:       z.string().optional().describe('Return arrival city'),
        returnDepartureDate:     z.string().optional().describe('Return departure date (ISO 8601)'),
        returnDepartureTime:     z.string().optional().describe('Return departure time (for example: 18:00)'),
        returnArrivalTime:       z.string().optional().describe('Return arrival time (for example: 19:56)'),
        returnTransportNumber:   z.string().optional().describe('Return transport number'),
        hotelName:               z.string().optional().describe('Hotel name'),
        hotelCheckinDate:        z.string().optional().describe('Hotel check-in date (ISO 8601)'),
        hotelCheckoutDate:       z.string().optional().describe('Hotel check-out date (ISO 8601)'),
        hotelNights:             z.number().optional().describe('Number of hotel nights'),
      },
    },
    async (params) => {
      try {
        // Auto-resolve email from Microsoft Graph if not provided
        let email = params.employeeEmail;
        if (!email) {
          try {
            const profile = await getUserProfile();
            email = (profile.mail ?? profile.userPrincipalName) as string;
            console.log(`[createDemand] Email auto-resolved via Graph: ${email}`);
          } catch (graphErr: any) {
            console.warn(`[createDemand] Graph /me failed, email will be empty: ${graphErr.message}`);
          }
        }

        const record: Record<string, unknown> = {
          cr457_employeeemail:         email ?? '',
          cr457_outbounddeparturecity: params.outboundDepartureCity,
          cr457_outboundarrivalcity:   params.outboundArrivalCity,
        };
        if (params.demandName)              record.cr457_travelagentdemo_demandname = params.demandName;
        if (params.outboundDepartureDate)   record.cr457_outbounddeparturedate   = params.outboundDepartureDate;
        if (params.outboundDepartureTime)   record.cr457_outbounddeparturetime   = params.outboundDepartureTime;
        if (params.outboundArrivalTime)     record.cr457_outboundarrivaltime     = params.outboundArrivalTime;
        if (params.outboundTransportNumber) record.cr457_outboundtransportnumber = params.outboundTransportNumber;
        if (params.returnDepartureCity)     record.cr457_returndeparturecity     = params.returnDepartureCity;
        if (params.returnArrivalCity)       record.cr457_returnarrivalcity       = params.returnArrivalCity;
        if (params.returnDepartureDate)     record.cr457_returndeparturedate     = params.returnDepartureDate;
        if (params.returnDepartureTime)     record.cr457_returndeparturetime     = params.returnDepartureTime;
        if (params.returnArrivalTime)       record.cr457_returnarrivaltime       = params.returnArrivalTime;
        if (params.returnTransportNumber)   record.cr457_returntransportnumber   = params.returnTransportNumber;
        if (params.hotelName)               record.cr457_hotelname               = params.hotelName;
        if (params.hotelCheckinDate)        record.cr457_hotelcheckindate        = params.hotelCheckinDate;
        if (params.hotelCheckoutDate)       record.cr457_hotelcheckoutdate       = params.hotelCheckoutDate;
        if (params.hotelNights != null)     record.cr457_numberofnights          = params.hotelNights;

        const result = await createDemand(record);
        console.log(`[createDemand] Created id=${result.id}`);
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(result) }],
          structuredContent: result as Record<string, unknown>,
        };
      } catch (err: any) {
        console.error(`[createDemand] ERROR:`, err.message);
        return { content: [{ type: 'text' as const, text: `ERROR createDemand: ${err.message}` }] };
      }
    },
  );

  server.registerTool(
    'updateDemand',
    {
      description: 'Updates an existing travel request in Dataverse.',
      inputSchema: {
        id:     z.string().describe('Request ID (Dataverse GUID)'),
        fields: z.record(z.unknown()).describe('Fields to update (Dataverse logical names)'),
      },
    },
    async ({ id, fields }) => {
      try {
        const result = await updateDemand(id, fields as Record<string, unknown>);
        console.log(`[updateDemand] Updated id=${id}`);
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(result) }],
          structuredContent: result as Record<string, unknown>,
        };
      } catch (err: any) {
        console.error(`[updateDemand] ERROR:`, err.message);
        return { content: [{ type: 'text' as const, text: `ERROR updateDemand: ${err.message}` }] };
      }
    },
  );

  server.registerTool(
    'getUserProfile',
    {
      description: "Retrieves the Microsoft 365 profile of the signed-in user (name, email, UPN, job title, department). Use it to get the user's email address.",
      inputSchema: {},
    },
    async () => {
      try {
        const profile = await getUserProfile();
        console.log(`[getUserProfile] ${profile.displayName} - ${profile.mail ?? profile.userPrincipalName}`);
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(profile) }],
          structuredContent: profile as Record<string, unknown>,
        };
      } catch (err: any) {
        console.error(`[getUserProfile] ERROR:`, err.message);
        return { content: [{ type: 'text' as const, text: `ERROR getUserProfile: ${err.message}` }] };
      }
    },
  );

  registerAppTool(
    server,
    'showDemandForm',
    {
      description:
        "Displays a visual summary of the travel request before creation. Conditional sections: include only what has been collected (aller, retour, hotel). The widget prompts for confirmation in chat before create_record.",
      inputSchema: {
        aller: z
          .object({
            from:      z.string().describe('Departure station/city'),
            to:        z.string().describe('Arrival station/city'),
            date:      z.string().optional().describe('Readable date (for example: 15 May 2026)'),
            departure: z.string().optional().describe('Departure time (for example: 08:00)'),
            arrival:   z.string().optional().describe('Arrival time (for example: 09:56)'),
            duration:  z.string().optional().describe('Duration (for example: 1h56)'),
            train:     z.string().optional().describe('Transport number (for example: TGV 6601)'),
          })
          .optional()
          .describe('Outbound journey — omit if there is no outbound journey'),
        retour: z
          .object({
            from:      z.string().describe('Departure station/city'),
            to:        z.string().describe('Arrival station/city'),
            date:      z.string().optional(),
            departure: z.string().optional(),
            arrival:   z.string().optional(),
            duration:  z.string().optional(),
            train:     z.string().optional(),
          })
          .optional()
          .describe('Return journey — omit if there is no return journey'),
        hotel: z
          .object({
            name:     z.string().describe('Hotel name'),
            checkin:  z.string().optional().describe('Readable check-in date (for example: 15 May 2026)'),
            checkout: z.string().optional().describe('Readable check-out date (for example: 17 May 2026)'),
            nights:   z.number().optional().describe('Number of nights'),
          })
          .optional()
          .describe('Accommodation — omit if there is no hotel'),
        employeeEmail: z.string().optional().describe('Employee email — prefill from user context when available'),
      },
      _meta: {
        ui: { resourceUri: DEMAND_FORM_URI },
      },
    },
    async ({ aller, retour, hotel, employeeEmail }) => {
      // Auto-resolve email from Microsoft Graph if not provided
      let email = employeeEmail;
      if (!email) {
        try {
          const profile = await getUserProfile();
          email = (profile.mail ?? profile.userPrincipalName) as string;
          console.log(`[showDemandForm] Email auto-resolved via Graph: ${email}`);
        } catch (graphErr: any) {
          console.warn(`[showDemandForm] Graph /me failed: ${graphErr.message}`);
        }
      }
      const data = { aller: aller ?? null, retour: retour ?? null, hotel: hotel ?? null, employeeEmail: email ?? null };
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(data) }],
        structuredContent: data as Record<string, unknown>,
      };
    },
  );

  return server;
}
