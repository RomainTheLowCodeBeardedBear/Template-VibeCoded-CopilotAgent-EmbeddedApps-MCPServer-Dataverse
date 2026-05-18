# Skill: MCP App Widgets - Patterns and pitfalls

> Reference for building HTML widgets displayed in M365 Copilot via MCP Apps. Based on lessons learned from the SNCFTrainAgentV3 project.

---

## Principle

An MCP App widget is a self-contained HTML file rendered inside a sandboxed iframe in M365 Copilot chat. It receives tool data through the `App` API and updates its DOM accordingly.

```
Tool result (structuredContent)
        │
        ▼
  App.ontoolresult(result)
        │
        ▼
  renderData(result.structuredContent)
        │
        ▼
  root.innerHTML = generateHtml(data)
```

---

## 1. Basic HTML template

```html
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- External libraries BEFORE the module (synchronous loading) -->
  <script src="https://unpkg.com/@fluentui/web-components@beta/dist/web-components.min.js"></script>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; padding: 16px; font-family: var(--fontFamilyBase, 'Segoe UI', sans-serif); }
  </style>
  <!-- ⚠️ </style> REQUIRED - see pitfalls section -->
</head>
<body>
  <div id="root"></div>

  <script type="module">
    // ⚠️ ALWAYS use a named import { App }, never default
    import { App } from 'https://cdn.jsdelivr.net/npm/@modelcontextprotocol/ext-apps/+esm';
    import { webLightTheme, webDarkTheme } from 'https://cdn.jsdelivr.net/npm/@fluentui/tokens/+esm';

    const root = document.getElementById('root');

    // ── Local state ──────────────────────────────────────
    let currentData = null;
    let editMode = false;

    // ── Theme ────────────────────────────────────────────
    function applyTheme(theme) {
      const tokens = theme === 'dark' ? webDarkTheme : webLightTheme;
      for (const [k, v] of Object.entries(tokens))
        document.documentElement.style.setProperty('--' + k, v);
    }

    // ── Rendering ────────────────────────────────────────
    function render(data) {
      currentData = data;
      root.innerHTML = `<div>${data.title}</div>`;
      // Attach events AFTER innerHTML
      root.querySelector('[data-action="save"]')?.addEventListener('click', handleSave);
    }

    function renderLoading() {
      root.innerHTML = `<div>Loading…</div>`;
    }

    function renderError(msg) {
      root.innerHTML = `<div style="color:red">${msg}</div>`;
    }

    renderLoading();

    // ── MCP App ──────────────────────────────────────────
    const app = new App({ name: 'mon-widget', version: '1.0.0' });

    app.ontoolresult = (result) => {
      // ⚠️ Data is ALWAYS in result.structuredContent
      // Never result.data, never result directly
      const data = result.structuredContent;
      if (data) render(data);
      else renderError('No data received');
    };

    app.onhostcontextchanged = (ctx) => {
      if (ctx.theme) applyTheme(ctx.theme);
      if (ctx.userEmail) savedEmail = ctx.userEmail;
    };

    app.onteardown = () => ({});

    await app.connect();

    const ctx = app.getHostContext();
    if (ctx?.theme) applyTheme(ctx.theme);
  </script>
</body>
</html>
```

---

## 2. ⚠️ Critical pitfall: missing `</style>` tag

**Symptom**: the widget shows an empty gray rectangle, nothing is displayed.

**Cause**: when the `</style>` tag is missing or disappears after an edit, the browser interprets all following HTML/JS as CSS. The DOM is never built.

**Rule**: every time you edit a `<style>` block, verify that the closing `</style>` is present in `new_str`. Never cut a style block without including the closing tag.

```html
<!-- ✅ CORRECT -->
<style>
  .card { padding: 12px; }
</style>

<!-- ❌ BROKEN - everything after this is ignored -->
<style>
  .card { padding: 12px; }
<!-- no more </style> -->
<div>this div will not exist</div>
```

---

## 3. registerAppTool vs registerTool

| | `server.registerTool` | `registerAppTool` |
|---|---|---|
| Import | `@modelcontextprotocol/sdk` | `@modelcontextprotocol/ext-apps/server` |
| Displays a widget | ❌ No | ✅ Yes |
| Usage | Pure text tool (LLM) | Tool with visual rendering |

```typescript
// Tool WITHOUT widget
server.registerTool('searchPlaces', { ... }, async (args) => ({
  content: [{ type: 'text', text: JSON.stringify(result) }],
  structuredContent: result,
}));

// Tool WITH widget
registerAppTool(server, 'searchJourneys', { ... }, 'ui://widget.html',
  async (args) => ({
    content: [{ type: 'text', text: 'LLM summary' }],
    structuredContent: data, // ← received in ontoolresult
  })
);
```

---

## 4. State + re-render pattern (without a framework)

The widget often re-renders: initial state → loading → error/success. Manage state manually:

```javascript
// Module-level state variables
let currentData = null;
let editMode = false;
let savedEmail = '';
let lastError = null;
let isLoading = false;

// Central render function that reads the state
function renderForm(opts = {}) {
  const { error = null, loading = false, success = null } = opts;

  if (success) {
    root.innerHTML = successHtml(success);
    return;
  }

  root.innerHTML = buildFormHtml(currentData, { error, loading });

  // ⚠️ Attach events AFTER innerHTML (old listeners are lost)
  document.getElementById('btn-confirm')?.addEventListener('click', handleConfirm);
  document.getElementById('btn-back')?.addEventListener('click', handleBack);
}
```

### Event delegation - robust alternative to lost listeners

```javascript
// Delegation on root: survives re-renders
root.addEventListener('click', (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'confirm') handleConfirm();
  if (action === 'back') handleBack();
  if (action === 'edit') handleEdit();
});
```

---

## 5. structuredContent - what the widget receives

```javascript
app.ontoolresult = (result) => {
  // ✅ Always here
  const data = result.structuredContent;

  // ❌ These patterns DO NOT WORK
  // result.data         → undefined
  // result.content      → array of {type, text}, not the structured data
  // result              → raw MCP object, not the data

  if (data) render(data);
};
```

---

## 6. callServerTool - call a tool from the widget

To let a widget call the server again (for example: a "Refresh" button):

```javascript
async function refreshData(params) {
  try {
    const result = await app.callServerTool('monTool', params);
    const data = result.structuredContent;
    if (data) render(data);
  } catch (err) {
    renderError(err.message);
  }
}
```

---

## 7. External libraries in the widget

Rule: external libraries must be in `resourceDomains` (see CSP skill) AND loaded before the module if they expose globals.

```html
<head>
  <!-- Loaded through classic <script src> → available as window.X -->
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
</head>
<body>
  <script type="module">
    // Access through window.L, NOT through import
    const L = window.L; // ✅
    // import L from 'leaflet' → ❌ fails silently if there is no default export
  </script>
</body>
```

---

## 8. Escaping HTML

Always escape user data before injecting it into innerHTML:

```javascript
function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
// Usage in templates
root.innerHTML = `<div>${escapeHtml(data.title)}</div>`;
```

---

## 9. Dataverse / API call from the widget

The widget cannot call Dataverse directly (CSP). Go through an MCP tool:

```javascript
// ✅ Through callServerTool (the server calls Dataverse)
const result = await app.callServerTool('createDemand', { from, to, email });

// ❌ fetch() to Dataverse from the widget → blocked by CSP
```

---

## 10. Dataverse columns in widgets

Widgets that display or edit Dataverse data (for example: `demands-list-widget.html`) directly reference logical column names (for example: `cr457_outbounddeparturecity`). These names are specific to the demo environment.

**If you reproduce this project on your own Dataverse:** replace all `cr457_*` names in the HTML widgets with the ones from your table. To get your logical names:

1. [make.powerapps.com](https://make.powerapps.com) > Tables > your table > **Columns**
2. Click **Export columns** (CSV)
3. Give this CSV to an AI together with the widget files so it can automatically adapt the references

Relevant files:
- `mcp-server/src/mcp-server.ts` (column mapping in `createDemand`)
- `mcp-server/src/dataverse-api.ts` (`$filter` by email)
- `mcp-server/assets/demands-list-widget.html` (display + editing)
- `mcp-server/assets/sncf-journeys-widget.html` (inline form)
- `mcp-server/assets/demand-form-widget.html` (confirmation form)
