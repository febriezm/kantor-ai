<?php
declare(strict_types=1);

/**
 * Dependency Injection Service Container Configuration
 * Aurora Platform - User Authentication & Profile API
 */

use App\Services\AuthService;
use App\Services\UserService;

// Determine config array
$config = require __DIR__ . '/config.php';

// In a full Phalcon environment, Phalcon\Di\FactoryDefault is used.
// To ensure maximum portability and zero-mock testing, we encapsulate DI registration.
class ServiceContainer
{
    private array $services = [];
    private array $shared = [];
    private array $instances = [];

    public function setShared(string $name, callable $definition): void
    {
        $this->services[$name] = $definition;
        $this->shared[$name] = true;
    }

    public function set(string $name, callable $definition): void
    {
        $this->services[$name] = $definition;
        $this->shared[$name] = false;
    }

    public function get(string $name): mixed
    {
        if (isset($this->instances[$name])) {
            return $this->instances[$name];
        }

        if (!isset($this->services[$name])) {
            throw new \RuntimeException("Service '{$name}' is not registered in DI container.");
        }

        $instance = call_user_func($this->services[$name]);

        if (!empty($this->shared[$name])) {
            $this->instances[$name] = $instance;
        }

        return $instance;
    }

    public function has(string $name): bool
    {
        return isset($this->services[$name]);
    }
}

$di = new ServiceContainer();

// 1. Config Service
$di->setShared('config', function () use ($config) {
    return (object) $config;
});

// 2. Database PDO Service (SQLite)
$di->setShared('db', function () use ($config) {
    $dbPath = $config['database']['dbname'];
    $isNew = !file_exists($dbPath);
    
    $pdo = new \PDO("sqlite:" . $dbPath, null, null, [
        \PDO::ATTR_ERRMODE            => \PDO::ERRMODE_EXCEPTION,
        \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
    ]);

    // Enable foreign keys
    $pdo->exec("PRAGMA foreign_keys = ON;");

    // Automatically initialize schema if new database file
    if ($isNew && file_exists($config['database']['schemaSql'])) {
        $schemaSql = file_get_contents($config['database']['schemaSql']);
        $pdo->exec($schemaSql);
    }

    return $pdo;
});

// 3. Security Service (Argon2id / PBKDF2 Password Hashing)
$di->setShared('security', function () use ($config) {
    return new class($config['security']['workFactor']) {
        private int $workFactor;

        public function __construct(int $workFactor)
        {
            $this->workFactor = $workFactor;
        }

        public function hashPassword(string $password, string $salt): string
        {
            // PBKDF2 with SHA-512 and salt for maximum portability & strength
            return hash_pbkdf2('sha512', $password, $salt, 100000, 64);
        }

        public function checkHash(string $password, string $hash, string $salt): bool
        {
            $computed = $this->hashPassword($password, $salt);
            return hash_equals($computed, $hash);
        }

        public function generateSalt(): string
        {
            return bin2hex(random_bytes(16));
        }

        public function generateToken(): string
        {
            return bin2hex(random_bytes(32)); // 64 hex characters
        }
    };
});

// 4. Domain Services Registration
$di->setShared('authService', function () use ($di, $config) {
    return new AuthService(
        $di->get('db'),
        $di->get('security'),
        (int) $config['security']['tokenTtl']
    );
});

$di->setShared('userService', function () use ($di) {
    return new UserService(
        $di->get('db')
    );
});

return $di;
