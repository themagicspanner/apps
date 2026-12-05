# Calc pad, native Linux app

An Electron shell around `../calc_pad.html`. The page is the same file as the web version and is
not changed; inside the app it can see `window.calcpadNative`.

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

## Notes

- `main.js` is the shell: the window, links and the close question. `preload.js` is the bridge to
  the page, where file access will be added.
- Calcs are kept in the app's own storage (`~/.config/Calc pad`), separate from any browser's.
- F12 opens the developer tools when running from source, or with `--devtools` on the packaged app.
