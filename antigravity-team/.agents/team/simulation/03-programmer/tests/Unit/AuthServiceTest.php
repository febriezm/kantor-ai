<?php
declare(strict_types=1);

namespace Tests\Unit;

use App\Services\AuthService;
use App\Models\Users;
use App\Models\AuthTokens;

/**
 * Unit Test Suite for AuthService
 */
class AuthServiceTest
{
    private \PDO $db;
    private object $security;
    private AuthService $authService;

    public function setUp(): void
    {
        // Initialize isolated in-memory SQLite database for unit tests
        $this->db = new \PDO("sqlite::memory:", null, null, [
            \PDO::ATTR_ERRMODE            => \PDO::ERRMODE_EXCEPTION,
            \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
        ]);
        $this->db->exec("PRAGMA foreign_keys = ON;");

        // Execute architectural DDL schema
        $schemaPath = dirname(__DIR__, 2) . '/02-architect/database-schema.sql';
        $sql = file_get_contents($schemaPath);
        $this->db->exec($sql);

        // Mock Security service
        $this->security = new class {
            public function hashPassword(string $password, string $salt): string
            {
                return hash_pbkdf2('sha512', $password, $salt, 1000, 64);
            }
            public function checkHash(string $password, string $hash, string $salt): bool
            {
                return hash_equals($this->hashPassword($password, $salt), $hash);
            }
            public function generateSalt(): string
            {
                return bin2hex(random_bytes(16));
            }
            public function generateToken(): string
            {
                return bin2hex(random_bytes(32));
            }
        };

        $this->authService = new AuthService($this->db, $this->security, 3600);
    }

    public function testSuccessfulUserRegistration(): void
    {
        $payload = [
            'username'  => 'johndoe',
            'email'     => 'john.doe@example.com',
            'password'  => 'Password123!',
            'full_name' => 'John Doe',
        ];

        $user = $this->authService->register($payload);

        assert(!empty($user['id']), 'User ID must not be empty');
        assert($user['username'] === 'johndoe', 'Username must match');
        assert($user['email'] === 'john.doe@example.com', 'Email must match');
        assert(!isset($user['password_hash']), 'Password hash must be stripped from response');
        assert(!isset($user['password_salt']), 'Password salt must be stripped from response');
    }

    public function testRegistrationFailsWithDuplicateEmail(): void
    {
        $payload = [
            'username'  => 'johndoe',
            'email'     => 'john.doe@example.com',
            'password'  => 'Password123!',
        ];
        $this->authService->register($payload);

        $caught = false;
        try {
            $duplicatePayload = [
                'username'  => 'johndoe2',
                'email'     => 'john.doe@example.com',
                'password'  => 'Password123!',
            ];
            $this->authService->register($duplicatePayload);
        } catch (\DomainException $e) {
            $caught = true;
            assert($e->getCode() === 409, 'Status code must be 409 Conflict');
        }
        assert($caught, 'Duplicate email should throw DomainException');
    }

    public function testRegistrationFailsWithDuplicateUsername(): void
    {
        $payload = [
            'username'  => 'johndoe',
            'email'     => 'john.doe@example.com',
            'password'  => 'Password123!',
        ];
        $this->authService->register($payload);

        $caught = false;
        try {
            $duplicatePayload = [
                'username'  => 'johndoe',
                'email'     => 'other@example.com',
                'password'  => 'Password123!',
            ];
            $this->authService->register($duplicatePayload);
        } catch (\DomainException $e) {
            $caught = true;
            assert($e->getCode() === 409, 'Status code must be 409 Conflict');
        }
        assert($caught, 'Duplicate username should throw DomainException');
    }

    public function testRegistrationFailsWithWeakPassword(): void
    {
        $caught = false;
        try {
            $payload = [
                'username'  => 'weakuser',
                'email'     => 'weak@example.com',
                'password'  => 'weak',
            ];
            $this->authService->register($payload);
        } catch (\InvalidArgumentException $e) {
            $caught = true;
            assert($e->getCode() === 400, 'Status code must be 400 Bad Request');
        }
        assert($caught, 'Weak password should throw InvalidArgumentException');
    }

    public function testSuccessfulLoginReturnsToken(): void
    {
        $this->authService->register([
            'username'  => 'loginuser',
            'email'     => 'login@example.com',
            'password'  => 'Password123!',
        ]);

        $session = $this->authService->login([
            'email'    => 'login@example.com',
            'password' => 'Password123!',
        ]);

        assert(!empty($session['token']), 'Token must not be empty');
        assert(strlen($session['token']) === 64, 'Token must be 64-char hexadecimal string');
        assert($session['token_type'] === 'Bearer', 'Token type must be Bearer');
        assert($session['expires_in'] === 3600, 'Token TTL must be 3600');
    }

    public function testLoginFailsWithWrongPassword(): void
    {
        $this->authService->register([
            'username'  => 'wrongpassuser',
            'email'     => 'wrongpass@example.com',
            'password'  => 'Password123!',
        ]);

        $caught = false;
        try {
            $this->authService->login([
                'email'    => 'wrongpass@example.com',
                'password' => 'WrongPassword999!',
            ]);
        } catch (\DomainException $e) {
            $caught = true;
            assert($e->getCode() === 401, 'Status code must be 401 Unauthorized');
            assert($e->getMessage() === 'Invalid email or password.', 'Generic error required');
        }
        assert($caught, 'Wrong password must throw DomainException');
    }

    public function testTokenValidationFailsWhenExpired(): void
    {
        $this->authService->register([
            'username'  => 'expireuser',
            'email'     => 'expire@example.com',
            'password'  => 'Password123!',
        ]);

        $session = $this->authService->login([
            'email'    => 'expire@example.com',
            'password' => 'Password123!',
        ]);
        $token = $session['token'];

        // Artificially expire token in database
        $expiredDate = date('Y-m-d H:i:s', time() - 100);
        $stmt = $this->db->prepare("UPDATE auth_tokens SET expires_at = :exp WHERE token = :token");
        $stmt->execute(['exp' => $expiredDate, 'token' => $token]);

        $caught = false;
        try {
            $this->authService->validateToken($token);
        } catch (\DomainException $e) {
            $caught = true;
            assert($e->getCode() === 401, 'Status code must be 401 Unauthorized');
        }
        assert($caught, 'Expired token must throw DomainException');
    }
}
