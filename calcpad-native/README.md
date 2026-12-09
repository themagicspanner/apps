# Canvas, the desktop app for Linux and Windows (was Calc pad)

An Electron shell around `../calc_pad.html`. The page is the same file as the web version and is
the same in a browser; inside the app it can see `window.calcpadNative`.

## Run from source

```bash
npm install
npm start
```

## Build the AppImage

```bash
npm run dist
```

This writes `dist/Canvas-<version>-x86_64.AppImage`, with `calc_pad.html` and `projects.html`
copied in from the folder above. Make it executable and run it.

## Build the Windows exe

```bash
npm run dist:win
```

This writes `dist/Canvas-<version>-portable.exe`: one file that runs without installing, built
on Linux or Windows. It is not signed, so Windows asks before running it the first time.
`npm run dist:win-setup` builds an installer (`Canvas-Setup-<version>.exe`) instead; on Linux
that step needs a working Wine, on Windows it needs nothing more.

`.github/workflows/canvas-windows.yml` does this on GitHub for every push that touches the app:
it runs the tests on Windows, builds the portable exe and the installer, tests the built app, and
keeps both exes with the run (Actions, the run, Artifacts).

The page writes every folder path with `/`. On Windows `main.js` turns the paths it is sent into
Windows paths and sends a picked folder's path out written with `/` (the block marked
`<winpaths>`), so the page is the same on both. Names Windows will not have are refused, and a
folder stops being watched before it is renamed or binned.

## Folder projects

The app works in folders only. The web version's projects, which are kept in the browser, are
not offered: there is no **New project**, and the app starts empty until a folder is opened.
Calcs that an earlier version of the app kept itself are still listed, marked "not in a
folder", with a button that saves them as files in a folder.

**Open folder** in the sidebar makes a folder a project: each `*.calc.html` file directly in it is
a calc, and a new calc is a new file there. The folders inside it are projects in the same way:
they are frames on its canvas. The sidebar lists only the folder
that was opened. The page does this itself (see "folder projects" in `calc_pad.html`)
through `window.calcpadNative.folders`, which `preload.js` passes to `main.js`. `main.js` only
works in folders picked in the folder dialog and the folders inside them, and only on calc files,
the layout file (`.calcpad.json`) and sub folders. A picked folder itself is never renamed or
deleted from the app, and hidden folders and links to folders are left out.

A folder can also hold documents: **New document** on a folder's canvas makes a `*.md.html`
file, a Markdown note shown as a card beside the calcs. It is edited by `markdown_editor.html`
running in a frame (`?guest=1`), and its file is the formatted page with the Markdown and its
pictures inside. The two libraries the Markdown editor loads from the internet are carried in
`vendor/`, so documents work offline.

**Folders inside an opened folder are switched off for the time being.** The app shows only what
is directly in the folder that was opened, and leaves the folders inside it alone; any of them
can be opened as a folder of its own. The work described in the next paragraph is still in the
code and still tested: start the app with `CANVAS_SUBFOLDERS=1` set to turn it on (`main.js`
then reads the whole tree, and the page shows it).

An opened folder has one canvas. Every folder inside it, however deep, is always shown there as
a frame with a title card; there is no folding and no way into a folder on its own. The app
places everything inside a frame. What is directly on the canvas, frames included, stays where
it is put, and **Tidy** hands it back to the app. A frame is dragged by its title card with
everything in it. A card or a frame dropped in another folder's frame moves the file or the
folder there on disk (`moveDir` in `main.js` for a folder).

A PDF in a folder is a card too. Its first page is drawn by pdf.js (carried in `vendor/`, and
answered from there when the page asks the CDN for it); `main.js` hands the page the file's
bytes (`picRead`). Sheets are drawn behind the first page when there are more. Opening the card
shows the PDF over the canvas in Electron's built-in viewer.

A card can be made bigger or smaller by dragging its bottom right corner: what is in it is drawn
larger or smaller with it (CSS `zoom` on the card's body, between 0.3 and 3 times). The size is
kept with the card's place in `.calcpad.json` (`size` beside `canvas`). A double-click on the
corner, or Default size in the card's menu, puts it back.

Pictures and PDFs dropped on the canvas are added to the folder (`picAdd`): copied from where
they are on disk, or written from their bytes when they are not files on disk. Nothing is
written over: a taken name gets a number. Their cards go where they were dropped.

Every folder that is showing is watched, so calc files and folders added, changed or removed
outside the app show up as it happens. The app never writes over a file that was changed outside
since it last read it: the page asks which version to keep.

## Tests

```bash
npm test
```

End-to-end runs (`test/`) drive the real app against temporary folders. They need
Playwright available to Node and a display (`xvfb-run -a npm test` without one). Set `CP_EXE` to
an unpacked build's `calcpad` binary to test the packaged app instead of the source.

## Notes

- `main.js` is the shell: the window, links, the close question and the file work.
  `preload.js` is the bridge to the page.
- Calcs that are not in a folder are kept in the app's own storage (`~/.config/Canvas` (moved there from `~/.config/Calc pad` the first time Canvas starts)),
  separate from any browser's.
- F12 opens the developer tools when running from source, or with `--devtools` on the packaged app.

## Several windows

Starting the app again, **New window** in Settings, or Ctrl+Shift+N opens another window of the
one running app. The windows share everything the app keeps. A calc or document being edited in
one window opens as a read-only copy in another, which follows the typing; **Edit here instead**
takes it over. A window is told when another one writes, renames or deletes a file.
