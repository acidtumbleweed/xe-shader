# xe-shader: notes for Claude

A phpxe-desktop GLSL playground (README.md has the map). PHP 8.2+, phpxe templates (pages/, components/ → build/ by
`composer build`), plain ES modules in public/js (no build step, no packages), JSON files for saved things.

- **Performance is the point of the renderer.** The canvas covers only the stage (never under the panel), is opaque
  and has no multisampling; its drawing-buffer size comes from `Resolution` (Auto keeps the frame rate by pixel budget,
  with a ceiling after a slow size; fixed shares otherwise). Nothing draws while a sheet covers the stage
  (`setPaused`) and tool windows never load the renderer. Channel textures are cover-fitted to the stage's *shape*
  (refit on aspect change only, ≤ 2048 px), not its size. Keep per-frame work to uniforms + one draw call.
- What a program draws follows its vertex attributes (`position` quad, `position`+`blade` grass, `model` object with
  `transform`); uniforms in README. A new uniform = `Renderer.use()` + `draw()` + README + `Chat::SYSTEM`.
- Scenes (`scene.js`): JSON → `normalize()` (clamps, reports problems) → `compile()` GLSL. A new shape or pattern =
  its SDF/pattern GLSL + `SHAPES`/`PATTERNS` + README (+ `PARAM_RANGES` in scene-editor.js for a new parameter).
  Glass/iridescent set the `mGlass`/`mIor`/`mIri` globals in `material()`; glass refracts through `exitGlass` in
  `render()`. The final picture = `lookCode(scene.look)`. A new world feature: normalize + GLSL only when switched on +
  a `WORLD` section in scene-editor.js (optional ones carry on/add/remove) + `sceneFormat()`.
  Camera and object places are **live values** (`liveValues()`: iLive/iCam/iFocal/iObjPos/iObjRot, read in
  `placeObjects()`): a change to them alone takes the fast path (`move` → main.js `moveScene`: `renderer.live`, no
  build, the text swapped in 300 ms later), so keep them out of anything structural. Stage camera + gizmo =
  `scene-view.js` (`project()`, `cameraBasis()`). `Renderer.lowRes()` draws at LOW_RES while things move.
  The editor (`scene-editor.js`) edits the parsed JSON in place and writes it back (`stringify`); picking = the
  scene's `pick` shader drawn into 1×1 (`Renderer.pick`, `iJitter` moves the pixel), set only while the editors hold
  the scene's own shader. `Renderer.grab`/`onClick` hand stage drags/clicks to the editor.
- Meshes: `meshes.js` bakes the bank objects a scene names (`mesh-sdf.js`, 48³, cached by name + OBJ) into
  `Renderer.setVolume` 3D textures (iVolume0–3, WebGL 2 only; the renderer prefers WebGL 2). `compile()` then emits
  GLSL ES 3.00 (`toGLSL3`); without WebGL 2 a mesh is a box and a problem is reported.
- AI scenes: POST /scene/write (`SceneWriter`, xe-agent task `write_scene`) gets the format from `sceneFormat()` (built
  from DEFAULTS/SHAPES/PATTERNS/OPS/TERRAIN_STYLES + the Ice castle preset as an example: keep scene knowledge there,
  not in the PHP prompt); `findScene()` reads the reply's JSON. Check the render = `Renderer.snapshot()` sent back as
  `image` (a review: GOOD or a corrected scene), at most `REVIEWS` rounds.
- Stills (`still.js`): the live loop hands its frames to a `Still` (offscreen half-float target, tiles per frame by
  frame time, running average by blend constant, `iJitter` per sample); `Renderer.drawProgram()` is the one draw both
  use. PNGs and MP4s reach disk via `phpxe.dialog.save` + POST /renders (`Renders::Save` checks the signature). Video
  (`video.js`): `Still.restart(t)` per frame, `still.canvas()` → `VideoFrame` → VideoEncoder (H.264, else VP9:
  WebKitGTK lacks H.264 without gstreamer1.0-plugins-ugly) → `mp4.js` (avc1 or vp09).
- Text from saved things or the AI goes in with textContent (`dom.js` `el()`); only the GLSL highlighter builds markup,
  from escaped text.
- Server: every request in `XeShader\App` (the API list at its top). Saved lists go through `Storage::Update` (lock +
  temp file + rename); names through `Storage::Name`; data folder = phpxe-desktop's, else storage/, `XESHADER_DATA`
  overrides. No mbstring (the bundled PHP may lack it).
- Tool windows (/tools/<name>) get a saved thing through localStorage (`windows.js` `openTool(name, record)` /
  `takeHandovers`).
- Tests (keep green): `php tests/run.php` and `node tests/js.test.mjs`. Browser: the README's php -S line + Playwright
  (headless Chromium is software WebGL: compare frame rates, don't trust absolute ones).
