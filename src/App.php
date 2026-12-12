<?php

namespace XeShader;

use Acidtumbleweed\Phpxe\Assembly\AssemblyLoader;
use Acidtumbleweed\Phpxe\Assembly\Pipeline\Import\PhpImporter;

/**
 * xe-shader's requests. The page (/), the generator windows (/tools/<name>) and a small JSON API:
 *
 *   POST   /agent/connect            say hello to xe-agent again, then back to the page
 *   POST   /chat/send                {messages, code} → {text, stop}
 *   POST   /scene/write              {prompt, scene, format, surprise, image?} → {text, stop}
 *   GET    /textures                 the saved textures
 *   POST   /textures                 {name, data: a PNG/JPEG data URL} → the record
 *   GET    /textures/<id>            the picture
 *   DELETE /textures/<id>            remove it (channels and materials using it become empty)
 *   GET    /bank[/objects|/materials]          a saved list
 *   POST   /bank                     {name, vertex, fragment, channels}
 *   POST   /bank/objects             {name, script, obj}
 *   POST   /bank/materials           {name, color, shininess, glow, texture}
 *   DELETE /bank[/objects|/materials]/<id>
 *   POST   /renders?to=<path>        a PNG body → {to, size}: a rendered still, where the save dialog said
 *
 * Errors are {error} with 400 (what was sent), 404 (no such thing) or 503 (xe-agent).
 */
final class App
{
    private const TOOLS = ['objects' => 'Objects', 'materials' => 'Materials', 'textures' => 'Textures'];
    private const KINDS = ['' => 'shaders', '/objects' => 'objects', '/materials' => 'materials'];

    public function __construct(private string $build)
    {
    }

    public function Handle(string $method, string $path): void
    {
        $agent = new AgentStatus();
        $id = '([0-9a-f]{16})';

        if ($method === 'POST' && $path === '/agent/connect')
        {
            $agent->Connect();
            header('Location: /', true, 303);
            return;
        }
        if ($method === 'POST' && $path === '/chat/send')
        {
            $b = self::Body();
            self::Json(fn() => Chat::Reply($agent, (array)($b['messages'] ?? []), (string)($b['code'] ?? '')), 503);
            return;
        }

        if ($method === 'POST' && $path === '/scene/write')
        {
            $b = self::Body();
            self::Json(fn() => SceneWriter::Write($agent, (string)($b['prompt'] ?? ''), (string)($b['scene'] ?? ''), (string)($b['format'] ?? ''), !empty($b['surprise']), (string)($b['image'] ?? '')), 503);
            return;
        }

        if ($path === '/renders' && $method === 'POST')
        {
            self::Json(fn() => Renders::Save((string)($_GET['to'] ?? ''), (string)file_get_contents('php://input', false, null, 0, Renders::MAX_BYTES + 1)));
            return;
        }

        if ($path === '/textures' && $method === 'GET')
        {
            self::Json(fn() => Textures::All());
            return;
        }
        if ($path === '/textures' && $method === 'POST')
        {
            $b = self::Body();
            self::Json(fn() => Textures::Save((string)($b['name'] ?? ''), (string)($b['data'] ?? '')));
            return;
        }
        if (preg_match("#^/textures/$id$#", $path, $m))
        {
            if ($method === 'DELETE')
            {
                self::Json(fn() => Textures::Delete($m[1]) ? ['ok' => true] : self::NotFound('No such texture.'));
                return;
            }
            $file = Textures::Path($m[1]);
            if ($method !== 'GET' || $file === null || !is_file($file))
            {
                http_response_code(404);
                return;
            }
            header('Content-Type: ' . (str_ends_with($file, '.png') ? 'image/png' : 'image/jpeg'));
            header('Cache-Control: max-age=86400');
            header('X-Content-Type-Options: nosniff');
            readfile($file);
            return;
        }

        if (preg_match("#^/bank(|/objects|/materials)(?:/$id)?$#", $path, $m))
        {
            $kind = self::KINDS[$m[1]];
            $item = $m[2] ?? '';
            if ($method === 'GET' && $item === '')
                self::Json(fn() => Bank::All($kind));
            elseif ($method === 'POST' && $item === '')
                self::Json(fn() => self::Save($kind, self::Body()));
            elseif ($method === 'DELETE' && $item !== '')
                self::Json(fn() => Bank::Delete($item, $kind) ? ['ok' => true] : self::NotFound('No such ' . rtrim($kind, 's') . '.'));
            else
                self::Json(fn() => self::NotFound('No such request.'));
            return;
        }

        $loader = new AssemblyLoader($this->build, new PhpImporter());
        if (preg_match('#^/tools/(objects|materials|textures)$#', $path, $m))
        {
            $loader->Context('tool')->Set('tool', $m[1])->Set('title', self::TOOLS[$m[1]])->Execute();
            return;
        }
        if ($path !== '/' && $path !== '/index.php')
        {
            http_response_code(404);
            echo 'Not found.';
            return;
        }
        $loader->Context('index')->Set('agent', $agent->ForPage())->Execute();
    }

    private static function Save(string $kind, array $b): array
    {
        return match ($kind) {
            'shaders' => Bank::Save((string)($b['name'] ?? ''), (string)($b['vertex'] ?? ''), (string)($b['fragment'] ?? ''), (array)($b['channels'] ?? [])),
            'objects' => Bank::SaveObject((string)($b['name'] ?? ''), (string)($b['script'] ?? ''), (string)($b['obj'] ?? '')),
            'materials' => Bank::SaveMaterial(
                (string)($b['name'] ?? ''),
                (string)($b['color'] ?? ''),
                (float)($b['shininess'] ?? 4),
                (float)($b['glow'] ?? 0),
                isset($b['texture']) && $b['texture'] !== '' ? (string)$b['texture'] : null
            ),
        };
    }

    private static function Body(): array
    {
        $body = json_decode((string)file_get_contents('php://input'), true);
        return is_array($body) ? $body : [];
    }

    private static function NotFound(string $message): never
    {
        throw new NotFound($message);
    }

    /** Runs $answer and prints it as JSON; a thrown error becomes {error} with $failure (or 404 for NotFound). */
    private static function Json(callable $answer, int $failure = 400): void
    {
        header('Content-Type: application/json');
        try
        {
            echo json_encode($answer(), JSON_UNESCAPED_SLASHES);
        }
        catch (NotFound $e)
        {
            http_response_code(404);
            echo json_encode(['error' => $e->getMessage()]);
        }
        catch (\Throwable $e)
        {
            http_response_code($failure);
            echo json_encode(['error' => $e->getMessage()]);
        }
    }
}
