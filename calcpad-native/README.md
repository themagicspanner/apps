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
they are cards on its canvas, and the breadcrumb leads back up. The sidebar lists only the folder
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

A folder's canvas can show what is in the folders inside it too. A folder there is a small card;
**Open out here** shows its files on this canvas inside a frame (and the folders inside it can be
opened out in turn), **Fold up** puts them away. The app places everything inside a frame; only
cards directly in the folder that is showing stay where they are put, and **Tidy** hands those
back to the app. A card dropped in another folder's frame moves its file to that folder. Which
folders are opened out is kept in the layout file (`folders.<name>.open`). **Open** on a folder's
card still shows that folder alone.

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
