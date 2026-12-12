<?php

namespace XeShader;

/** The Scene tab's "Write" and "Surprise me": xe-agent's write_scene task turns a description (or nothing) into scene JSON. */
final class SceneWriter
{
    private const SYSTEM = 'You design scenes for xe-shader, a Bryce-like ray-marching landscape renderer. The message gives the scene format with every key and default, the current scene, the bank objects that can be drawn as meshes, and what the person asks for. Reply with one short sentence saying what you made, then the complete scene as one ```json block (the whole scene, never a part, valid JSON without comments). When the person asks for a change, start from the current scene and keep what they did not ask to change. Compose like a landscape painter: put the camera a little above the ground looking slightly down at the subject, frame the subject inside the view, light it with a low sun from the side for long shadows unless asked otherwise, choose a sky, haze and ground that set one mood, and pick colours that belong together. Keep objects resting on the ground or the water (a sphere of radius r sits at y = r), at sensible sizes, and not inside each other unless that is the idea. Use terrain for mountains and hills, water for seas and lakes, glow for lights, reflect for chrome and glass. Use only shapes, patterns and keys from the format, and bank objects only by the names listed. Build recognisable things from parts, the way a model maker would: a castle is a keep, walls with cut notches and a cut gate, a ring of towers with roofs, on a cliff; a house is walls, a roof, cut windows and a door; a tree is a trunk and smooth-joined foliage. Use repeat and ring for anything that comes in rows or circles, and the terrain style and patterns that fit the setting. When something asked for has no shape of its own, get as close as the format allows (fractal shapes, parts, patterns) and say so in your sentence; never answer with an empty scene. Up to twenty-four objects; one strong subject beats many small ones. When you are shown a render of a scene you wrote, judge it like an art director against what was asked: is the subject recognisable, whole and in frame, are things resting where they should (not floating, sunk or buried), is it too foggy, dark or washed out, do the colours and light fit the mood? If it is good, reply with only the word GOOD. Otherwise reply with one sentence on what you fixed, then the complete corrected scene.';

    // Ideas for "Surprise me", so two surprises in a row aren't the same scene.
    private const IDEAS = ['an alien desert at dusk', 'a quiet mountain lake at dawn', 'a chrome sculpture garden', 'islands in a calm sea at sunset', 'a snowy pass under a pale sky', 'a ring of standing stones on a moor', 'glowing crystals in a valley at night', 'a surreal plain of giant spheres', 'a volcanic shore with dark water', 'a marble temple on a hill', 'a toy-like candy landscape', 'a misty canyon at noon', 'floating rocks over a lake', 'a lighthouse-like tower on a rocky coast', 'a futuristic monument in the fog'];

    // The largest render accepted for a review, in bytes of base64.
    private const MAX_IMAGE = 3000000;

    /**
     * Returns text (the reply) and stop. $format and $scene come from the page. With $image (a JPEG/PNG data URL of the
     * built scene) it is a review: $prompt is what was asked, and the reply is GOOD or a corrected scene.
     */
    public static function Write(AgentStatus $status, string $prompt, string $scene, string $format, bool $surprise, string $image = ''): array
    {
        $prompt = trim(substr($prompt, 0, 2000));
        if ($prompt === '' && !$surprise && $image === '')
            throw new \RuntimeException('Describe the scene first, or choose Surprise me.');

        $names = array_values(array_filter(array_map(fn($o) => (string)($o['name'] ?? ''), Bank::Objects())));
        $images = [];
        if ($image !== '')
        {
            if (!preg_match('#^data:(image/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$#', $image, $m) || strlen($m[2]) > self::MAX_IMAGE)
                throw new \InvalidArgumentException('The render to check isn\'t a JPEG or PNG picture of a sensible size.');
            $images[] = ['media_type' => $m[1], 'data' => $m[2]];
        }
        $ai = $status->Agent();
        if ($ai === null)
            throw new \RuntimeException('xe-agent is not connected. Connect it first.');
        $ask = $images !== []
            ? 'The picture is the current scene above, rendered from its camera. It was written for: ' . ($prompt !== '' ? $prompt : 'a striking scene of your own choosing') . '. Check it as described and reply GOOD or with the corrected scene.'
            : ($surprise
            ? 'Surprise me with a new scene, ignoring the current one' . ($prompt !== '' ? ', loosely around: ' . $prompt : ': ' . self::IDEAS[random_int(0, count(self::IDEAS) - 1)]) . '. Make it striking.'
            : $prompt);
        $text = '--- scene format ---' . PHP_EOL . substr($format, 0, 12000) . PHP_EOL . PHP_EOL
            . '--- current scene ---' . PHP_EOL . substr($scene, 0, 30000) . PHP_EOL . PHP_EOL
            . '--- bank objects ---' . PHP_EOL . ($names === [] ? 'None.' : implode(', ', array_slice($names, 0, 100))) . PHP_EOL . PHP_EOL
            . '--- asked ---' . PHP_EOL . $ask;

        $r = $ai->Ask('write_scene', $text, [
            'system' => self::SYSTEM,
            'cache' => true,
            'max_tokens' => 12000,
            'images' => $images,
            'summary' => $images !== [] ? 'Check a scene it wrote against its render.' : ($surprise ? 'Make up a scene (Surprise me).' : 'Write a scene: ' . substr($prompt, 0, 120)),
        ]);
        return ['text' => $r['text'], 'stop' => $r['stop']];
    }
}
