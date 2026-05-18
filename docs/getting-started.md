# Getting started guide - From zero to the M365 agent

> **Who is this for?** This guide is intended for someone who has never used VS Code, Node.js, or Microsoft 365 developer tools. It documents exactly what to install and in what order to reproduce this project. Each step corresponds to something the first developer on this project had to figure out by themselves.

---

## Step 0 - Account prerequisites

Before installing anything, make sure you have:
- ✅ A **Microsoft 365 account** (E3, E5, Business Premium...)
- ✅ The **Copilot 365** license (required so the agent is accessible in the Teams Copilot interface)
- ✅ A **GitHub account** (free)
- ✅ **Administrator access** on your machine (to install software)

### ⚠️ Note on the GitHub Copilot plan and AI models for vibe coding

GitHub Copilot comes in several plans. The **free plan** gives access to less capable models, which are less suited to a complex project like this one.

**For serious work, a paid plan is strongly recommended:**

| Plan | Available models |
|------|------------------|
| Free | GPT-4o, Claude 3.5 Sonnet (very limited quota) |
| **Pro** | Claude Sonnet 4.6, GPT-4.1, GPT-5... extended quota |
| **Business** | Same as Pro + enterprise controls |

> This project was developed with a **paid plan** (Pro or Business) and the **Claude Sonnet 4.6** model. The quality of generated code, understanding of context, and ability to follow complex instructions depend directly on the model being used.

### Monitor your credit usage

Paid plans include a monthly **"premium requests"** quota. Requests sent to advanced models (Claude Sonnet, GPT-5...) consume that quota faster.

To see your usage in VS Code: click the Copilot icon in the bottom-right corner → **Usage**

![Copilot Premium Usage in VS Code](screenshots/copilot-premium-usage.png)

*Here: 100% of the "Included premium requests" quota has been used - the system switches to the "Overage Budget" (billing beyond the plan). The quota resets on the 1st of the month.*

> 💡 **Tip:** enable a limited overage budget (for example: $10) so you are not blocked at the end of the month without warning. Configurable in GitHub settings → Billing.

---

## Step 1 - Install Git

Git is required to clone and manage the source code.

1. Go to [git-scm.com/downloads](https://git-scm.com/downloads)
2. Download and install Git for Windows
3. During installation, keep the default options
4. Verify the installation: open a terminal and type:
   ```bash
   git --version
   # Should display: git version 2.x.x
   ```

---

## Step 2 - Install Node.js

Node.js is the runtime that executes the MCP Server.

1. Go to [nodejs.org](https://nodejs.org)
2. Download the **LTS** (Long Term Support) version - currently Node.js 20 or 22
3. Install with the default options
4. Verify:
   ```bash
   node --version   # v20.x.x or v22.x.x
   npm --version    # 10.x.x
   ```

> ⚠️ Do not use Node.js 16 or lower - native `fetch` is only available starting with Node.js 18.

---

## Step 3 - Install VS Code

VS Code is the code editor.

1. Go to [code.visualstudio.com](https://code.visualstudio.com)
2. Download and install it
3. Open VS Code

---

## Step 4 - Install VS Code extensions

Extensions can be installed from the Extensions panel (square icon in the left bar, or `Ctrl+Shift+X`).

### Required extension 1: M365 Agents Toolkit

This is the extension that handles the devtunnel, provisioning the agent in M365, and starting with F5.

1. In VS Code, open Extensions (`Ctrl+Shift+X`)
2. Search for: **"Teams Toolkit"** or **"M365 Agents Toolkit"**
3. Install the Microsoft extension (publisher: Microsoft)
4. A new panel appears in the left bar (Teams icon)

> 💡 The name changed: formerly "Teams Toolkit", now "M365 Agents Toolkit". Both work the same way.

### Required extension 2: GitHub Copilot

GitHub Copilot is the AI assistant built into VS Code.

1. Search for: **"GitHub Copilot"**
2. Install the GitHub extension
3. Sign in with your GitHub account when prompted

### Useful extension: GitHub Copilot in the terminal

**This is what gives you an AI conversation directly in the VS Code terminal - the way this project was developed.**

1. Open the integrated VS Code terminal: `` Ctrl+` `` (or `Ctrl+ù` depending on the keyboard)
2. Install the GitHub CLI:
   ```bash
   winget install GitHub.cli
   ```
   Or from [cli.github.com](https://cli.github.com)
3. Sign in:
   ```bash
   gh auth login
   ```
   Follow the instructions (a browser opens for authentication)
4. Start a Copilot conversation in the terminal:
   - Through the VS Code command palette: `Ctrl+Shift+P` → **"GitHub Copilot: Open Agent"** (or "Open Copilot in Terminal")
   - Or directly from the VS Code Copilot panel (chat icon in the left bar)

> 💡 This entire project was developed by dictating requests in French in this terminal, without writing code manually.

---

## Step 4b - Launch Copilot in the terminal (details)

Once GitHub CLI is installed and connected, here is how to start a Copilot session in the VS Code terminal.

### 1. Open a new terminal

In VS Code: **Terminal** menu → **New Terminal** (or `Ctrl+Shift+ù`)

![Terminal menu → New Terminal](screenshots/vscode-terminal-menu.png)

### 2. Type the `Copilot` command

In the terminal that opens (PowerShell), type:

```
Copilot
```

![Copilot command in the terminal](screenshots/vscode-terminal-copilot-cmd.png)

### 3. Copilot starts

GitHub Copilot CLI launches with its interface in the terminal. The welcome message shows the version and the number of loaded skills/plugins.

![GitHub Copilot started in the terminal](screenshots/copilot-terminal-started.png)

The message `Environment loaded: X hooks, X skills, X MCP server, X plugins, X agents, Visual Studio Code connected` confirms that everything is loaded correctly.

### 4. Check installed skills

To see the list of available skills, type `/skills` then press Enter:

![The /skills command in Copilot](screenshots/copilot-terminal-skills.png)

The full list of skills is displayed with their status (enabled/disabled):

![Copilot skills list (36/36)](screenshots/copilot-terminal-skills-list.png)

> 💡 Skills are Copilot's specialized capabilities (for example: MCP widget generation, Copilot Studio authoring, etc.). For this project, the Copilot Studio skills are particularly useful.

### 5. Exit Copilot

Press **Escape** to leave the Copilot interface and return to the normal PowerShell terminal.

---

## Step 5 - Clone the project (optional)

> If you want to use this project as a base, clone it. If you prefer to start a blank project, go directly to the next step and use the reference skills as a guide.

```bash
git clone https://github.com/romain-gerard-exp/SNCFTrainAgentV3.git
cd SNCFTrainAgentV3
```

---

## Step 6 - Create the local configuration file

The `mcp-server/.env` file is not included in the repo (gitignored). You need to create it from the provided template:

```bash
cd mcp-server
copy .env.sample .env
```

Then open `mcp-server/.env` and fill in the following variables:

| Variable | Description | Where to find it |
|----------|-------------|------------------|
| `SNCF_API_KEY` | Navitia API key | [navitia.io](https://www.navitia.io/) > create a free account > user profile |
| `PORT` | Server port | Keep `3978` |
| `DATAVERSE_URL` | Power Platform environment URL | make.powerapps.com > Settings > Session > Instance URL |
| `DATAVERSE_TENANT_ID` | Azure AD Tenant ID | Azure Portal > Entra ID > Overview > Tenant ID |
| `DATAVERSE_TABLE` | Plural logical name of the requests table | make.powerapps.com > Tables > your table > Advanced settings > Plural logical name |

> Dataverse variables (`DATAVERSE_URL`, `DATAVERSE_TENANT_ID`, `DATAVERSE_TABLE`) are optional if you are not using Dataverse integration.

> ⚠️ **Dataverse columns**: the source code uses the logical column names from the demo environment (prefix `cr457_`). If you use your own table, you will need to adapt the column names in `mcp-server.ts` and the HTML widgets. To get your names: in [make.powerapps.com](https://make.powerapps.com), open the table > **Columns** > **Export columns** (CSV). Give that CSV to an AI so it can automatically replace the references in the code.

---

## Step 7 - Install Node.js dependencies

```bash
cd mcp-server
npm install
```

---

## Step 8 - Sign in to M365 in VS Code

1. In VS Code, click the **M365 Agents Toolkit** icon in the left bar
2. Click **"Sign in to Microsoft 365"** in the **ACCOUNTS** section
3. Sign in with the account that has the Copilot 365 license
4. In the **ENVIRONMENT** section, check that the `dev` environment no longer shows the warning (the toolkit displays "Sign in with your correct Azure account" but it is indeed the Microsoft 365 work account, the same one used for Teams)

![M365 Agents Toolkit in VS Code](screenshots/vscode-m365-toolkit.png)

*The M365 Agents Toolkit panel shows the ACCOUNTS, ENVIRONMENT, DEVELOPMENT, and LIFECYCLE sections. If the warning "Sign in with your correct Azure account" appears under the environment, click it and sign in with the Microsoft 365 work account (no Azure subscription needed, it is the same account used for Teams).*

---

## Step 9 - Run the agent in debug mode

### Open the Run and Debug panel

In VS Code, there are two ways to access debugging:
- **Keyboard shortcut:** press `F5` directly (immediately launches the last selected profile)
- **Run and Debug panel:** click the icon in the left bar (triangle with a bug), then click the **green ▶ button** at the top

![VS Code Run and Debug panel](screenshots/vscode-run-debug.png)

*The green ▶ button at the top of the "RUN AND DEBUG" panel starts debugging. The dropdown next to it ("Debug in...") lets you choose the profile.*

### Select the correct profile

If several profiles appear in the dropdown, select **"Debug in Copilot (Edge)"**.

> 💡 The first time, if the list is empty or F5 does nothing, check that the **M365 Agents Toolkit** extension is installed - it is the one that adds the debug profile.

### What happens after F5

VS Code will automatically:
1. Create a **devtunnel** (public HTTPS tunnel to your localhost)
2. **Build** the TypeScript MCP server (`npm run build`)
3. **Upload** the app to your M365 tenant
4. Open **Edge** on [m365.cloud.microsoft](https://m365.cloud.microsoft)

In Edge, go to **Copilot** → the "SNCF Train V3" agent should appear in the list.

> ⚠️ The first time, M365 may take a few minutes to recognize the agent. If the agent does not appear after 2-3 minutes, run F5 again.

> ⚠️ If Edge opens but you see an MCP server connection error, check that the "MCP Server" terminal in VS Code does not show a startup error.

---

## Step 10 - Stop debugging cleanly (between two tests)

When you stop a debug session and want to start a clean one again, you need to do some cleanup - otherwise local servers keep running in the background and the next F5 may hit port conflicts.

### 1. Close the Edge browser opened by debug

Simply close the Edge window that opened on M365 Copilot.

### 2. Stop debugging in VS Code

Click the red square ■ in the debug bar at the top of VS Code (or `Shift+F5`).

### 3. Kill any server terminals still running

After stopping debug, several terminals often remain open and active (MCP server, devtunnel...). They must be killed manually.

**Method:** Right-click the relevant terminal → **Kill Terminal**

![Kill Terminal in VS Code](screenshots/vscode-kill-terminal.png)

*In this screenshot: the "Start backend Task" terminal is running the MCP server (`npm start`, `node dist/index.js`). Right-click → "Kill Terminal" stops it cleanly.*

> 💡 Terminals created by the toolkit have recognizable names: "Start local tunnel", "Start backend", "Build project", etc. Identify them and kill them all before running F5 again.

> ⚠️ If you do not kill the terminals and you run F5 again, you may get an `EADDRINUSE: address already in use` error - port 3978 (or another one) is still occupied by the old server instance.

---

## Summary of prerequisites

| Tool | Minimum version | Link |
|-------|-----------------|------|
| Git | 2.x | [git-scm.com](https://git-scm.com/downloads) |
| Node.js | 18 LTS (recommended: 20 or 22) | [nodejs.org](https://nodejs.org) |
| VS Code | latest version | [code.visualstudio.com](https://code.visualstudio.com) |
| GitHub CLI | latest version | [cli.github.com](https://cli.github.com) |
| M365 Agents Toolkit extension | latest version | via VS Code Extensions |
| GitHub Copilot extension | latest version | via VS Code Extensions |
| M365 account with Copilot license | - | through your organization |
| Navitia API key | - | [navitia.io](https://www.navitia.io) |

---

## Start your own agent - starter prompts

> Once the environment is ready, here is how to start a new agent project similar to this one by giving GitHub Copilot the right prompts in the terminal. The key: **always provide context and point to the reference skills** - Copilot is much more effective when it knows exactly where to look.

The prompts below are templates to adapt to your case. They are written to be copy-pasted into the Copilot terminal (`Copilot` in the VS Code terminal).

---

### Phase 1 - Create the base agent with an MCP Server

**When?** Starting from an empty project or an M365 Agents Toolkit template cloned from a Copilot Studio environment.

**Example prompt:**

```
I want to create an M365 Copilot declarative agent connected to a Node.js/Express/TypeScript MCP Server.
The agent must allow [DESCRIBE WHAT THE AGENT DOES - e.g. "search products in a catalog and display the results"].

For reference, read this skill that documents exactly how to wire this type of project:
docs/skills/declarative-agent-mcp-setup.md

The agent must have:
- A correct manifest.json and declarativeAgent.json (schema v1.6)
- An ai-plugin.json in v2.4 with type RemoteMCPServer
- An Express MCP Server with CORS handling origin="null"
- At least one tool: [DESCRIBE THE FIRST TOOL - e.g. "searchProducts(query: string)"]

The project is already cloned locally. Start by analyzing the existing structure.
```

> 💡 **Why this works:** by pointing to `declarative-agent-mcp-setup.md`, Copilot knows the exact values (`schema_version: "v2.4"`, `RemoteMCPServer`, `OPENAPI_SERVER_URL`, CORS handling for `origin="null"`) without having to reinvent them.

---

### Phase 2 - Add a visual widget for a tool

**When?** When a tool returns data that deserves a visual presentation (list of results, table, map...).

**Example prompt:**

```
I want to add a visual HTML widget for the tool [TOOL_NAME].

For reference, read these two skills:
- docs/skills/mcp-app-widgets.md  (widget patterns, registerAppTool, structuredContent)
- docs/skills/mcp-app-csp-resources.md  (CSP resourceDomains configuration)

The tool returns this data format:
[PASTE A REAL JSON EXAMPLE OF THE TOOL RESPONSE HERE]

I want the widget to display [DESCRIBE THE DESIRED RENDERING - e.g. "a list of cards with image, title, price, and a 'View details' button"].

Use Fluent UI for styling. Handle light/dark themes.
```

> 💡 **Why this works:** giving the real JSON example from the tool prevents Copilot from inventing the data format. The skill explains exactly where the data arrives (`result.structuredContent`), the required `</style>` tag, and the pitfalls of event listeners being lost after `innerHTML`.

---

### Phase 3 - Add an interactive Leaflet map

**When?** When the data contains geographic coordinates or place names to locate.

**Example prompt:**

```
I want to add an interactive Leaflet map in the widget [WIDGET_NAME].
The map must display [DESCRIBE - e.g. "one marker for each place returned by the tool, with a popup containing the name and address"].

For reference, read this skill:
docs/skills/leaflet-interactive-map-widget.md

The place coordinates are [DESCRIBE - e.g. "in data.places[].lat and data.places[].lng" OR "must be resolved from a city dictionary"].

The map must take all the available height in the widget.
```

> 💡 **Why this works:** the skill details the 6 classic errors (ESM import, OSM blocked, `{r}` in the URL, `invalidateSize`, height 0, "Map already initialized"). Without this skill, each of these errors can cost 30 minutes to debug.

---

### Phase 4 - Connect Dataverse

**When?** When you want to persist data in Power Platform (create, read, modify records).

**Example prompt:**

```
I want to connect this MCP Server to Dataverse to [DESCRIBE - e.g. "store and read travel requests"].

For reference, read this skill:
docs/skills/dataverse-odata-integration.md

The Dataverse table is called [PLURAL_LOGICAL_NAME - e.g. "cr457_myapp_requests"] and contains these columns:
- [LOGICAL_NAME] : [TYPE] - [DESCRIPTION]
- [LOGICAL_NAME] : [TYPE] - [DESCRIPTION]

> 💡 **Tip for getting the schema without writing it all by hand:** in [make.powerapps.com](https://make.powerapps.com), open the table, go to **Columns**, then **Export columns** (CSV). Paste the CSV content directly into the prompt. The agent will then know the exact logical names and types without errors.

I want to implement these operations:
1. List all records (with optional email filter)
2. Create a record
3. Update an existing record

Use InteractiveBrowserCredential (no secret, browser popup).
The Dataverse URL is [YOUR_URL] and the tenant ID is [YOUR_TENANT_ID].
```

> 💡 **Why this works:** giving the exact logical column names (with your publisher prefix, e.g. `cr457_`) avoids `800608ad` errors and missing columns. The skill also explains how to retrieve the ID from the `OData-EntityId` header after a POST.

>
> ⚠️ **If you clone this project**: the column names in `mcp-server.ts` and the HTML widgets (`cr457_...`) match the demo environment. You must replace them with those from your table. Export your columns from Power Apps (CSV) and give the file to an AI to adapt the code automatically.

---

### General advice for prompting Copilot well

**✅ Always do this:**
- Point to the relevant reference skill (`docs/skills/...`) in the prompt
- Provide a real JSON example of the data (not a theoretical schema)
- Describe the expected result, not the method (`"I want the user to see X"`, not `"create a function Y"`)
- Verify the result in the browser before moving to the next step

**❌ Avoid:**
- Asking for multiple features in a single prompt (one feature at a time)
- Forgetting to specify the context of the existing project
- Manually editing complex YAML or TS files without using Copilot (risk of breaking details like the closing `</style>`)
