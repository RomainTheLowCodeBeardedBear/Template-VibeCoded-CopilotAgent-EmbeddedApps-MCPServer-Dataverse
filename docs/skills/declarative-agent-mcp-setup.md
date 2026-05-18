# Skill: Declarative Agent M365 + MCP Server - Complete setup

> Reference based on the SNCFTrainAgentV3 project. Covers the full wiring between an M365 Copilot declarative agent and a local MCP server exposed through devtunnel.

---

## Architecture overview

```
M365 Copilot Chat
      │
      │ (invoke tool via manifest)
      ▼
Declarative Agent (appPackage/)
      │
      │ MCP Protocol HTTP POST /mcp
      ▼
MCP Server Express (localhost:PORT)
      │
      ▼ devtunnel (expose localhost → public HTTPS)
M365 can call the server
```

---

## 1. Project structure

```
project/
├── appPackage/
│   ├── manifest.json              ← M365 agent manifest
│   ├── declarativeAgent.json      ← agent instructions + actions
│   ├── ai-plugin.json             ← describes MCP tools (schemas + runtime)
│   ├── instruction.txt            ← system instructions (optional, referenced by declarativeAgent.json)
│   └── color.png / outline.png
├── mcp-server/
│   ├── src/
│   │   ├── index.ts               ← Express server + CORS
│   │   └── mcp-server.ts          ← MCP tools definition
│   ├── assets/                    ← HTML widgets
│   ├── package.json
│   └── tsconfig.json
├── m365agents.local.yml           ← build + devtunnel orchestration (local debug)
├── m365agents.yml                 ← provision + deploy orchestration (prod)
└── env/
    ├── .env.local                 ← variables auto-injected by the toolkit (including OPENAPI_SERVER_URL)
    └── .env.dev
```

---

## 2. manifest.json - key points

```json
{
  "$schema": "https://developer.microsoft.com/en-us/json-schemas/teams/v1.26/MicrosoftTeams.schema.json",
  "manifestVersion": "1.26",
  "id": "${{TEAMS_APP_ID}}",
  "version": "1.0.0",
  "name": { "short": "My Agent${{APP_NAME_SUFFIX}}", "full": "..." },
  "description": { "short": "...", "full": "..." },
  "icons": { "color": "color.png", "outline": "outline.png" },
  "developer": { "name": "...", "websiteUrl": "...", "privacyUrl": "...", "termsOfUseUrl": "..." },
  "accentColor": "#FFFFFF",
  "copilotAgents": {
    "declarativeAgents": [{
      "id": "declarativeAgent",
      "file": "declarativeAgent.json"
    }]
  },
  "permissions": ["identity", "messageTeamMembers"]
}
```

**Important points:**
- The manifest does NOT reference `ai-plugin.json` directly - `declarativeAgent.json` links it through `"actions"`
- `${{TEAMS_APP_ID}}` is automatically injected by the toolkit from `env/.env.local`

---

## 3. declarativeAgent.json - agent instructions

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/copilot/declarative-agent/v1.6/schema.json",
  "version": "v1.6",
  "name": "My Agent${{APP_NAME_SUFFIX}}",
  "description": "Short description of the agent.",
  "instructions": "$[file('instruction.txt')]",
  "conversation_starters": [
    { "title": "Example", "text": "Example request to the agent" }
  ],
  "actions": [
    { "id": "monPlugin", "file": "ai-plugin.json" }
  ]
}
```

**Important points:**
- `"instructions"` can be inline (string) or externalized in a `.txt` file via `$[file('...')]` - prefer the file for long instructions
- `"actions"` is the link to `ai-plugin.json` - this is where the MCP plugin is declared, NOT in `manifest.json`
- `"version": "v1.6"` - do not confuse it with the M365 manifest version

---

## 4. ai-plugin.json - MCP connection

```json
{
  "$schema": "https://developer.microsoft.com/json-schemas/copilot/plugin/v2.4/schema.json",
  "schema_version": "v2.4",
  "namespace": "monagent",
  "name_for_human": "My Agent${{APP_NAME_SUFFIX}}",
  "description_for_human": "Short description",
  "description_for_model": "Detailed instructions for the LLM: tool call order, use cases.",
  "functions": [
    { "name": "monTool", "description": "Description for the LLM" }
  ],
  "runtimes": [{
    "type": "RemoteMCPServer",
    "spec": {
      "url": "${{OPENAPI_SERVER_URL}}/mcp",
      "x-mcp_tool_description": {
        "tools": [
          {
            "name": "monTool",
            "description": "...",
            "inputSchema": {
              "type": "object",
              "properties": {
                "param": { "type": "string", "description": "..." }
              },
              "required": ["param"],
              "additionalProperties": false,
              "$schema": "http://json-schema.org/draft-07/schema#"
            },
            "execution": { "taskSupport": "forbidden" }
          }
        ]
      }
    },
    "run_for_functions": ["monTool"]
  }]
}
```

**Critical points:**
- `"schema_version": "v2.4"` ← current version (not v2.1, not v2.3)
- `"type": "RemoteMCPServer"` ← exact required value (not `"McpServer"` or `"MCP"`)
- `${{OPENAPI_SERVER_URL}}` ← variable automatically injected by the toolkit into `env/.env.local` (value = local devtunnel URL)
- For a tool with a widget: add `"_meta": { "ui": { "resourceUri": "ui://mon/widget.html" } }` in the `tools[]` entry
- `"execution": { "taskSupport": "forbidden" }` must be present on every tool

---

## 5. m365agents.local.yml - local debug orchestration

This file is executed by the toolkit during **F5 (local debug)**. It handles app provisioning in the tenant, building the MCP server, and starting the devtunnel.

```yaml
# yaml-language-server: $schema=https://aka.ms/m365-agents-toolkits/v1.11/yaml.schema.json
version: v1.11

provision:
  - uses: teamsApp/create
    with:
      name: MonAgent${{APP_NAME_SUFFIX}}
    writeToEnvironmentFile:
      teamsAppId: TEAMS_APP_ID

  - uses: teamsApp/zipAppPackage
    with:
      manifestPath: ./appPackage/manifest.json
      outputZipPath: ./appPackage/build/appPackage.${{TEAMSFX_ENV}}.zip
      outputFolder: ./appPackage/build

  - uses: teamsApp/validateAppPackage
    with:
      appPackagePath: ./appPackage/build/appPackage.${{TEAMSFX_ENV}}.zip

  - uses: teamsApp/update
    with:
      appPackagePath: ./appPackage/build/appPackage.${{TEAMSFX_ENV}}.zip

  - uses: teamsApp/extendToM365
    with:
      appPackagePath: ./appPackage/build/appPackage.${{TEAMSFX_ENV}}.zip
    writeToEnvironmentFile:
      titleId: M365_TITLE_ID
      appId: M365_APP_ID

deploy:
  - uses: cli/runNpmCommand
    name: install mcp-server dependencies
    with:
      args: install
      workingDirectory: ./mcp-server

  - uses: cli/runNpmCommand
    name: build mcp-server
    with:
      args: run build
      workingDirectory: ./mcp-server
```

**What F5 does in practice:**
1. The toolkit runs `m365agents.local.yml` (provision + deploy)
2. It automatically creates a **devtunnel** and injects its URL into `env/.env.local` as `OPENAPI_SERVER_URL`
3. It starts the MCP server (`npm run dev`)
4. It opens Edge on M365 Copilot with the agent loaded

---

## 6. env/.env.local - environment variables

```bash
# Built-in toolkit variables (auto-managed)
TEAMSFX_ENV=local
APP_NAME_SUFFIX=local
TEAMS_APP_ID=<auto-generated>
M365_TITLE_ID=<auto-generated>
M365_APP_ID=<auto-generated>

# ⚠️ Automatically injected by the toolkit on every F5
OPENAPI_SERVER_URL=https://xxxxxxxx-PPPP.uks1.devtunnels.ms

# Variables to define manually
SNCF_API_KEY=your_navitia_api_key
# DATAVERSE_URL=https://orgXXXXXX.crm12.dynamics.com  (optional if a default value exists in code)
```

**Important:** `OPENAPI_SERVER_URL` changes every time the devtunnel restarts. Do not commit it, do not copy it - the toolkit regenerates it automatically.

---

## 7. MCP Server Express (index.ts)

```typescript
import express from 'express';
import cors from 'cors';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpServer } from './mcp-server.js';

const app = express();
app.use(express.json());

// ⚠️ CRITICAL: sandboxed M365 iframes send origin = "null"
// You must explicitly allow it, otherwise everything is blocked
const ALLOWED_ORIGINS = [
  /https:\/\/.*\.microsoft\.com$/,
  /https:\/\/.*\.cloud\.microsoft$/,
  /https:\/\/.*\.office\.com$/,
  /https:\/\/.*\.devtunnels\.ms$/,
  /http:\/\/localhost:\d+$/,
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || origin === 'null' || ALLOWED_ORIGINS.some(re => re.test(origin))) {
      callback(null, true);
    } else {
      callback(new Error(`CORS blocked: ${origin}`));
    }
  },
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Accept', 'Mcp-Session-Id', 'mcp-session-id',
                   'Last-Event-ID', 'Mcp-Protocol-Version', 'mcp-protocol-version'],
  exposedHeaders: ['Mcp-Session-Id'],
}));
app.options('*', cors());

// Stateless pattern: new server + transport per request
app.post('/mcp', async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
  res.on('finish', () => server.close());
});
// Same for GET and DELETE /mcp

app.listen(PORT, () => console.log(`MCP Server on http://localhost:${PORT}`));
```

### ⚠️ CORS pitfalls
- `origin === 'null'` (string): sandboxed M365 iframes literally send the string `"null"`, not `null`. Test both.
- Do not forget `app.options('*', cors())` for preflight OPTIONS requests.
- `allowedHeaders` must include custom MCP headers (`Mcp-Session-Id`, etc.).

---

## 8. mcp-server.ts - define tools

### Tool without widget (plain text)
```typescript
server.registerTool('monTool', {
  description: '...',
  inputSchema: { param: z.string() },
}, async ({ param }) => {
  return {
    content: [{ type: 'text', text: JSON.stringify(result) }],
    structuredContent: result,
  };
});
```

### Tool with HTML widget (registerAppTool)
```typescript
import { registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';

registerAppTool(server, 'monToolWidget', {
  description: '...',
  inputSchema: { param: z.string() },
}, widgetUri, async ({ param }) => {
  return {
    content: [{ type: 'text', text: 'Summary for the LLM' }],
    structuredContent: data, // ← what the widget receives in result.structuredContent
  };
});
```

### Resource widget
```typescript
import { registerAppResource } from '@modelcontextprotocol/ext-apps/server';

registerAppResource(server, 'Mon Widget', 'ui://mon/widget.html',
  { description: '...' },
  async () => ({
    contents: [{
      uri: 'ui://mon/widget.html',
      mimeType: RESOURCE_MIME_TYPE,
      text: htmlContent,
      // ⚠️ CSP: list ALL external domains used in the widget
      _meta: { ui: { csp: { resourceDomains: ['unpkg.com', 'cdn.jsdelivr.net'] } } },
    }],
  })
);
```

---

## 9. Minimal package.json

```json
{
  "type": "module",
  "scripts": {
    "build": "tsc",
    "start": "node --env-file=.env dist/index.js",
    "dev": "node --env-file=.env --import tsx --watch src/index.ts"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.12.1",
    "@modelcontextprotocol/ext-apps": "^1.0.0",
    "express": "^4.21.0",
    "cors": "^2.8.5",
    "zod": "^3.25.0"
  },
  "devDependencies": {
    "tsx": "^4.19.0",
    "typescript": "^5.6.0"
  }
}
```

Note: `"type": "module"` is required for ESM imports. Source files use `.js` in imports even though they are `.ts` files (TypeScript ESM convention).

---

## 10. tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true
  }
}
```

`"module": "NodeNext"` and `"moduleResolution": "NodeNext"` are essential for ESM imports with `.js` extensions.

