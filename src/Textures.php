<?php

namespace XeShader;

use Phpxe\Desktop\Desktop;

/*
 * The textures the person saves: each image is a file in the app's data folder, and index.json lists them. In a browser they go to storage/textures.
 */
final class Textures
{
    public static function Folder(): string
    {
        $dir = Desktop::IsDesktop() ? Desktop::DataDir('textures') : dirname(__DIR__) . '/storage/textures';
        if (!is_dir($dir))
        {
            mkdir($dir, 0777, true);
        }
        return $dir;
    }

    public static function All(): array
    {
        $file = self::Folder() . '/index.json';
        if (!is_file($file))
        {
            return [];
        }
        $list = json_decode((string)file_get_contents($file), true);
        return is_array($list) ? array_values($list) : [];
    }

    // The file of a saved texture, or null when there's no such id.
    public static function Path(string $id): ?string
    {
        foreach (self::All() as $record)
        {
            if ($record['id'] === $id)
            {
                return self::Folder() . '/' . $id . '.' . $record['ext'];
            }
        }
        return null;
    }

    // Saves an image sent as a data URL (PNG or JPEG) and returns its record. Throws on anything else.
    public static function Save(string $name, string $dataUrl): array
    {
        if (!preg_match('#^data:(image/(png|jpeg));base64,(.+)$#s', $dataUrl, $m))
        {
            throw new \InvalidArgumentException('Choose a PNG or JPEG image.');
        }
        $bytes = base64_decode($m[3], true);
        $info = $bytes === false ? false : @getimagesizefromstring($bytes);
        if ($info === false)
        {
            throw new \InvalidArgumentException('The image could not be read.');
        }
        $id = bin2hex(random_bytes(8));
        $ext = $m[2] === 'png' ? 'png' : 'jpg';
        file_put_contents(self::Folder() . '/' . $id . '.' . $ext, $bytes);

        $record = [
            'id' => $id,
            'name' => substr(basename($name), 0, 120),
            'ext' => $ext,
            'width' => $info[0],
            'height' => $info[1],
        ];
        $list = self::All();
        $list[] = $record;
        file_put_contents(self::Folder() . '/index.json', json_encode($list, JSON_PRETTY_PRINT));
        return $record;
    }
}
