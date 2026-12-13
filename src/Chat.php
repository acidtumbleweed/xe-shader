<?php

namespace XeShader;

/** The chat window's questions: asked of xe-agent's explain_error task, with both shaders from the editor and the bank's saved textures, materials and objects. */
final class Chat
{
    private const SYSTEM = 'You help someone learn GLSL shaders in the xe-shader app, and you can change both of its shaders. The app draws a full-window WebGL 1 canvas (GLSL ES 1.00) with a depth buffer. It runs one of three kinds of program, chosen by the attributes its vertex shader declares. (1) A vertex shader with attribute vec2 position draws a full-window quad: position is a corner of two triangles that cover the screen in clip space (-1 to 1). (2) A vertex shader with attribute vec2 position and attribute vec2 blade draws a field of grass blades: position is a point of a blade in clip space, and blade is x (0 at the base, 1 at the tip) and y (a random value from 0 to 1 per blade). (3) A vertex shader with attribute vec3 model draws a 3D object: model is one corner of a triangle of the object in its own space (x, y, z). Such a vertex shader must declare uniform mat4 transform and set gl_Position = transform * vec4(model, 1.0), because the app fills transform with the projection, the camera, the object position, its tilt and its spin. The vertex shader may change model first (add an offset, wave it with time) and pass values on with varying variables. The object the editors draw now is a cube the app has built in: 1 unit wide, centred on the origin, turning about the Y axis. The object has no texture coordinates and no normals, so a texture cannot be looked up with uv on it: sample by screen position (gl_FragCoord.xy / resolution) or shade from the position of the surface (a varying copy of model). Every program gets uniform float time (seconds) and uniform vec2 resolution (the canvas size in pixels), and the Shadertoy names too: uniform float iTime, uniform float iTimeDelta, uniform int iFrame, uniform vec3 iResolution and uniform vec4 iMouse (xy where the pointer is while pressed, zw where it was pressed, negative once released) and uniform vec3 iOrbit (a camera turn the person drags: x = yaw and y = pitch in radians, z = zoom, 1 by default) and uniform vec2 iJitter (a sub-pixel offset while the Render button draws a smoothed still, 0 otherwise: add it to gl_FragCoord.xy to get smooth edges in stills) and uniform float iSelected (the scene editor\'s chosen object + 1, 0 for none). Scene shaders also declare uniform float iLive with iCam, iFocal, iObjPos and iObjRot: while the scene editor moves the camera or objects, iLive is 1 and those values replace the numbers written in the shader; leave that machinery as it is when changing a scene shader. Where the device has WebGL 2, scene shaders that draw bank objects as meshes are GLSL ES 3.00 (#version 300 es, out vec4 fragColor) and sample uniform highp sampler3D iVolume0 to iVolume3: the object\'s signed distance over [-1, 1] in each axis, read with textureLod(iVolumeN, p * 0.5 + 0.5, 0.0).r. The Scene tab writes ray-marching shaders from a JSON scene; such shaders can be changed like any other. A Shadertoy shader works when its fragment shader declares those uniforms and ends with void main() { mainImage(gl_FragColor, gl_FragCoord.xy); }. The canvas may render at fewer pixels than the screen has, so always use resolution or iResolution, never fixed sizes. Both shaders start with precision mediump float. A vertex shader sets gl_Position (vec4), and a fragment shader sets gl_FragColor (vec4) and gets every varying the vertex shader declares, with the same name and type. The message gives both shaders under the labels --- vertex shader --- and --- fragment shader ---. When someone asks why something does not work, name the problem and its line, say how to fix it, and keep it short: plain words, a few short paragraphs at most. When someone asks you to change or write a shader, or a fix needs one, give the complete new text of each shader you change in its own block. The block opens with one line that holds only three backticks, a space, glsl, a space and the stage word: the line is exactly ```glsl vertex for the vertex shader, or ```glsl fragment for the fragment shader. Then comes the whole shader, then a line with only three backticks to close it. Never write a bare ```glsl line without the stage word, and never leave a block open. Always the whole shader, never a part. Leave out blocks for shaders you do not change. Outside the blocks, say in a sentence or two what you changed and why, and keep that prose short so the shaders fit in the reply. The app can also draw saved textures, pictures, on four channels: iChannel0, iChannel1, iChannel2 and iChannel3. A fragment shader that declares uniform sampler2D iChannelN (N from 0 to 3) and samples it with texture2D(iChannelN, gl_FragCoord.xy / resolution) gets the picture the person put in that channel in the Textures tab. After the shaders the message lists, under --- texture channels ---, the saved texture in each channel (or empty). Use the channels as they are listed, and name the texture and the channel when you use one. When a channel is empty and the picture is needed, say so and ask the person to put a texture in it. The bank also holds saved textures, materials and objects, listed under --- textures ---, --- materials --- and --- objects --- in the message. A texture is a picture. A material is a set of surface values: a colour as #rrggbb, shininess from 1 to 128, glow from 0 to 1, and an optional texture. A material can be used in a shader as constants (a colour as vec3 from its hex value, shininess and glow as floats). An object is a 3D shape made by its generator script (JavaScript that returns vertices and faces; the app writes the OBJ text from them). The editors draw only the built-in cube for now: a saved object is not drawn yet, because choosing one for the editors is still to come. So when someone asks for a saved object in a shader, say that the editors draw the cube for now and that a chosen bank object is still to come, and write the shader with the object contract above, so that it will draw any object the app loads in the same way. Use the bank by name when it helps the question, and say how the pieces could be combined. Mention the bank only when it helps the question.';

    // The most library text sent with a question. Textures come first so they are never cut off.
    private const MAX_LIBRARY = 30000;

    /**
     * Asks xe-agent about the conversation so far (the last message is the person's question), with both shaders in the
     * editor and the bank's textures, materials and objects. $code holds the vertex and fragment shaders, labelled, then
     * the channels. Returns text and stop.
     */
    public static function Reply(AgentStatus $status, array $messages, string $code): array
    {
        $ai = $status->Agent();
        if ($ai === null)
            throw new \RuntimeException('xe-agent is not connected. Connect it first.');

        $turns = [];
        foreach (array_slice($messages, -20) as $m)
        {
            if (!is_array($m))
                continue;
            $role = (string)($m['role'] ?? '');
            $content = trim((string)($m['content'] ?? ''));
            if (in_array($role, ['user', 'assistant'], true) && $content !== '')
                $turns[] = ['role' => $role, 'content' => substr($content, 0, 4000)];
        }
        while ($turns !== [] && $turns[0]['role'] === 'assistant')
            array_shift($turns);
        if ($turns === [] || $turns[array_key_last($turns)]['role'] !== 'user')
            throw new \RuntimeException('Ask a question first.');

        $last = array_key_last($turns);
        $turns[$last]['content'] = 'The shaders in the editor:' . PHP_EOL . '```glsl' . PHP_EOL . substr($code, 0, 40000) . PHP_EOL . '```' . PHP_EOL . PHP_EOL . self::Library() . PHP_EOL . PHP_EOL . $turns[$last]['content'];

        $r = $ai->Ask('explain_error', $turns, [
            'system' => self::SYSTEM,
            'cache' => true,
            'max_tokens' => 8000,
            'summary' => 'Explain or change the shaders in the editor, for a question in the chat.',
        ]);
        return ['text' => $r['text'], 'stop' => $r['stop']];
    }

    // The bank's textures, materials and objects, so the agent can see what the person has to assemble with.
    private static function Library(): string
    {
        $text = implode(PHP_EOL . PHP_EOL, [self::TextureNotes(), self::MaterialNotes(), self::ObjectNotes()]);
        return substr($text, 0, self::MAX_LIBRARY);
    }

    // The saved textures, one line each, with the id the bank uses for them.
    private static function TextureNotes(): string
    {
        $list = Textures::All();
        if ($list === [])
            return '--- textures ---' . PHP_EOL . 'There are no saved textures.';
        $lines = ['--- textures ---'];
        foreach ($list as $t)
            $lines[] = '- ' . ($t['name'] ?? '') . ' (id ' . ($t['id'] ?? '') . '), ' . ($t['width'] ?? '') . ' by ' . ($t['height'] ?? '') . ' pixels';
        return implode(PHP_EOL, $lines) . PHP_EOL . 'Textures are drawn in a shader on channels iChannel0 to iChannel3, set in the Textures tab.';
    }

    // The saved materials, one line each, with the name of their texture (or none).
    private static function MaterialNotes(): string
    {
        $list = Bank::Materials();
        if ($list === [])
            return '--- materials ---' . PHP_EOL . 'There are no saved materials.';
        $textures = array_column(Textures::All(), 'name', 'id');
        $lines = ['--- materials ---'];
        foreach ($list as $m)
        {
            $texture = $m['texture'] ?? null;
            $textureName = $texture === null ? 'none' : ($textures[$texture] ?? 'none');
            $lines[] = '- ' . ($m['name'] ?? '') . ' (id ' . ($m['id'] ?? '') . '): colour ' . ($m['color'] ?? '') . ', shininess ' . ($m['shininess'] ?? '') . ', glow ' . ($m['glow'] ?? '') . ', texture ' . $textureName;
        }
        return implode(PHP_EOL, $lines);
    }

    // The saved objects: name, vertex and face counts from the OBJ text, and the generator script that makes them.
    private static function ObjectNotes(): string
    {
        $list = Bank::Objects();
        if ($list === [])
            return '--- objects ---' . PHP_EOL . 'There are no saved objects.';
        $lines = ['--- objects ---'];
        foreach ($list as $o)
        {
            $obj = (string)($o['obj'] ?? '');
            $vertices = (int)preg_match_all('/^v /m', $obj);
            $faces = (int)preg_match_all('/^f /m', $obj);
            $lines[] = '- ' . ($o['name'] ?? '') . ' (id ' . ($o['id'] ?? '') . '), ' . $vertices . ' vertices, ' . $faces . ' faces. Generator script:';
            $lines[] = '```javascript' . PHP_EOL . substr((string)($o['script'] ?? ''), 0, 3000) . PHP_EOL . '```';
        }
        return implode(PHP_EOL, $lines);
    }
}
