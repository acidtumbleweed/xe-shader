<?php

// xe-shader's server side: php tests/run.php (the browser code: node tests/js.test.mjs). Data goes to a temp folder.

require __DIR__ . '/../vendor/autoload.php';

use XeShader\Bank;
use XeShader\Renders;
use XeShader\Storage;
use XeShader\Textures;

$data = sys_get_temp_dir() . '/xe-shader-test-' . bin2hex(random_bytes(4));
putenv('XESHADER_DATA=' . $data);
ini_set('display_errors', 'stderr');   // the router sends headers, which the CLI has already done
$passed = 0;
$failed = 0;

function test(string $name, callable $fn): void
{
    global $passed, $failed;
    try
    {
        $fn();
        $passed++;
        echo "ok   $name\n";
    }
    catch (\Throwable $e)
    {
        $failed++;
        echo "FAIL $name: " . $e->getMessage() . ' (' . basename($e->getFile()) . ':' . $e->getLine() . ")\n";
    }
}

function same(mixed $want, mixed $got, string $what = ''): void
{
    if ($want !== $got)
        throw new \RuntimeException(($what ? "$what: " : '') . 'wanted ' . var_export($want, true) . ', got ' . var_export($got, true));
}

function refused(callable $fn, string $words): void
{
    try
    {
        $fn();
    }
    catch (\InvalidArgumentException $e)
    {
        if (!str_contains($e->getMessage(), $words))
            throw new \RuntimeException('refused with "' . $e->getMessage() . '", not "' . $words . '"');
        return;
    }
    throw new \RuntimeException('not refused: ' . $words);
}

function png(int $w, int $h): string
{
    $img = imagecreatetruecolor($w, $h);
    ob_start();
    imagepng($img);
    return 'data:image/png;base64,' . base64_encode((string)ob_get_clean());
}

test('every PHP file parses (a class loaded only by one request would otherwise fail unseen)', function () {
    foreach (glob(__DIR__ . '/../src/*.php') as $file) {
        exec(escapeshellarg(PHP_BINARY) . ' -l ' . escapeshellarg($file) . ' 2>&1', $out, $code);
        same(0, $code, basename($file) . ': ' . implode(' ', $out));
    }
});

test('textures: a PNG is saved with its size; other files are refused', function () {
    $t = Textures::Save('../../red.png', png(6, 4));
    same('red.png', $t['name']);
    same([6, 4], [$t['width'], $t['height']]);
    same(true, is_file((string)Textures::Path($t['id'])));
    refused(fn() => Textures::Save('x.gif', 'data:image/gif;base64,R0lGOD'), 'PNG or JPEG');
    refused(fn() => Textures::Save('x.png', 'data:image/png;base64,' . base64_encode('not a picture')), 'could not be read');
    refused(fn() => Textures::Save('x.png', str_replace('image/png', 'image/jpeg', png(2, 2))), 'could not be read');
});

test('renders: a PNG is written where asked; anything else is refused', function () use ($data) {
    @mkdir($data, 0777, true);
    $bytes = base64_decode(explode(',', png(3, 2))[1]);
    $r = Renders::Save($data . '/still.png', $bytes);
    same(strlen($bytes), $r['size']);
    same($bytes, file_get_contents($data . '/still.png'));
    same([], glob($data . '/.still.png.*'));
    refused(fn() => Renders::Save('still.png', $bytes), '.png');
    refused(fn() => Renders::Save($data . '/still.txt', $bytes), '.png');
    refused(fn() => Renders::Save($data . '/x.png', 'GIF89a'), 'not a PNG');
    refused(fn() => Renders::Save($data . '/nowhere/x.png', $bytes), 'does not exist');
    $mp4 = "\0\0\0\x18ftypisom\0\0\x02\0isomavc1";
    same(strlen($mp4), Renders::Save($data . '/clip.mp4', $mp4)['size']);
    refused(fn() => Renders::Save($data . '/x.mp4', $bytes), 'not an MP4');
});

test('bank: shaders keep only textures that exist; delete by kind', function () {
    $t = Textures::All()[0];
    $s = Bank::Save('  Plasma  ', 'v', 'f', [$t['id'], 'ffffffffffffffff', null]);
    same('Plasma', $s['name']);
    same([$t['id'], null, null, null], $s['channels']);
    same(false, Bank::Delete($s['id'], 'objects'));
    same(true, Bank::Delete($s['id']));
    same([], Bank::All());
});

test('deleting a texture empties the channels and materials that used it', function () {
    $t = Textures::Save('blue.png', png(2, 2));
    $s = Bank::Save('', 'v', 'f', [null, $t['id']]);
    $m = Bank::SaveMaterial('Metal', '#AABBCC', 500, -1, $t['id']);
    same(['Untitled', '#aabbcc', 128.0, 0.0, $t['id']], [$s['name'], $m['color'], $m['shininess'], $m['glow'], $m['texture']]);
    same(true, Textures::Delete($t['id']));
    same(null, Textures::Path($t['id']));
    same([null, null, null, null], Bank::All()[0]['channels']);
    same(null, Bank::Materials()[0]['texture']);
    same(false, Textures::Delete($t['id']));
});

test('objects need OBJ text; names are cut on a character boundary', function () {
    refused(fn() => Bank::SaveObject('x', 'return 1', ' '), 'generate it first');
    $o = Bank::SaveObject(str_repeat('é', 100), 'script', "v 0 0 0\n");
    same(true, preg_match('//u', $o['name']) === 1 && strlen($o['name']) === 120);
});

test('lists survive many writes and stay valid JSON', function () {
    for ($i = 0; $i < 20; $i++)
        Bank::SaveObject("o$i", 's', "v 0 0 0\n");
    same(21, count(Bank::Objects()));
    same([], glob(Storage::Folder('bank') . '/*.tmp'));
});

test('the router answers the API and 404s the rest', function () {
    $build = __DIR__ . '/../build';
    $call = function (string $method, string $path) use ($build): string {
        ob_start();
        (new XeShader\App($build))->Handle($method, $path);
        return (string)ob_get_clean();
    };
    same(21, count(json_decode($call('GET', '/bank/objects'), true)));
    same('{"error":"No such shader."}', $call('DELETE', '/bank/0000000000000000'));
    same('Not found.', $call('GET', '/nope'));
});

test('a scene check takes only a JPEG or PNG render', function () {
    refused(fn() => XeShader\SceneWriter::Write(new XeShader\AgentStatus(), 'x', '{}', '', false, 'data:text/html;base64,PGI+'), 'JPEG or PNG');
    refused(fn() => XeShader\SceneWriter::Write(new XeShader\AgentStatus(), 'x', '{}', '', false, 'data:image/jpeg;base64,' . str_repeat('A', 3000004)), 'sensible size');
});

exec('rm -rf ' . escapeshellarg($data));
echo "\n$passed passed, $failed failed\n";
exit($failed ? 1 : 0);
