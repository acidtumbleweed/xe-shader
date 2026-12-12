<?php

namespace XeShader;

/*
 * The textures people save: each picture is a file in the textures folder, and index.json lists them.
 */
final class Textures
{
    public const MAX_BYTES = 24_000_000;

    private static function Index(): string
    {
        return Storage::Folder('textures') . '/index.json';
    }

    public static function All(): array
    {
        return Storage::Read(self::Index());
    }

    /** The file of a saved texture, or null when there's no such id. */
    public static function Path(string $id): ?string
    {
        foreach (self::All() as $record)
        {
            if (($record['id'] ?? null) === $id && in_array($record['ext'] ?? '', ['png', 'jpg'], true))
                return Storage::Folder('textures') . '/' . $id . '.' . $record['ext'];
        }
        return null;
    }

    /** Saves a picture sent as a data URL (PNG or JPEG) and returns its record. Throws on anything else. */
    public static function Save(string $name, string $dataUrl): array
    {
        if (!preg_match('#^data:image/(png|jpeg);base64,(.+)$#s', $dataUrl, $m))
            throw new \InvalidArgumentException('Choose a PNG or JPEG image.');
        $bytes = base64_decode($m[2], true);
        if ($bytes === false || strlen($bytes) > self::MAX_BYTES)
            throw new \InvalidArgumentException('The image is too large or could not be read.');
        $info = @getimagesizefromstring($bytes);
        $ext = $m[1] === 'png' ? 'png' : 'jpg';
        if ($info === false || $info[2] !== ($ext === 'png' ? IMAGETYPE_PNG : IMAGETYPE_JPEG))
            throw new \InvalidArgumentException('The image could not be read.');

        $record = [
            'id' => Storage::Id(),
            'name' => Storage::Name(basename($name)),
            'ext' => $ext,
            'width' => $info[0],
            'height' => $info[1],
        ];
        file_put_contents(Storage::Folder('textures') . '/' . $record['id'] . '.' . $ext, $bytes);
        Storage::Update(self::Index(), function (array $list) use ($record) {
            $list[] = $record;
            return $list;
        });
        return $record;
    }

    /** Deletes a saved texture; the channels and materials that used it become empty. False when there's no such id. */
    public static function Delete(string $id): bool
    {
        $file = self::Path($id);
        $found = Storage::Update(self::Index(), function (array $list, &$found) use ($id) {
            $kept = array_values(array_filter($list, fn($r) => ($r['id'] ?? null) !== $id));
            $found = count($kept) !== count($list);
            return $kept;
        });
        if ($found)
        {
            if ($file !== null)
                @unlink($file);
            Bank::ForgetTexture($id);
        }
        return $found;
    }
}
