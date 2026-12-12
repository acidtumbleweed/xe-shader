<?php

namespace XeShader;

use Phpxe\Desktop\Desktop;

/**
 * Where xe-shader keeps what people save, and the JSON lists in it. In phpxe-desktop's window that is the app's data
 * folder; in a browser, storage/ in the project; env XESHADER_DATA overrides both (tests use it). Lists are written to
 * a temporary file and renamed, under a lock, so two windows saving at once never leave half a file.
 */
final class Storage
{
    public static function Folder(string $name): string
    {
        $base = getenv('XESHADER_DATA');
        if ($base !== false && $base !== '')
            $dir = rtrim($base, '/') . '/' . $name;
        else
            $dir = Desktop::IsDesktop() ? Desktop::DataDir($name) : dirname(__DIR__) . '/storage/' . $name;
        if (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir))
            throw new \RuntimeException('The folder ' . $dir . ' could not be made.');
        return $dir;
    }

    /** The list in a JSON file ([] when there is none or it can't be read). */
    public static function Read(string $file): array
    {
        if (!is_file($file))
            return [];
        $list = json_decode((string)file_get_contents($file), true);
        return is_array($list) ? array_values($list) : [];
    }

    /** Changes a list: $change gets it and returns the new one, with the file locked for the whole read-change-write. */
    public static function Update(string $file, callable $change): mixed
    {
        $lock = fopen($file . '.lock', 'c');
        if ($lock === false)
            throw new \RuntimeException('The bank could not be opened for writing.');
        try
        {
            flock($lock, LOCK_EX);
            $result = null;
            $list = $change(self::Read($file), $result);
            $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
            if (file_put_contents($tmp, json_encode(array_values($list), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)) === false || !rename($tmp, $file))
            {
                @unlink($tmp);
                throw new \RuntimeException('The bank could not be written.');
            }
            return $result;
        }
        finally
        {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    /** A new record id: 16 hex characters. */
    public static function Id(): string
    {
        return bin2hex(random_bytes(8));
    }

    /** A name as saved: trimmed, at most 120 bytes of whole UTF-8 characters, 'Untitled' when empty. */
    public static function Name(string $name): string
    {
        $name = trim(preg_replace('/[\x00-\x1F\x7F]+/', ' ', $name) ?? '');
        // Cut to 120 bytes, then back to a whole character (no mbstring: the bundled PHP may not have it).
        $name = substr($name, 0, 120);
        while ($name !== '' && !preg_match('//u', $name))
            $name = substr($name, 0, -1);
        return $name === '' ? 'Untitled' : $name;
    }
}
