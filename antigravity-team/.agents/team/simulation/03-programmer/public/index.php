<?php
declare(strict_types=1);

/**
 * Aurora Platform - Phalcon Application Public Bootstrap
 * Entry point for REST HTTP requests
 */

header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Authorization, Content-Type, X-Requested-With');

// Handle preflight OPTIONS request
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// Autoloader setup
$baseDir = dirname(__DIR__);
spl_autoload_register(function ($class) use ($baseDir) {
    $prefix = 'App\\';
    if (str_starts_with($class, $prefix)) {
        $relativeClass = substr($class, strlen($prefix));
        $file = $baseDir . '/app/' . str_replace('\\', '/', $relativeClass) . '.php';
        if (file_exists($file)) {
            require_once $file;
        }
    }
});

// Load Dependency Injection Container
/** @var ServiceContainer $di */
$di = require $baseDir . '/config/services.php';

// Parse Request Method and Path
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);

// Parse JSON Body
$rawInput = file_get_contents('php://input');
$payload = [];
if (!empty($rawInput)) {
    $decoded = json_decode($rawInput, true);
    if (is_array($decoded)) {
        $payload = $decoded;
    }
}

// Extract Authorization Header
$authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? null;
if (!$authHeader && function_exists('apache_request_headers')) {
    $headers = apache_request_headers();
    $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? null;
}

// Instantiate Controllers
$authController = new \App\Controllers\AuthController($di->get('authService'));
$userController = new \App\Controllers\UserController($di->get('authService'), $di->get('userService'));

// Routing Dispatcher
$response = null;

if ($method === 'GET' && ($uri === '/health' || $uri === '/api/health')) {
    http_response_code(200);
    $response = [
        'status'  => 'success',
        'code'    => 200,
        'message' => 'Service healthy and running',
        'data'    => [
            'service' => 'Aurora User Authentication & Profile API',
            'version' => '1.0.0',
            'time'    => date('c'),
        ]
    ];
} elseif ($method === 'POST' && $uri === '/api/v1/auth/register') {
    $response = $authController->registerAction($payload);
} elseif ($method === 'POST' && $uri === '/api/v1/auth/login') {
    $response = $authController->loginAction($payload);
} elseif ($method === 'GET' && $uri === '/api/v1/user/profile') {
    $response = $userController->getProfileAction($authHeader);
} elseif ($method === 'PUT' && $uri === '/api/v1/user/profile') {
    $response = $userController->updateProfileAction($authHeader, $payload);
} else {
    http_response_code(404);
    $response = [
        'status'  => 'error',
        'code'    => 404,
        'message' => 'Endpoint not found',
        'error'   => ['path' => $uri, 'method' => $method],
    ];
}

echo json_encode($response, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
