# Work Tools theme kit

Everything needed to make a new single-file tool look and behave like the Work Tools suite from the start:
the **Soft Platinum** look, **GitHub light** and **GitHub dark**, switched per tool from a settings gear.

| File | What it is |
|---|---|
| `starter.html` | A complete, working tool template with everything inline. Copy it, rename it, replace the demo content. |
| `worktools-theme.css` | The theme (Soft Platinum v2) followed by the GitHub skin v2, unchanged from the suite. |
| `worktools-theme.js` | The small head script that applies the saved theme and fills the theme switch. |
| `README.md` | This guide. It also works as a `CLAUDE.md` (or part of one) in another project. |

The CSS and JS are byte-for-byte the copies every tool in the suite carries, so a tool built from this kit
matches the existing ones exactly.

---

## Starting a new tool

1. Copy `starter.html` and name it after the tool, e.g. `beam_check.html`. The file name matters: the theme
   choice is saved under `worktools.theme:<file name>`, so every tool keeps its own theme.
2. Change `<title>`, the `.brand` text, `APP_VERSION`, the `STORE` prefix used for localStorage keys, and the
   two headings that say "NEW TOOL" / "new_tool" in the `<style>`.
3. Replace the demo content in `<main>` and the sidebar. Delete the sidebar (and its toggle) if the tool has
   no sidebar. Delete the help button if the tool has no help.
4. Keep the three shared blocks untouched: the head `<script>` ("Work Tools theme"), the theme block at the
   top of `<style>` ("SOFT PLATINUM THEME — v2") and the skin block at the end ("GITHUB SKIN — v2").
   The tool's own CSS goes between them; dark-only fixes go after the skin.

### Using the files instead of the starter
For a project with a build step or shared assets, link them instead of pasting:

```html
<head>
  <script src="worktools-theme.js"></script>      <!-- in the head, so the page draws in the right theme -->
  <link rel="stylesheet" href="worktools-theme.css">
  <style> /* the tool's own rules */ </style>
  <style> /* GitHub dark: the tool's own colours */ </style>
</head>
```

The suite pastes the skin *after* the tool's own rules so it wins ties. If you link the combined file first,
a tool rule may out-rank a skin rule in GitHub mode; check both GitHub modes after writing tool CSS, and move
any losing rule into a `:root[data-theme^="github"]` override.

---

## How the themes work

- **Platinum** is the default: no attribute on `<html>`.
- **GitHub light**: `<html data-theme="github">`. **GitHub dark**: `<html data-theme="github-dark">`.
- Everything is driven by `--sp-*` tokens (plus a few `--gh-*` in the skin). Each mode only changes token
  values and a few finishes, so **anything built from the theme's classes and tokens works in all three
  modes for free**.
- `worktools-theme.js` reads `localStorage["worktools.theme:<file name>"]` (`github`, `github-dark`,
  anything else = Platinum), applies it before the page draws, follows changes from other tabs, and fills
  every `<div data-theme-choice></div>` with the Platinum / Light / Dark switch. `window.WorkToolsTheme`
  offers `get()`, `set(theme)` and `key`.

---

## Layout rules

```
┌ title bar ─────────────────────────────────────────────────────────────────┐
│ [▯] Tool name v3   tool controls …          spacer …   [Main action] [?] [⚙] │
├ sidebar ─┬ main ─────────────────────────────────────────────────────────────┤
│          │ cards, wells, tables …                                            │
├──────────┴───────────────────────────────────────────────────────────────────┤
│ live state (counts, selection, file)                 where data lives / hint │
└ status bar ──────────────────────────────────────────────────────────────────┘
```

- **Title bar** (`<header class="titlebar">`), left-aligned. Left to right: sidebar toggle (only with a
  sidebar), `<div class="brand">Name<span class="ver">vN</span></div>`, the tool's controls,
  `<div class="spacer"></div>`, right-hand actions, help button, settings gear **last**. No logo, no
  pinstripes or grooves (in dialogs either), no badge round the version.
- **Sidebar toggle**: `<button class="btn side-toggle" aria-expanded="true" aria-controls="side">` with the
  panel icon. The theme shows it held down while `aria-expanded="true"`, so the script must set it every
  time the sidebar opens or closes, including the remembered state on load and any automatic collapse on
  narrow screens. One toggle per sidebar; a right-hand panel gets a second toggle at the right end with the
  mirrored icon (`<path d="M10 2.5v11"/>`).
- **Settings gear** (`.settings` > `.icon-btn.settings-btn` + `.menu.settings-menu`), the last item in the
  title bar. Where a tool has a document switcher in the title bar, the gear sits immediately to its left
  with a thin divider between them. Contents in this order:
  1. `menu-head` "Theme" + `<div data-theme-choice></div>`
  2. if the tool stores data: `menu-sep`, `menu-head` "Data", then Back up…, Restore…, Import…, Export…
     (whole-app data in and out; document actions such as Save, Print, Export DXF stay where they are)
  3. any app-wide settings
  Click toggles; Escape and a click outside close it and return focus to the gear; Up/Down move between
  items; choosing an item closes it, choosing a theme doesn't. The starter has all of this.
- **Status bar** on every tool: `<footer class="status"><span>left</span><span>right</span></footer>`.
  Left is live state; right is where the data is kept ("Saved in this browser") or a useful hint. Don't just
  repeat the tool's name.
- Narrow widths: test at 800 px and phone width. No horizontal page scroll; wide tables scroll inside their
  card. The starter's sidebar opens over the main area below 650 px.
- If a tool has two tall columns, give each its own scrollbar on wide screens rather than scrolling the page.

## Components

Use the theme's classes; don't restyle them per tool.

| Need | Markup |
|---|---|
| Button | `.btn` · main action `.btn.primary` (green) · `.btn.danger` · small `.btn.sm` |
| Default button (what Enter does) | wrap it: `<span class="ring"><button class="btn primary">…</button></span>` |
| Switch / choice | `.seg` with buttons, the chosen one `.on` + `aria-pressed="true"` (pressed grey, blue text) |
| Toggled toolbar button | `.btn` with `.on` (same pressed look) |
| Card | `<section class="card"><h3>Title</h3><div class="card-body">…</div></section>` |
| Fields | `.fields` > `.field` > `label` + `.inp` (input/select + optional `.unit`); calculated: `.inp.readonly` |
| Sunken list / table area | `.well` |
| Table | `table.table`, numbers `.num`; dense data `.table.flat` |
| Utilisation | `.meter` (`.warn`, `.fail`) with `<span style="width: 79%">` |
| Status badge | `.badge` (`.warn`, `.fail`) with `<span class="lamp"></span>` |
| Tabs | `.tabs` > `.tab` (`.on`), then `.tab-panel` |
| Menu | `.menu` with `role="menuitem"` buttons, `.menu-sep`, `.menu-head` |
| Dialog | `.backdrop` > `.dialog` > `.dialog-head` (h2, left-aligned) / `.dialog-body` / `.dialog-foot` |
| Sidebar | `nav.side` > `.side-head` + `.well` of rows; selected row `var(--sp-selection)` |

- **Colour**: green is for the main action only. Blue is for links, focus rings and selection, never a
  filled "chosen" state. Amber and red for warnings and failures.
- **Type**: the UI font (`var(--sp-font)`) in **sentence case** for headings, buttons, labels and empty
  states. No uppercase, letter-spaced or monospace labels; monospace is for code, numbers, coordinates and
  data cells.
- **Keep flat** (no theme finish): 3D viewports, maps, canvases, drawing sheets, very dense data tables,
  printed output.

## Icons

- One family: `viewBox="0 0 16 16"`, `fill="none" stroke="currentColor" stroke-width="1.4"
  stroke-linecap="round" stroke-linejoin="round"`, outline only. Exceptions: the settings gear (24-unit
  grid, as in the starter) and dot glyphs (drag handles, status dots).
- **16 px** everywhere: title bars, toolbars, menus, sidebars, row buttons. Dropdown carets are 10 px:
  `<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3.5l3 3 3-3"/></svg>`.
- Never thinner than 1.4 px on screen. If an icon must be smaller than 16 px, keep the drawing and raise the
  stroke: 1.4 × 16 / size (14 px → 1.6, 12 px → 1.87).
- **Buttons**: title-bar icon buttons are 30×24 (the skin sizes `.titlebar .icon-btn`, `.settings-btn`,
  `.help-btn`). Row action buttons are 24×24, transparent until hover (the starter's `.row-btn`); in a very
  dense table row use 20×20 with a 14 px icon at stroke 1.6.
- **No text characters as icons** (× ✕ ✎ ▲ ▼ ◀ ‹ » + − ⋯ ⧉ …): use the drawings below, or a plain word.
- **Same action, same drawing:**

| Action | Paths (16-unit grid) |
|---|---|
| Close / remove × | `<path d="M4 4l8 8M12 4l-8 8"/>` |
| Chevron down / up | `<path d="M4 6l4 4 4-4"/>` · `<path d="M4 10l4-4 4 4"/>` |
| Chevron left / right | `<path d="M10 4l-4 4 4 4"/>` · `<path d="M6 4l4 4-4 4"/>` |
| Plus / minus | `<path d="M8 3v10M3 8h10"/>` · `<path d="M3 8h10"/>` |
| Undo | `<path d="M5.5 3.5L2.5 6.5l3 3"/><path d="M2.5 6.5H10a3.5 3.5 0 0 1 0 7H8"/>` |
| Redo | `<path d="M10.5 3.5l3 3-3 3"/><path d="M13.5 6.5H6a3.5 3.5 0 0 0 0 7h2"/>` |
| Edit / rename | `<path d="M11.2 2.6l2.2 2.2L6 12.2l-3 .8.8-3z"/>` |
| Delete (bin) | `<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>` |
| Duplicate | `<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M3.5 10.5V4a1.5 1.5 0 0 1 1.5-1.5h5.5"/>` |
| Search | `<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3 3"/>` |
| Upload / download | `<path d="M8 10V3M5 6l3-3 3 3M3 11v2h10v-2"/>` · `<path d="M8 3v7M5 7l3 3 3-3M3 11v2h10v-2"/>` |
| Document | `<path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/>` |
| Help | `<circle cx="8" cy="8" r="6.25"/><path d="M6.3 6.3a1.75 1.75 0 0 1 3.4.6c0 1.15-1.7 1.45-1.7 2.6"/><path d="M8 11.5v.05"/>` |
| Sidebar (left / right) | `<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M6 2.5v11"/>` · `…<path d="M10 2.5v11"/>` |

The help button is `<button class="icon-btn help-btn" aria-label="Help">`, immediately left of the gear; set
`aria-expanded` when it toggles a panel and the skin shows it pressed.

## GitHub dark: the tool's own colours

The skin handles everything made from the theme's classes and tokens. What it can't reach is the tool's own
CSS with hard-coded light colours (`#fff`, `white`, light greys, light gradients, `rgba(255,255,255,…)`,
light tints behind warnings). For each, add a rule in the section after the skin:

```css
:root[data-theme="github-dark"] .my-banner { background: var(--sp-chrome); border-color: var(--sp-line); }
```

- Prefer tokens (`--sp-ground`, `--sp-chrome`, `--sp-panel`, `--sp-well`, `--sp-line`, `--sp-text`,
  `--sp-text-muted`, `--sp-accent` …) over new colours. If a literal is needed, use GitHub's dark palette:
  canvas `#0d1117`, subtle `#151b23`, muted `#212830`, border `#3d444d`, text `#f0f6fc`, muted text `#9198a1`,
  accent `#4493f8`, success `#3fb950`, attention `#d29922`, danger `#f85149`, done `#ab7df8`.
- Things that stand for paper or the real world may stay light (calc sheets, drawing sheets, map tiles,
  user-chosen colours). Drawing viewports can follow the theme; if they do, set their colours through CSS
  variables so dark mode is one block of overrides.
- Better still: write the tool's CSS with tokens from the start and there's little or nothing to fix.

## Checklist before calling a tool done

- No console or page errors.
- Look at it, with realistic content, in **Platinum, GitHub light and GitHub dark**, at 1280×800 and 800×800,
  with the sidebar open and closed, the settings menu open and a dialog open. Look for light patches in dark,
  faint text, and borders that vanish.
- The theme choice survives a reload and doesn't change other tools.
- Title-bar icon buttons measure 30×24 and sit centred with the other controls; icons 16 px at 1.4 px lines.
- The sidebar toggle's `aria-expanded` matches the sidebar after a reload and at narrow widths.
- Menus and dialogs work from the keyboard (Escape, arrows, focus returns to the button that opened them).
