# LaunchStudio

[简体中文](README.zh-CN.md)

## Seven seconds, five shots

Start with the Orbit project. Scrub to the first frame where the product makes sense without a caption. Save that frame as the cover. Now swap in your own screenshots and watch the cut again.

The same project can fill a square feed, a vertical screen or a widescreen player. All three exports are silent. Check the smallest text at phone size before you render.

**[Edit the Orbit demo ↗](https://lttlin.github.io/LaunchStudio/)**

![LaunchStudio showing the Orbit demo, product fields, preview and five shots](docs/studio.png)

<details>
<summary>View the worked example</summary>

![The second Orbit shot split at 4.50 seconds, with the new third scene selected](docs/practice.png)

</details>

## Make a video

1. Press Play to see **Orbit**, a fictional workspace with an original logo and three interfaces drawn in Canvas. Use the project title menu to rename it, start a new project or reload the demo.
2. In **Product**, type your name and tagline or try a public GitHub repository or website URL. Set the color, upload a logo and drop in up to eight PNG, JPEG or WebP screenshots. The limit is 10 MB per file. The first screenshot upload replaces the sample screens.
3. Pick a duration and aspect ratio above the preview. Click a shot to edit its layout, image, scale, caption or duration. Change the order with the arrow buttons. Add, duplicate or delete shots, up to ten. Other shots adjust to preserve the total duration.
4. Use the buttons between shots to dissolve, slide, zoom or cut. In **Style**, choose the background, typeface and camera motion. Drag along the ruler to scrub. Focus the ruler and use the arrow keys for 0.1-second steps. Home and End jump to the boundaries.
5. Select **Export video**, wait for rendering to finish and choose **Download**. Preview speed and loop settings do not change the exported timing.

| Length | Frames at 30 fps |
| --- | ---: |
| 7 seconds | 210 |
| 15 seconds | 450 |
| 30 seconds | 900 |

All lengths support landscape (1280 × 720), portrait (720 × 1280) and square (1080 × 1080). The editor uses WebCodecs via Mediabunny, preferring H.264 in MP4 and falling back to VP9 in WebM if available. There is no audio track. Frames render in memory. Encoding support and memory limits depend on the browser and device.

## Split a scene at the playhead

Select scene 02 in the 15-second Orbit demo, then choose **Go to midpoint** or drag the ruler to 4.50 seconds. Check the two durations beside **Split** and tap it or press **S**. The original three-second scene becomes two 1.50-second scenes. Playback pauses at the cut with scene 03 selected. A scene loop now covers 4.50–6.00 seconds. Undo and Redo each take one step and return to the cut.

- Both scenes keep the layout, screenshot, scale and caption. You can now edit them independently. They meet at a hard cut, and the second keeps the original outgoing transition. With camera motion enabled, **motion starts over in each scene**. The editor adjusts transition lengths to fit the new scene lengths.
- Each part needs at least 0.5 seconds. The timeline shows why a split is unavailable and offers a midpoint shortcut near the edges when paused. Wait for imports to finish. The project limit is ten scenes.
- The shortcut stays inactive in input fields, menus, dialogs and expanded preview. After a split the ruler has keyboard focus. Use the arrow keys to fine-tune the position. PNG export uses this position, and video export keeps the full duration.

## Loop a scene

Select a shot on the timeline and choose **Loop scene**. Playback starts at the playhead. The highlighted range shows the start and end of the shot, including its transition into the next shot. Use **Play** or **Pause**, or press Space with the ruler focused.

- Select another shot to move the loop. Drag the ruler or use its arrow keys to pause on an exact frame. The loop follows the shot under the playhead.
- Moving or retiming a shot pauses playback and updates the range. Choose **Loop scene** again or press Esc on the timeline to stop. Deleting the shot or replacing the project clears the loop. The repeat button beside playback speed loops the full video instead.
- Looping is available once the project has content. It changes only the preview. Project files, autosave and undo history stay unchanged. Video export renders the full timeline and PNG export captures the visible frame.

## Save a PNG cover

Move the playhead to the frame you want, then click **Export PNG cover** above the preview (**PNG** on small screens). The browser downloads `LaunchStudio-cover.png`. The image uses the video's full resolution, including the current transition, captions and styling. The preview size on screen has no effect on the file.

You can capture a frame during playback without pausing or moving the playhead. The editor draws the frame locally at the instant you click, without a video encoder or network request. Wait for pending imports or image uploads to finish. If you change the project before the PNG is ready, export again to capture the updated frame. If the automatic download is blocked, use **Download PNG** in the notification.

## Move an editable project to another browser

1. Open the project title menu and choose **Save project file**. Select **Download** for a full backup (`LaunchStudio.launchstudio`), including the text, shots, timing, transitions, visual settings, logo and every screenshot. This is the default each time you open the dialog.
2. In another browser, open the same menu and choose **Open project**. Pick the file and check the title, aspect ratio, duration and screenshot count. The editor checks the file and decodes the images locally before enabling the final button.
3. Choose **Open project** to replace the current edit. Cancel leaves it untouched. Undo restores the previous edit until the page reloads. Wait for **Saved locally** before reloading. If storage is unavailable, download a file before closing.

### Share only the assets in the video

In **Save project file**, check **Export only used assets** before downloading `LaunchStudio-share.launchstudio`. The dialog shows how many screenshots the shots use, how many the file excludes and whether it includes the logo. The copy keeps a logo only for intro or outro shots. Those shots never require screenshots.

For example, if three shots use screenshots 5, 2 and 5 from a set of five, the copy keeps screenshots 2 and 5 in library order. The shots now use 2, 1 and 2. The editable copy opens like a full backup. Downloading either file leaves your current project, undo history and local autosave intact.

The version 1 [project format](src/projectFile.ts) is unencrypted JSON up to 128 MiB. Review the text and retained images before sharing. The editor does not redact private details in them. The URL input, original upload filenames, language preference and undo history stay out of both files. Built-in sample text follows the destination language until you edit it. Remote image addresses are rejected.

## Local data and URL import

- One current project, including images, is saved in IndexedDB for this browser and origin. Starting a new project, opening a file or loading the demo replaces it. Clearing site data removes the local copy. Download a backup before changing browsers, domains or ports.
- The editor sends a request only when you initiate a URL import. Public GitHub links use the anonymous repository API. Website import reads title and description metadata directly, without credentials or a proxy. It does not fetch site artwork. A blocked cross-origin request, missing metadata or rate limit leaves the existing fields intact. Take the suggested name from the URL or fill the fields manually.
- Paste a public address only. The importer drops the query and fragment, rejects embedded login details and sends no referrer. URLs that require query parameters may resolve to a different page. Keep private data out of the hostname and path.
- Use images you have permission to use. Long captions wrap at word and grapheme boundaries. Very long text is shortened with an ellipsis. Check the preview in your output aspect ratio. Font availability varies by system.

## Languages and contributions

English, 简体中文, 繁體中文, 日本語, 한국어 and Español are included. On first use, LaunchStudio tries browser languages in order, then the browser default, then English. An explicit choice in the globe menu takes precedence and persists in local storage. Changing languages updates the demo and the document language while preserving user text.

Choose **Follow browser** to clear this preference. The editor then responds to browser language changes while keeping your captions and playhead position.

Each language has its own JSON file in [src/locales](src/locales). Use [en.json](src/locales/en.json) as the key list and preserve placeholders such as `{name}`. Missing values fall back to English. Locale matching lives in [i18n.ts](src/i18n.ts). The preview and encoder share [timeline calculations](src/project.ts) and the [frame renderer](src/render/video.ts).

## Export from a local build

Use Node.js 22.13 or newer and npm. For export, start with a recent desktop Chrome or Edge on localhost or HTTPS.

```sh
npm ci
npm run dev
```

Open [localhost:4316](http://localhost:4316). For a production build, run `npm run build`. Stop the development server before running `npm run preview` on the same port.

Serve the whole `dist/` directory at the root of a static site or in a subdirectory such as `/LaunchStudio/`. The scripts, styles and logo use relative URLs. Use HTTPS or localhost for browser video encoding.

## Verify changes

```sh
npm test
npm run build
# With the app running in another terminal
npm run test:browser
```

The browser suite requires Chrome, FFmpeg and ffprobe on the test machine. It uses isolated Playwright contexts, local URL response fixtures and generated test images. It covers language matching and persistence, narrow screens, editing, uploads and real downloads. It compares decoded PNG covers with the preview at the start, end and during transitions in all three aspect ratios. It also checks editing during capture, delayed uploads and download recovery. It checks that a sharing copy omits unused image data and renders the same transitions after reopening. It decodes all nine duration and aspect ratio combinations plus a custom project, checking streams, dimensions, duration, frame count and image changes. Local test artifacts go in `output/playwright/launchstudio/`. Set `STUDIO_URL` to test another local server or `CHROME_CHANNEL` to choose an installed Chromium browser channel.

## License

[MIT](LICENSE) © 2026 LaunchStudio contributors.

---

[Field guide](https://lttlin.github.io/tools/launchstudio/) · [Other projects](https://lttlin.github.io/)
