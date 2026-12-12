<?php

/*
 * xe-shader's front controller: every request goes to XeShader\App (src/App.php lists them). It runs in
 * phpxe-desktop's window and in a browser (php -S 127.0.0.1:8190 -t public public/index.php).
 */

$path = (string)parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);

// PHP's built-in server hands every request to this file: let it serve the files in public/ itself.
if (PHP_SAPI === 'cli-server' && $path !== '/' && !str_ends_with($path, '.php') && is_file(__DIR__ . $path))
{
    return false;
}

require __DIR__ . '/../vendor/autoload.php';

(new XeShader\App(__DIR__ . '/../build'))->Handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $path);
