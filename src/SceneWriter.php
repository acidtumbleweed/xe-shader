<?php

namespace XeShader;

/** The Scene tab's "Write" and "Surprise me": xe-agent's write_scene task turns a description (or nothing) into scene JSON. */
final class SceneWriter
{
    private const SYSTEM = 'You design scenes for xe-shader, a Bryce-like ray-marching landscape renderer. The message gives the scene format with every key and default, the current scene, the bank objects that can be drawn as meshes, and what the person asks for. Reply with one short sentence saying what you made, then the complete scene as one ```json block (the whole scene, never a part, valid JSON without comments). When the person asks for a change, start from the current scene and keep what they did not ask to change. Compose like a landscape painter: put the camera a little above the ground looking slightly down at the subject, frame the subject inside the view, light it with a low sun from the side for long shadows unless asked otherwise, choose a sky, haze and ground that set one mood, and pick colours that belong together. Keep objects resting on the ground or the water (a sphere of radius r sits at y = r), at sensible sizes, and not inside each other unless that is the idea. Use terrain for mountains and hills, water for seas and lakes, glow for lights, reflect for chrome and glass. Use only shapes, patterns and keys from the format, and bank objects only by the names listed. Five to twelve objects is plenty; one strong idea beats many small ones.';

    // Ideas for "Surprise me", so two surprises in a row aren't the same scene.
    private const IDEAS = ['an alien desert at dusk', 'a quiet mountain lake at dawn', 'a chrome sculpture garden', 'islands in a calm sea at sunset', 'a snowy pass under a pale sky', 'a ring of standing stones on a moor', 'glowing crystals in a valley at night', 'a surreal plain of giant spheres', 'a volcanic shore with dark water', 'a marble temple on a hill', 'a toy-like candy landscape', 'a misty canyon at noon', 'floating rocks over a lake', 'a lighthouse-like tower on a rocky coast', 'a futuristic monument in the fog'];

    /** Returns text (the reply) and stop. $format and $scene come from the page; $meshes = the bank objects' names. */
    public static function Write(AgentStatus $status, string $prompt, string $scene, string $format, bool $surprise): array
    {
        $ai = $status->Agent();
        if ($ai === null)
            throw new \RuntimeException('xe-agent is not connected. Connect it first.');
        $prompt = trim(substr($prompt, 0, 2000));
        if ($prompt === '' && !$surprise)
            throw new \RuntimeException('Describe the scene first, or choose Surprise me.');

        $names = array_values(array_filter(array_map(fn($o) => (string)($o['name'] ?? ''), Bank::Objects())));
        $ask = $surprise
            ? 'Surprise me with a new scene, ignoring the current one' . ($prompt !== '' ? ', loosely around: ' . $prompt : ': ' . self::IDEAS[random_int(0, count(self::IDEAS) - 1)]) . '. Make it striking.'
            : $prompt;
        $text = '--- scene format ---' . PHP_EOL . substr($format, 0, 12000) . PHP_EOL . PHP_EOL
            . '--- current scene ---' . PHP_EOL . substr($scene, 0, 30000) . PHP_EOL . PHP_EOL
            . '--- bank objects ---' . PHP_EOL . ($names === [] ? 'None.' : implode(', ', array_slice($names, 0, 100))) . PHP_EOL . PHP_EOL
            . '--- asked ---' . PHP_EOL . $ask;

        $r = $ai->Ask('write_scene', $text, [
            'system' => self::SYSTEM,
            'cache' => true,
            'max_tokens' => 8000,
            'summary' => $surprise ? 'Make up a scene (Surprise me).' : 'Write a scene: ' . substr($prompt, 0, 120),
        ]);
        return ['text' => $r['text'], 'stop' => $r['stop']];
    }
}
