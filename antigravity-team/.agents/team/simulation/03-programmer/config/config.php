<?php
declare(strict_types=1);

/**
 * Application Configuration
 * Aurora Platform - User Authentication & Profile API
 */

$baseDir = dirname(__DIR__);

return [
    'application' => [
        'name'          => 'Aurora User Authentication & Profile API',
        'version'       => '1.0.0',
        'baseDir'       => $baseDir,
        'appDir'        => $baseDir . '/app',
        'controllersDir'=> $baseDir . '/app/controllers',
        'modelsDir'     => $baseDir . '/app/models',
        'servicesDir'   => $baseDir . '/app/services',
    ],
    'database' => [
        'adapter'  => 'Sqlite',
        'dbname'   => $baseDir . '/database.sqlite',
        'schemaSql'=> dirname($baseDir) . '/02-architect/database-schema.sql',
    ],
    'security' => [
        'workFactor'   => 12,
        'tokenTtl'     => 3600, // 1 hour in seconds
        'minPassLength'=> 8,
    ],
];
