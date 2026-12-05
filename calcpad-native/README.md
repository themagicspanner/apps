# Calc pad, native Linux app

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

This writes `dist/Calc-pad-<version>-x86_64.AppImage`, with `calc_pad.html` and `projects.html`
copied in from the folder above. Make it executable and run it.

## Folder projects

**Open folder** in the sidebar makes a folder a project: each `*.calc.html` file directly in it is
a calc, and a new calc is a new file there. The folders inside it are projects in the same way and
come under it in the list. The page does this itself (see "folder projects" in `calc_pad.html`)
through `window.calcpadNative.folders`, which `preload.js` passes to `main.js`. `main.js` only
works in folders picked in the folder dialog and the folders inside them, and only on calc files,
the layout file (`.calcpad.json`) and sub folders. A picked folder itself is never renamed or
deleted from the app, and hidden folders and links to folders are left out.

## Notes

- `main.js` is the shell: the window, links, the close question and the file work.
  `preload.js` is the bridge to the page.
- Calcs that are not in a folder are kept in the app's own storage (`~/.config/Calc pad`),
  separate from any browser's.
- F12 opens the developer tools when running from source, or with `--devtools` on the packaged app.
