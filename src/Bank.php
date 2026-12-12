<?php

namespace XeShader;

/*
 * The bank: saved shaders (vertex and fragment source and the saved texture, or none, in each of the four channels),
 * objects (the generator script and the OBJ text it made) and materials (colour, shininess, glow and a texture or
 * none). Each kind is one JSON list in the bank folder.
 */
final class Bank
{
    private const MAX_SOURCE = 200000;
    private const MAX_OBJECT = 4000000;
    private const FILES = ['shaders' => 'index.json', 'objects' => 'objects.json', 'materials' => 'materials.json'];

    private static function File(string $kind): string
    {
        return Storage::Folder('bank') . '/' . self::FILES[$kind];
    }

    public static function All(string $kind = 'shaders'): array
    {
        return Storage::Read(self::File($kind));
    }

    public static function Objects(): array
    {
        return self::All('objects');
    }

    public static function Materials(): array
    {
        return self::All('materials');
    }

    /** Saves a shader and returns its record. Channels naming a texture that no longer exists are saved empty. */
    public static function Save(string $name, string $vertex, string $fragment, array $channels): array
    {
        if (strlen($vertex) > self::MAX_SOURCE || strlen($fragment) > self::MAX_SOURCE)
            throw new \InvalidArgumentException('The shader is too large to save.');
        $textures = array_column(Textures::All(), 'id');
        $saved = [];
        for ($channel = 0; $channel < 4; $channel++)
        {
            $id = $channels[$channel] ?? null;
            $saved[] = (is_string($id) && in_array($id, $textures, true)) ? $id : null;
        }
        return self::Add('shaders', [
            'name' => Storage::Name($name),
            'vertex' => $vertex,
            'fragment' => $fragment,
            'channels' => $saved,
        ]);
    }

    /** Saves an object: its name, the generator script and the OBJ text it made. */
    public static function SaveObject(string $name, string $script, string $obj): array
    {
        if (strlen($script) > self::MAX_SOURCE || strlen($obj) > self::MAX_OBJECT)
            throw new \InvalidArgumentException('The object is too large to save.');
        if (trim($obj) === '')
            throw new \InvalidArgumentException('There is no object to save: generate it first.');
        return self::Add('objects', ['name' => Storage::Name($name), 'script' => $script, 'obj' => $obj]);
    }

    /** Saves a material: colour (#rrggbb), shininess (1 to 128), glow (0 to 1) and a saved texture or none. */
    public static function SaveMaterial(string $name, string $color, float $shininess, float $glow, ?string $texture): array
    {
        if (!preg_match('/^#[0-9a-fA-F]{6}$/', $color))
            throw new \InvalidArgumentException('The colour must be a hex colour such as #808080.');
        $textures = array_column(Textures::All(), 'id');
        return self::Add('materials', [
            'name' => Storage::Name($name),
            'color' => strtolower($color),
            'shininess' => max(1.0, min(128.0, $shininess)),
            'glow' => max(0.0, min(1.0, $glow)),
            'texture' => ($texture !== null && in_array($texture, $textures, true)) ? $texture : null,
        ]);
    }

    /** Removes a saved shader, object or material. False when there's no such id. */
    public static function Delete(string $id, string $kind = 'shaders'): bool
    {
        return Storage::Update(self::File($kind), function (array $list, &$found) use ($id) {
            $kept = array_values(array_filter($list, fn($r) => ($r['id'] ?? null) !== $id));
            $found = count($kept) !== count($list);
            return $kept;
        });
    }

    /** Empties the channels that use a texture that was deleted (shaders and materials keep everything else). */
    public static function ForgetTexture(string $id): void
    {
        foreach (['shaders', 'materials'] as $kind)
        {
            if (!is_file(self::File($kind)))
                continue;
            Storage::Update(self::File($kind), function (array $list) use ($id, $kind) {
                foreach ($list as &$r)
                {
                    if ($kind === 'shaders')
                        $r['channels'] = array_map(fn($c) => $c === $id ? null : $c, (array)($r['channels'] ?? []));
                    elseif (($r['texture'] ?? null) === $id)
                        $r['texture'] = null;
                }
                return $list;
            });
        }
    }

    private static function Add(string $kind, array $fields): array
    {
        $record = ['id' => Storage::Id()] + $fields + ['saved' => date('c')];
        Storage::Update(self::File($kind), function (array $list) use ($record) {
            $list[] = $record;
            return $list;
        });
        return $record;
    }
}
