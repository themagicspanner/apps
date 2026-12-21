# Photo Editor, the desktop app for Linux

An Electron shell around `../photo_editor.html`, built the same way as Canvas (`calcpad-native/`).
The page is the same file as the web version and works the same in a browser.

## Run from source

```bash
npm install
npm start
```

## Build the AppImage

```bash
npm run dist
```

This writes `dist/PhotoEditor-<version>-x86_64.AppImage`, with `photo_editor.html` copied in
from the folder above. Make it executable and run it.

## What the app adds to the web version

- **Folders stay open.** The page works on folders through the browser's File System Access
  API (the ＋ in Sources opens the folder dialog). A browser forgets that permission when it
  restarts, so the web version shows a reopen button. The app keeps every folder picked in its
  folder dialog (`folders.json`) and allows it, and the folders inside it, after a restart, so
  the library opens straight away. Requests for any other folder are refused. Picking the whole
  home folder or a system folder is refused with a message, and the dialog opens again.
- **No need for Chrome.** Firefox doesn't have the File System Access API, so the
  web version only works fully in Chrome or Chromium. The app has it built in.
- **The last edit always reaches disk.** As the window closes, the app waits (up to 5 s) for
  the page's `window.photoEditorFlush()`, which writes the waiting edits file, thumbnails and
  stars. In a browser tab that last write is best effort.
- **Export opens the Save dialog**, starting in the folder last exported to (or Pictures).
- **Exporting a star list** (EXPORT JPG in a star list) opens the folder dialog for the folder
  to write into. That folder is kept like a photo folder, so it is still allowed after a restart.
- **Works offline.** The two fonts (Orbitron, Share Tech Mono; SIL Open Font License) are
  carried in `vendor/` and served in place of Google Fonts.
- **No update link.** The page's update check points at the web page on GitHub, which is not
  how the app is updated, so its request is answered with nothing.
- Web links (a photo's GPS position) open in the system browser; the window only ever shows
  the editor. There is one window: starting the app again brings it forward.

Edits are kept where the web version keeps them: `.photo_editor_edits.json` and
`.photo_editor_thumbs.json` in each photo folder, so a folder edited in the browser opens with
its edits in the app and the other way round. The library list and stars are in the app's own
storage (`~/.config/Photo Editor`), separate from any browser's.

## Tests

```bash
xvfb-run -a npm test
```

`test/library.js` drives the real app against a temporary folder of photos: picking it in the
real folder dialog, naming it, an edit made just before closing, Export, a restart, and
exporting a star list. The
folder and Save dialogs are the system's own (GTK), so the test drives them with `xdotool`
(`apt-get install xdotool`). It needs Playwright available to Node. Set `PE_EXE` to an
unpacked build's `photo-editor` binary (`dist/linux-unpacked/photo-editor`) to test the
packaged app instead of the source.

## Notes

- `main.js` is the whole shell: the window, permissions, export, fonts, links and the last save.
  There is no preload: the page needs nothing from the app that Chromium doesn't already give it.
- F12 opens the developer tools when running from source, or with `--devtools` on the packaged app.
- Raw files are not read; the page opens JPEG, PNG, WebP, GIF, BMP and AVIF.
