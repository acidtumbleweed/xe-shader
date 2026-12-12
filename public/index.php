<?php

/*
 * xe-shader's front controller: one page, the render surface, the editor panel (shaders, textures, bank and the AI chat), the saved textures, shaders, objects and materials. It runs in phpxe-desktop's window and in a browser.
 */

use Acidtumbleweed\Phpxe\Assembly\AssemblyLoader;
use Acidtumbleweed\Phpxe\Assembly\Pipeline\Import\PhpImporter;
use XeShader\AgentStatus;
use XeShader\Bank;
use XeShader\Chat;
use XeShader\Textures;

require __DIR__ . '/../vendor/autoload.php';

$loader = new AssemblyLoader(__DIR__ . '/../build', new PhpImporter());
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'] ?? '';
$agent = new AgentStatus();

// The Connect button: say hello to xe-agent again, then show the page.
if ($path === '/agent/connect' && $method === 'POST')
{
    $agent->Connect();
    header('Location: /', true, 303);
    exit;
}

// The AI tab: each question sent to xe-agent with the shaders from the editor.
if ($path === '/chat/send' && $method === 'POST')
{
    header('Content-Type: application/json');
    $body = json_decode((string)file_get_contents('php://input'), true);
    try
    {
        echo json_encode(Chat::Reply($agent, (array)($body['messages'] ?? []), (string)($body['code'] ?? '')));
    }
    catch (\Throwable $e)
    {
        http_response_code(503);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}

// The textures: the saved list, saving a new one (a data URL in JSON), and each image's file.
if ($path === '/textures' && $method === 'GET')
{
    header('Content-Type: application/json');
    echo json_encode(Textures::All());
    exit;
}
if ($path === '/textures' && $method === 'POST')
{
    header('Content-Type: application/json');
    $body = json_decode((string)file_get_contents('php://input'), true);
    try
    {
        echo json_encode(Textures::Save((string)($body['name'] ?? ''), (string)($body['data'] ?? '')));
    }
    catch (\Throwable $e)
    {
        http_response_code(400);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}
if ($method === 'GET' && preg_match('#^/textures/([0-9a-f]{16})$#', (string)$path, $m))
{
    $file = Textures::Path($m[1]);
    if ($file === null || !is_file($file))
    {
        http_response_code(404);
        exit;
    }
    header('Content-Type: ' . (substr($file, -4) === '.png' ? 'image/png' : 'image/jpeg'));
    header('Cache-Control: max-age=86400');
    readfile($file);
    exit;
}

// The bank's shaders: the saved list, saving the editors' shaders, and deleting one.
if ($path === '/bank' && $method === 'GET')
{
    header('Content-Type: application/json');
    echo json_encode(Bank::All());
    exit;
}
if ($path === '/bank' && $method === 'POST')
{
    header('Content-Type: application/json');
    $body = json_decode((string)file_get_contents('php://input'), true);
    try
    {
        echo json_encode(Bank::Save(
            (string)($body['name'] ?? ''),
            (string)($body['vertex'] ?? ''),
            (string)($body['fragment'] ?? ''),
            (array)($body['channels'] ?? [])
        ));
    }
    catch (\Throwable $e)
    {
        http_response_code(400);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}
if ($method === 'DELETE' && preg_match('#^/bank/([0-9a-f]{16})$#', (string)$path, $m))
{
    header('Content-Type: application/json');
    if (!Bank::Delete($m[1]))
    {
        http_response_code(404);
        echo json_encode(['error' => 'No such shader.']);
    }
    else
    {
        echo json_encode(['ok' => true]);
    }
    exit;
}

// The bank's objects: the saved list, saving one (its generator script and OBJ text), and deleting one.
if ($path === '/bank/objects' && $method === 'GET')
{
    header('Content-Type: application/json');
    echo json_encode(Bank::Objects());
    exit;
}
if ($path === '/bank/objects' && $method === 'POST')
{
    header('Content-Type: application/json');
    $body = json_decode((string)file_get_contents('php://input'), true);
    try
    {
        echo json_encode(Bank::SaveObject(
            (string)($body['name'] ?? ''),
            (string)($body['script'] ?? ''),
            (string)($body['obj'] ?? '')
        ));
    }
    catch (\Throwable $e)
    {
        http_response_code(400);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}
if ($method === 'DELETE' && preg_match('#^/bank/objects/([0-9a-f]{16})$#', (string)$path, $m))
{
    header('Content-Type: application/json');
    if (!Bank::DeleteObject($m[1]))
    {
        http_response_code(404);
        echo json_encode(['error' => 'No such object.']);
    }
    else
    {
        echo json_encode(['ok' => true]);
    }
    exit;
}

// The bank's materials: the saved list, saving one (its colour, shininess, glow and texture), and deleting one.
if ($path === '/bank/materials' && $method === 'GET')
{
    header('Content-Type: application/json');
    echo json_encode(Bank::Materials());
    exit;
}
if ($path === '/bank/materials' && $method === 'POST')
{
    header('Content-Type: application/json');
    $body = json_decode((string)file_get_contents('php://input'), true);
    $texture = isset($body['texture']) && $body['texture'] !== '' ? (string)$body['texture'] : null;
    try
    {
        echo json_encode(Bank::SaveMaterial(
            (string)($body['name'] ?? ''),
            (string)($body['color'] ?? ''),
            (float)($body['shininess'] ?? 4),
            (float)($body['glow'] ?? 0),
            $texture
        ));
    }
    catch (\Throwable $e)
    {
        http_response_code(400);
        echo json_encode(['error' => $e->getMessage()]);
    }
    exit;
}
if ($method === 'DELETE' && preg_match('#^/bank/materials/([0-9a-f]{16})$#', (string)$path, $m))
{
    header('Content-Type: application/json');
    if (!Bank::DeleteMaterial($m[1]))
    {
        http_response_code(404);
        echo json_encode(['error' => 'No such material.']);
    }
    else
    {
        echo json_encode(['ok' => true]);
    }
    exit;
}

$loader->Context('index')
    ->Set('agent', $agent->ForPage())
    ->Execute();
