# Skill: MCP App CSP - resourceDomains

> Short but critical. Without this config, any external resource (map tiles, fonts, CDN libraries) is silently blocked by M365.

---

## The problem

MCP App widgets run inside a **sandboxed M365 iframe**. M365's CSP (Content Security Policy) blocks all external resource loading by default (images, scripts, styles, tiles...).

CDN scripts such as `unpkg.com` load, but network requests to other domains (for example: map tiles, API) are blocked without any visible explicit error.

---

## The solution: `_meta.ui.csp.resourceDomains`

In `mcp-server.ts`, each widget resource must declare the allowed domains:

```typescript
registerAppResource(server, 'Mon Widget', 'ui://widget.html',
  { description: '...' },
  async () => ({
    contents: [{
      uri: 'ui://widget.html',
      mimeType: RESOURCE_MIME_TYPE,
      text: widgetHtml,
      _meta: {
        ui: {
          csp: {
            resourceDomains: [
              'unpkg.com',
              'cdn.jsdelivr.net',
              // Add here all domains used in the widget
            ]
          }
        }
      },
    }],
  })
);
```

---

## Common domains to declare

| Usage | Domains to add |
|-------|----------------|
| Fluent UI Web Components | `unpkg.com` |
| MCP Apps ext-apps, Fluent tokens | `cdn.jsdelivr.net` |
| CARTO tiles (Leaflet map) | `basemaps.cartocdn.com`, `a.basemaps.cartocdn.com`, `b.basemaps.cartocdn.com`, `c.basemaps.cartocdn.com`, `d.basemaps.cartocdn.com` |
| Leaflet CSS/JS | `unpkg.com` (already listed) |
| Google Fonts | `fonts.googleapis.com`, `fonts.gstatic.com` |

### Complete example for a widget with a map

```typescript
_meta: {
  ui: {
    csp: {
      resourceDomains: [
        'unpkg.com',
        'cdn.jsdelivr.net',
        'basemaps.cartocdn.com',
        'a.basemaps.cartocdn.com',
        'b.basemaps.cartocdn.com',
        'c.basemaps.cartocdn.com',
        'd.basemaps.cartocdn.com',
      ]
    }
  }
}
```

---

## ⚠️ Pitfalls

### 1. CARTO has 4 subdomains + the main domain
CARTO tiles use `{s}` = `a`, `b`, `c`, `d` as load-balancing subdomains. You must declare **all 5** (the main domain + the 4 subdomains), otherwise some tiles are blocked.

```
✅ basemaps.cartocdn.com
✅ a.basemaps.cartocdn.com
✅ b.basemaps.cartocdn.com
✅ c.basemaps.cartocdn.com
✅ d.basemaps.cartocdn.com
```

### 2. Blocking is silent
M365 does not raise a visible error when a domain is blocked. Typical symptoms:
- Leaflet map: markers visible but gray background (tiles blocked)
- Missing fonts: system fallback without warning
- Missing images: empty space

### 3. CSP config is per resource, not global
Each `registerAppResource` has its own config. If you have 3 widgets, each one has its own `resourceDomains`. Copy the config across widgets.

### 4. Rebuild required
The CSP config is in `mcp-server.ts`. After modifying it: run `npm run build` then restart the server.

---

## Debugging

To identify a blocked domain:
1. Open Edge/Chrome DevTools (F12) in M365
2. **Network** tab → filter by "blocked" or look for CSP errors in **Console**
3. Look for messages such as: `Refused to load ... because it violates the following Content Security Policy directive`
4. Add the relevant domain to `resourceDomains` and rebuild
