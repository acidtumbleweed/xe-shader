# xe-shader

A GLSL shader playground for the desktop, built with [phpxe](https://github.com/acidtumbleweed/phpxe) and
[phpxe-desktop](https://github.com/acidtumbleweed/phpxe-desktop): write a vertex and a fragment shader and see them run
beside the editor, with textures, a bank of saved work, object and material generators, and help from
[xe-agent](https://github.com/acidtumbleweed/xe-agent).

```bash
composer install
phpxe-desktop run          # in its window
phpxe-desktop build        # dist/xe-shader: the whole app in one file
```

In a browser: `php -S 127.0.0.1:8190 -t public public/index.php` (saved things go to `storage/`, or `$XESHADER_DATA`).

## Using it

- **Run** (Ctrl+Enter in an editor) compiles both shaders; errors show under each editor and on the line numbers, and
  the last program that worked keeps running. **Live** recompiles a moment after you stop typing. **Examples** has a
  cube, a plasma and a ray-marcher in Shadertoy style, the grass field and a texture example.
- What gets drawn follows the vertex shader's attributes: `attribute vec2 position` = a quad over the canvas (add
  `attribute vec2 blade` for the grass field); `attribute vec3 model` + `uniform mat4 transform` = the spinning object.
- Uniforms: `time`, `resolution`, and the Shadertoy names `iTime`, `iTimeDelta`, `iFrame`, `iResolution`, `iMouse`
  (drag on the picture), `iOrbit` (vec3: yaw, pitch, zoom; drag turns it, the wheel zooms, double-click resets),
  `iSelected` (float: the scene editor's chosen object + 1, 0 = none), scene shaders' live values (`iLive` = 1 while the editor moves things: `iCam[2]` position and target, `iFocal`, `iObjPos[]` xyz + scale, `iObjRot[]` inverse rotations; 0 = the shader's own numbers), `iJitter` (vec2: a sub-pixel offset while a still renders, 0 otherwise; add it to `gl_FragCoord.xy`), `iVolume0`–`iVolume3`
  (sampler3D, WebGL 2 only: a scene's meshes as signed distances over [-1, 1]³; shaders using them are GLSL ES 3.00),
  `iChannel0`–`iChannel3` (the Textures tab). A Shadertoy shader works when it declares those
  and ends with `void main() { mainImage(gl_FragColor, gl_FragCoord.xy); }`.
- **Scene** (the first tab) is a scene editor: an outline (World + the objects; Add, Duplicate, Remove) and the
  fields of the chosen item (sliders, colours, patterns, position/rotation). Click the picture to choose an object
  (it gets a warm rim), Shift+drag to slide it over the ground, Shift+Alt+drag to lift it. **Camera** on the stage:
  drag = orbit, right-drag = look around (hold it and W A S D, Q E to fly, Shift faster), middle-drag or Ctrl+drag =
  pan, wheel = closer, double-click an object or F = look at it; the camera is written into the scene as you go. The
  chosen object gets a **gizmo** (G move, R rotate, S scale, or the buttons top left; its centre slides it over the
  ground, Alt+drag lifts it; Esc lets go). Moving the camera or objects needs no new shader (they're live values) and
  draws at low resolution until it stops; other changes rebuild the shader, also drawn low-res for a moment. Underneath it's JSON (the **JSON** fold), which builds a ray-marching shader into the editors (**Build** or
  Ctrl+Enter; the presets are a sunset sea, a vaporwave chessboard and a desert). Fields:
  `camera` {position, target, fov}, `sky` {top, horizon, glow, clouds {amount, scale, color, shade}}, `sun`
  {azimuth, elevation, color, size, strength}, `haze` {density, color}, `ground` {enabled, height, material},
  `water` {enabled, height, color, reflect, waves, speed}, `quality` {steps, bounces, shadows, distance} and up to 40
  `objects`: shape `sphere` (radius), `box` (size, round), `torus` (radius, thickness), `cylinder`/`cone` (radius,
  height), `pyramid` (size, height), `octahedron` (radius), `terrain` (size, height, roughness, seed, style: mountains, plateau, coast, dunes, hills), fractals `mandelbulb` (size, power, iterations), `menger` and `sierpinski` (size, iterations), `mesh` (size, `mesh` = a bank
  object's name, baked into a 48³ distance volume; WebGL 2, at most 4 per scene, a box otherwise), with position, rotation (degrees), scale, spin (degrees a
  second) and a `material` {color, color2, pattern (solid, stripes, spiral, checker, marble, clouds, noise, rings, altitude (grass to rock to snow by height and slope), ice, snow (settles on what faces up), stone (blocks
  and mortar), vortex (an animated swirl for portals), flowers (a flower bed: drifts of color blossoms over color2 grass)),
  scale, reflect, shine, glow, bump, glass (0–1 see-through, bent by `ior` 1–2.5), iridescent (a rainbow sheen that
  turns with the angle: CDs, bubbles)}. Colours are `#rrggbb`. Drag the picture to orbit the camera.
  The sky has `curve` (how the gradient falls), `stars` {amount, color} and `rainbow` {strength, size} (opposite the
  sun). `look` develops the picture: style `soft`, `filmic` (modern), `vivid` (90s 3D: clipped and saturated) or
  `flat`, with exposure, saturation, contrast, bloom (round the sun), vignette, grain, posterize and scanlines. In the
  editor, clouds, stars, rainbow, haze, ground, water and the 2D fractal show only while they're in the scene: add
  them from **Add to the world…**, take them out with their ×. Presets **Retro 3D (Bryce)** and **Modern studio** show
  the two ends; **Skyrealm (high fantasy)** uses nearly everything at once (terrain, castle cuts and rings, glass,
  iridescence, all three 3D fractals, stars, rainbow, bloom); **Emerald city** is a glowing crystal city at the end of a yellow road through poppy fields; **Dome city (70s sci-fi)** is a paperback-cover garden
  city under a glass dome on an orange desert.
  Procedural shapes (no assets): capsule, ellipsoid, tube, arch, stairs, dome, column, spire, tree, pine, rock,
  crystals, flower, mushroom; the scenery ones colour a second part (trunk, stem, heart) with color2. Clear glass (glass ≥ 0.5) casts no shadow.
  A scene with `flat` {type (mandelbrot, julia, burning-ship, tricorn, newton), center, zoom, iterations, julia,
  power, inside, color1–3, bands, speed} draws a 2D fractal across the whole picture instead (drag pans, the wheel
  zooms; add **2D fractal** to the world, its × = back to 3D).
  Objects are built from parts: `op` joins an object to those before it in the list (`add`, `smooth` with `blend`
  metres, `cut` to carve windows and notches, `intersect`), `repeat` {count, spacing} draws a grid of copies and `ring`
  {count, radius} copies around the object's Y axis (the Ice castle preset uses all of them).
  With xe-agent connected, describe a scene (or a change to the current one) and press **Write**, or **Surprise me**
  for one it makes up; **Undo** goes back to the scene before the last AI change. With **Check the render** on, xe-agent
  is shown a picture of what it built and corrects the scene (up to twice) until it matches what was asked. The format it is given comes from
  `sceneFormat()` in scene.js, so new shapes and patterns reach it by themselves.
- **Render** (toolbar) draws the running shader as a still: pick a size (the stage, 720p up to 4K, a square) and a
  quality (1 to 256 samples a pixel). It builds up on the stage tile by tile, time and camera frozen, the samples
  averaged (shaders that use `iJitter`, like scenes, get smooth edges), then **Save PNG** asks where to save it (a
  download in a browser). The live picture stops meanwhile; **Back to live** resumes it.
  **Make: Video** renders a clip instead: a length (3 s to 1 min) and a rate (24/30/60 fps) from the shader's time 0,
  every frame a still (samples spread over the frame's time = motion blur), encoded to H.264 with WebCodecs and saved
  as an **MP4** (`video.js`, `mp4.js`).
- **Resolution** (toolbar): *Auto* renders as many pixels as keeps the frame rate smooth: it starts around two
  megapixels, renders fewer when frames come late and more when there's room. *Full*, *75%*, *50%* and *25%* fix
  the share of the screen's own pixels. The toolbar shows the frame rate and the size rendered.
- **Editor** (Ctrl+E) shows or hides the panel; drag its edge to resize it. **Bank** keeps shaders (with the texture
  in each channel), objects and materials. **Tools** opens the generators in their own windows.

## The code

| Where | What |
| --- | --- |
| `pages/index.html`, `pages/tool.html`, `components/` | The main window and a generator window (phpxe → `build/`) |
| `public/app.css` | All the styling (one dark theme) |
| `public/js/main.js` | The main window: wires the renderer, editors, textures, bank, chat and sheets |
| `public/js/mesh-sdf.js`, `meshes.js` | Bakes OBJ triangles into a signed distance volume; loads the bank objects a scene uses into iVolume0–3 |
| `public/js/renderer.js` | WebGL: the program, geometry (quad, grass, object), uniforms, channels, the frame loop |
| `public/js/scene.js`, `scene-presets.js` | Scene JSON → checked scene → ray-marching GLSL (+ a picking shader); the preset scenes |
| `public/js/scene-editor.js` | The outline and inspector over the scene JSON; picking and dragging on the stage |
| `public/js/still.js`, `render-still.js` | Still rendering (offscreen, tiled, averaged samples, PNG) and its controls |
| `public/js/video.js`, `mp4.js` | Video: a still per frame → WebCodecs H.264 → a hand-written MP4 muxer |
| `public/js/resolution.js` | How many pixels to render (Auto and the fixed shares) |
| `public/js/editor.js`, `glsl.js` | The code editor and its highlighting |
| `public/js/channels.js` | Saved textures and the four channels |
| `public/js/bank.js`, `chat.js`, `windows.js` | The Bank sheet, the AI tab, opening tool windows and handing them a saved thing |
| `public/js/tool.js`, `objects.js`, `object-presets.js`, `materials.js` | The generator windows |
| `public/js/api.js`, `dom.js`, `mat4.js`, `obj.js`, `examples.js` | Small shared pieces |
| `src/App.php` | Every request: the pages and the JSON API (listed at its top) |
| `src/Storage.php`, `Bank.php`, `Textures.php` | Where things are saved, and how |
| `src/Chat.php`, `SceneWriter.php`, `AgentStatus.php`, `XeAgent.php` | xe-agent: the AI tab's questions, the Scene tab's Write / Surprise me (task `write_scene`) |

Tests: `php tests/run.php` (server side, after `composer build`) and `node tests/js.test.mjs` (browser code that needs
no page).
