# Template - VibeCoded Copilot Agent with Embedded Apps, MCP Server & Dataverse

> **Reference template** for building a declarative AI agent for Microsoft 365 Copilot with MCP Server, Embedded Apps (MCP Apps widgets), and Dataverse integration. The sample implementation showcases a train search scenario (SNCF API) with interactive widgets and business travel request management.

> 🚀 **First time?** See the [Getting Started Guide](docs/getting-started.md) - from installing VS Code to your first F5.

---

## Overview

![Train list widget](docs/screenshots/widget-train-list.png)

*The agent queries the SNCF API (Navitia) and displays available trains in an interactive widget directly in M365 Copilot chat - schedules, duration, train number, and CO₂ footprint compared with car/plane.*

![Request form widget with map](docs/screenshots/widget-demand-form-map.png)

*After selecting a journey: pre-filled request form, journey timeline, CO₂ comparison, and interactive Leaflet/CARTO map. By clicking "Confirm request", the record is created directly in a Dataverse table (Power Platform).*

![Requests list widget](docs/screenshots/widget-demands-list.png)

*View travel requests stored in Dataverse: card grid with route, schedules, status, return trip, and hotel when present. Data is read and displayed in real time from the Dataverse table.*

![Inline editing of a request](docs/screenshots/widget-demands-edit.png)

*Modify a request directly from the widget: click "Edit", use the inline form with all fields (outbound, return, hotel), then save to Dataverse without leaving the chat.*

---

## What this agent does

In natural language inside M365 Copilot, the user can:

- **Search for trains** between two French cities on a given date and time
- **Visualize options** in an interactive widget (schedules, duration, train number, CO₂ footprint)
- **Select a journey** and trigger the creation of a travel request
- **Fill in and confirm** a request form with preview (timeline, route map)
- **Create a request** in Dataverse (Power Platform) through the OData API - direct write from the MCP Server
- **View existing requests** - Dataverse read filtered by collaborator email
- **Edit an existing request** - Dataverse record update

> The Dataverse connection uses `InteractiveBrowserCredential` with **persistent cache** (`@azure/identity-cache-persistence`). The first launch opens a browser popup for Azure AD authentication. Later launches are **silent**: the token is refreshed automatically from Windows Credential Manager (~90 days). No application secret required.

---

## Technical architecture

```
┌───────────────────────────────────────────────────────┐
│                  M365 Copilot Chat                    │
│        (Declarative Agent + MCP App widgets)          │
└──────────────────────────┬────────────────────────────┘
                           │ MCP Protocol (HTTP/SSE)
┌──────────────────────────▼────────────────────────────┐
│                 MCP Server (Node.js)                  │
│                                                       │
│  Tools : searchPlaces, searchJourneys, getDepartures  │
│          listDemands, createDemand, updateDemand      │
│          showDemandForm, getUserProfile               │
│                                                       │
│  HTML widgets (MCP Apps)                              │
│    · sncf-journeys-widget                             │
│    · demand-form-widget                               │
│    · demands-list-widget                              │
└───────────────┬───────────────────┬───────────────────┘
                │                   │
┌───────────────▼───────┐  ┌────────▼──────────────────┐
│      SNCF API         │  │    Dataverse (OData)       │
│    (Navitia v1)       │  │      Travel requests       │
└───────────────────────┘  └───────────────────────────┘
```

### Stack
| Component | Technology |
|-----------|-------------|
| Agent | M365 Declarative Copilot (JSON manifest) |
| Server | Node.js + Express + TypeScript |
| Protocol | Model Context Protocol (MCP) via `@modelcontextprotocol/sdk` |
| Widgets | MCP Apps (`@modelcontextprotocol/ext-apps`) - inline HTML/JS/CSS |
| Map | Leaflet.js + CARTO Voyager tiles |
| Train data | SNCF / Navitia v1 API |
| Requests | Microsoft Dataverse OData v4 |
| Dataverse auth | Azure Identity SDK - `InteractiveBrowserCredential` + persistent cache (`@azure/identity-cache-persistence`) |

---

## Interactive widget features

When the user clicks **"Choose this journey"**, the right panel shows:

1. **Pre-filled form** - departure/arrival station, date, time, train No. (collaborator email resolved automatically through Microsoft Graph)
2. **Journey preview** - progress bar with duration and distance
3. **Carbon impact** - Train / Car / Plane comparison in kg CO₂ per passenger
4. **Interactive map** - Leaflet + CARTO Voyager, departure/arrival markers, dotted journey line, dynamic height

---

## Prerequisites

- Node.js 18, 20, or 22
- Microsoft 365 account with **Copilot 365** license
- [Microsoft 365 Agents Toolkit](https://aka.ms/teams-toolkit) (VS Code extension)
- SNCF/Navitia API key ([navitia.io](https://www.navitia.io))
- Dataverse (Power Platform) environment with a travel requests table *(optional - only for creating requests, see the [dataverse-odata-integration](docs/skills/dataverse-odata-integration.md) skill)*

> ⚠️ **Dataverse columns**: the source code and widgets use the logical column names from the demo environment (prefix `cr457_`). If you reproduce this project on your own Dataverse environment, you must replace these names with those from your table. To get your column names: in [make.powerapps.com](https://make.powerapps.com), open your table, click **Columns**, then **Export columns** (CSV). Provide that CSV to an AI so it can automatically adapt the references in the code.

> 🚀 First install? The [step-by-step Getting Started Guide](docs/getting-started.md) covers everything from VS Code to the first tests.

---

## Installation and startup

```bash
# 1. Install MCP server dependencies
cd mcp-server
npm install

# 2. Configure environment variables
cp .env.sample .env
# Required: fill in SNCF_API_KEY
# For Dataverse: set DATAVERSE_URL, DATAVERSE_TENANT_ID, and DATAVERSE_TABLE

# 3. Start the MCP server locally
npm run dev

# 4. In VS Code: F5 → "Debug in Copilot (Edge)"
```

The server starts on `http://localhost:3001`. The devtunnel tunnel is created automatically by the toolkit to expose the MCP server to M365.

---

## Project structure

```
SNCFTrainAgentV3/
├── appPackage/               # M365 manifests (agent, plugin, OpenAPI spec)
├── mcp-server/
│   ├── src/
│   │   ├── index.ts          # Express server + CORS + MCP routes
│   │   ├── mcp-server.ts     # MCP tools and resources definition
│   │   ├── sncf-api.ts       # SNCF/Navitia API client
│   │   └── dataverse-api.ts  # Dataverse OData client
│   └── assets/
│       ├── sncf-journeys-widget.html   # Main widget (list + inline form)
│       ├── demand-form-widget.html     # Form widget (direct LLM call)
│       └── demands-list-widget.html    # Requests list widget
├── docs/
│   ├── getting-started.md    # Step-by-step getting started guide
│   ├── TEMPLATE.md           # Generic M365 Toolkit template documentation
│   ├── skills/               # Reference skills (patterns, pitfalls, recipes)
│   └── screenshots/
└── infra/                    # Azure Bicep templates (optional)
```

---

## Release

| Version | Description |
|---------|-------------|
| [v1.0.0](https://github.com/romain-gerard-exp/VibeCoded-CopilotAgent-EmbeddedApps-MCPServer-Dataverse/releases/tag/v1.0.0) | Initial public release - complete agent with MCP Apps widgets, Dataverse connection, email auto-detection, persistent auth cache |

---

## 🚀 Getting started guide

First time with VS Code, Node.js, and M365 Copilot? The [Getting Started Guide](docs/getting-started.md) covers everything step by step: installing Git / Node.js / VS Code, required extensions, GitHub Copilot in the terminal, cloning the project, configuration, and the first F5.

---

## Reference skills

These Markdown files were created throughout the development of this project to document the issues encountered and the solutions found. They serve as a reference for a future AI agent working on a similar project.

| Skill | Description |
|-------|-------------|
| [declarative-agent-mcp-setup.md](docs/skills/declarative-agent-mcp-setup.md) | Create an M365 declarative agent connected to an MCP Server: manifests, appPackage, `ai-plugin.json` v2.4, devtunnel configuration, and `m365agents.yml`. |
| [mcp-app-widgets.md](docs/skills/mcp-app-widgets.md) | Write HTML widgets for MCP Apps: `registerAppTool` vs `registerTool`, `structuredContent`, Fluent UI themes, rendering patterns, and common pitfalls. |
| [mcp-app-csp-resources.md](docs/skills/mcp-app-csp-resources.md) | Configure `_meta.ui.csp.resourceDomains` to unblock external resources in M365 iframes: CARTO, fonts, images - and how to diagnose silent blocking. |
| [dataverse-odata-integration.md](docs/skills/dataverse-odata-integration.md) | Connect a Node.js MCP Server to Dataverse through OData v4: `InteractiveBrowserCredential` auth (without App Registration), column naming, CRUD, and error handling. |
| [leaflet-interactive-map-widget.md](docs/skills/leaflet-interactive-map-widget.md) | Integrate a Leaflet/CARTO map into an M365 widget: loading through `<script src>` (not ESM), `window.L`, URL without `{r}`, `invalidateSize()`, dynamic height, destroy/recreate. |

---

## Reference documentation

- [Declarative Agents for Microsoft 365](https://aka.ms/teams-toolkit-declarative-agent)
- [Model Context Protocol](https://modelcontextprotocol.io/)
- [MCP Apps (ext-apps)](https://www.npmjs.com/package/@modelcontextprotocol/ext-apps)
- [SNCF / Navitia API](https://www.navitia.io/documentation)
- [Dataverse OData API](https://learn.microsoft.com/power-apps/developer/data-platform/webapi/overview)

> Base template: see [docs/TEMPLATE.md](docs/TEMPLATE.md)
