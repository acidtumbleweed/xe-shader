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
  (drag on the picture), `iChannel0`–`iChannel3` (the Textures tab). A Shadertoy shader works when it declares those
  and ends with `void main() { mainImage(gl_FragColor, gl_FragCoord.xy); }`.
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
| `public/js/renderer.js` | WebGL: the program, geometry (quad, grass, object), uniforms, channels, the frame loop |
| `public/js/resolution.js` | How many pixels to render (Auto and the fixed shares) |
| `public/js/editor.js`, `glsl.js` | The code editor and its highlighting |
| `public/js/channels.js` | Saved textures and the four channels |
| `public/js/bank.js`, `chat.js`, `windows.js` | The Bank sheet, the AI tab, opening tool windows and handing them a saved thing |
| `public/js/tool.js`, `objects.js`, `object-presets.js`, `materials.js` | The generator windows |
| `public/js/api.js`, `dom.js`, `mat4.js`, `obj.js`, `examples.js` | Small shared pieces |
| `src/App.php` | Every request: the pages and the JSON API (listed at its top) |
| `src/Storage.php`, `Bank.php`, `Textures.php` | Where things are saved, and how |
| `src/Chat.php`, `AgentStatus.php`, `XeAgent.php` | xe-agent: the AI tab's questions |

Tests: `php tests/run.php` (server side, after `composer build`) and `node tests/js.test.mjs` (browser code that needs
no page).
