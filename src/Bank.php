<?php

namespace XeShader;

use Phpxe\Desktop\Desktop;

/*
 * The bank: saved shaders (each keeps its vertex and fragment source and the saved texture, or none, in each of its four channels), saved objects (each keeps the generator script that made it and the OBJ text) and saved materials (each keeps its base colour, shininess, glow and the saved texture, or none). The lists are index.json, objects.json and materials.json in the bank folder. In a browser it goes to storage/bank.
 */
final class Bank
{
    private const MAX_SOURCE = 200000;
    private const MAX_OBJECT = 4000000;

    public static function Folder(): string
    {
        $dir = Desktop::IsDesktop() ? Desktop::DataDir('bank') : dirname(__DIR__) . '/storage/bank';
        if (!is_dir($dir))
        {
            mkdir($dir, 0777, true);
        }
        return $dir;
    }

    public static function All(): array
    {
        return self::Read(self::Folder() . '/index.json');
    }

    public static function Objects(): array
    {
        return self::Read(self::Folder() . '/objects.json');
    }

    public static function Materials(): array
    {
        return self::Read(self::Folder() . '/materials.json');
    }

    // Saves a shader and returns its record. Channels that name a texture which no longer exists are saved as empty.
    public static function Save(string $name, string $vertex, string $fragment, array $channels): array
    {
        if (strlen($vertex) > self::MAX_SOURCE || strlen($fragment) > self::MAX_SOURCE)
        {
            throw new \InvalidArgumentException('The shader is too large to save.');
        }
        $textures = array_column(Textures::All(), 'id');
        $saved = [];
        for ($channel = 0; $channel < 4; $channel++)
        {
            $id = $channels[$channel] ?? null;
            $saved[] = (is_string($id) && in_array($id, $textures, true)) ? $id : null;
        }

        $name = trim($name);
        $record = [
            'id' => bin2hex(random_bytes(8)),
            'name' => $name === '' ? 'Untitled' : substr($name, 0, 120),
            'vertex' => $vertex,
            'fragment' => $fragment,
            'channels' => $saved,
            'saved' => date('c'),
        ];
        $list = self::All();
        $list[] = $record;
        self::WriteList(self::Folder() . '/index.json', $list);
        return $record;
    }

    // Removes a saved shader. Returns false when there's no such id.
    public static function Delete(string $id): bool
    {
        $list = self::All();
        $kept = array_values(array_filter($list, fn($record) => $record['id'] !== $id));
        if (count($kept) === count($list))
        {
            return false;
        }
        self::WriteList(self::Folder() . '/index.json', $kept);
        return true;
    }

    // Saves an object: its name, the generator script and the OBJ text it made.
    public static function SaveObject(string $name, string $script, string $obj): array
    {
        if (strlen($script) > self::MAX_SOURCE || strlen($obj) > self::MAX_OBJECT)
        {
            throw new \InvalidArgumentException('The object is too large to save.');
        }
        if (trim($obj) === '')
        {
            throw new \InvalidArgumentException('There is no object to save: generate it first.');
        }

        $name = trim($name);
        $record = [
            'id' => bin2hex(random_bytes(8)),
            'name' => $name === '' ? 'Untitled' : substr($name, 0, 120),
            'script' => $script,
            'obj' => $obj,
            'saved' => date('c'),
        ];
        $list = self::Objects();
        $list[] = $record;
        self::WriteList(self::Folder() . '/objects.json', $list);
        return $record;
    }

    // Removes a saved object. Returns false when there's no such id.
    public static function DeleteObject(string $id): bool
    {
        $list = self::Objects();
        $kept = array_values(array_filter($list, fn($record) => $record['id'] !== $id));
        if (count($kept) === count($list))
        {
            return false;
        }
        self::WriteList(self::Folder() . '/objects.json', $kept);
        return true;
    }

    // Saves a material: its name, base colour (#rrggbb), shininess (1 to 128), glow (0 to 1) and the saved texture, or none when it's null or no longer exists.
    public static function SaveMaterial(string $name, string $color, float $shininess, float $glow, ?string $texture): array
    {
        if (!preg_match('/^#[0-9a-fA-F]{6}$/', $color))
        {
            throw new \InvalidArgumentException('The colour must be a hex colour such as #808080.');
        }
        $textures = array_column(Textures::All(), 'id');

        $name = trim($name);
        $record = [
            'id' => bin2hex(random_bytes(8)),
            'name' => $name === '' ? 'Untitled' : substr($name, 0, 120),
            'color' => strtolower($color),
            'shininess' => max(1.0, min(128.0, $shininess)),
            'glow' => max(0.0, min(1.0, $glow)),
            'texture' => ($texture !== null && in_array($texture, $textures, true)) ? $texture : null,
            'saved' => date('c'),
        ];
        $list = self::Materials();
        $list[] = $record;
        self::WriteList(self::Folder() . '/materials.json', $list);
        return $record;
    }

    // Removes a saved material. Returns false when there's no such id.
    public static function DeleteMaterial(string $id): bool
    {
        $list = self::Materials();
        $kept = array_values(array_filter($list, fn($record) => $record['id'] !== $id));
        if (count($kept) === count($list))
        {
            return false;
        }
        self::WriteList(self::Folder() . '/materials.json', $kept);
        return true;
    }

    private static function Read(string $file): array
    {
        if (!is_file($file))
        {
            return [];
        }
        $list = json_decode((string)file_get_contents($file), true);
        return is_array($list) ? array_values($list) : [];
    }

    private static function WriteList(string $file, array $list): void
    {
        file_put_contents($file, json_encode($list, JSON_PRETTY_PRINT));
    }
}
