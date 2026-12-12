<?php

namespace XeShader;

/**
 * Saves a rendered still (a PNG made in the page) or video (an MP4) where the person chose in the desktop app's save dialog.
 */
final class Renders
{
    public const MAX_BYTES = 1024 * 1024 * 1024;
    private const PNG = "\x89PNG\r\n\x1a\n";

    /** Writes $bytes to $to and returns {to, size}. $to must be an absolute .png or .mp4 path in a folder that exists, and the bytes that kind of file. */
    public static function Save(string $to, string $bytes): array
    {
        $absolute = str_starts_with($to, '/') || preg_match('#^[A-Za-z]:[\\\\/]#', $to);
        if (!$absolute || !preg_match('/\.(png|mp4)$/i', $to, $ext) || str_contains($to, "\0"))
            throw new \InvalidArgumentException('Choose a .png or .mp4 file to save to.');
        if (strtolower($ext[1]) === 'png' && !str_starts_with($bytes, self::PNG))
            throw new \InvalidArgumentException('That is not a PNG picture.');
        if (strtolower($ext[1]) === 'mp4' && substr($bytes, 4, 4) !== 'ftyp')
            throw new \InvalidArgumentException('That is not an MP4 video.');
        if (strlen($bytes) > self::MAX_BYTES)
            throw new \InvalidArgumentException('It is too big to save.');
        $dir = dirname($to);
        if (!is_dir($dir))
            throw new \InvalidArgumentException('The folder does not exist: ' . $dir);
        $temp = $dir . DIRECTORY_SEPARATOR . '.' . basename($to) . '.' . bin2hex(random_bytes(4)) . '.part';
        if (@file_put_contents($temp, $bytes) !== strlen($bytes) || !@rename($temp, $to))
        {
            @unlink($temp);
            throw new \RuntimeException('Could not write ' . $to . '.');
        }
        return ['to' => $to, 'size' => strlen($bytes)];
    }
}
