<?php
declare(strict_types=1);

namespace Tests\Api;

use App\Controllers\AuthController;
use App\Controllers\UserController;
use App\Services\AuthService;
use App\Services\UserService;

/**
 * Functional API Test Suite covering TC-AUTH-001 through TC-AUTH-015
 */
class ApiFunctionalTest
{
    private \PDO $db;
    private AuthController $authController;
    private UserController $userController;

    public function setUp(): void
    {
        $this->db = new \PDO("sqlite::memory:", null, null, [
            \PDO::ATTR_ERRMODE            => \PDO::ERRMODE_EXCEPTION,
            \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_ASSOC,
        ]);
        $this->db->exec("PRAGMA foreign_keys = ON;");

        $schemaPath = dirname(__DIR__, 2) . '/02-architect/database-schema.sql';
        $sql = file_get_contents($schemaPath);
        $this->db->exec($sql);

        $security = new class {
            public function hashPassword(string $password, string $salt): string
            {
                return hash_pbkdf2('sha512', $password, $salt, 1000, 64);
            }
            public function checkHash(string $password, string $hash, string $salt): bool
            {
                return hash_equals($this->hashPassword($password, $salt), $hash);
            }
            public function generateSalt(): string { return bin2hex(random_bytes(16)); }
            public function generateToken(): string { return bin2hex(random_bytes(32)); }
        };

        $authService = new AuthService($this->db, $security, 3600);
        $userService = new UserService($this->db);

        $this->authController = new AuthController($authService);
        $this->userController = new UserController($authService, $userService);
    }

    public function runAllTests(): array
    {
        $results = [];

        // TC-AUTH-001: Valid user registration
        $r1 = $this->authController->registerAction([
            'username'  => 'tc001user',
            'email'     => 'tc001@example.com',
            'password'  => 'Password123!',
            'full_name' => 'TC One',
        ]);
        $results['TC-AUTH-001'] = ($r1['status'] === 'success' && $r1['code'] === 201 && isset($r1['data']['id']));

        // TC-AUTH-002: Duplicate email
        $r2 = $this->authController->registerAction([
            'username'  => 'tc002user',
            'email'     => 'tc001@example.com',
            'password'  => 'Password123!',
        ]);
        $results['TC-AUTH-002'] = ($r2['status'] === 'error' && $r2['code'] === 409);

        // TC-AUTH-003: Duplicate username
        $r3 = $this->authController->registerAction([
            'username'  => 'tc001user',
            'email'     => 'tc003@example.com',
            'password'  => 'Password123!',
        ]);
        $results['TC-AUTH-003'] = ($r3['status'] === 'error' && $r3['code'] === 409);

        // TC-AUTH-004: Weak password
        $r4 = $this->authController->registerAction([
            'username'  => 'weakpass',
            'email'     => 'weak@example.com',
            'password'  => 'weak',
        ]);
        $results['TC-AUTH-004'] = ($r4['status'] === 'error' && $r4['code'] === 400);

        // TC-AUTH-005: Malformed email
        $r5 = $this->authController->registerAction([
            'username'  => 'bademail',
            'email'     => 'not-an-email',
            'password'  => 'Password123!',
        ]);
        $results['TC-AUTH-005'] = ($r5['status'] === 'error' && $r5['code'] === 400);

        // TC-AUTH-006: Valid login returns 200 OK & 64-char Bearer token
        $r6 = $this->authController->loginAction([
            'email'    => 'tc001@example.com',
            'password' => 'Password123!',
        ]);
        $results['TC-AUTH-006'] = ($r6['status'] === 'success' && $r6['code'] === 200 && strlen($r6['data']['token'] ?? '') === 64);
        $token = $r6['data']['token'] ?? '';

        // TC-AUTH-007: Login with wrong password
        $r7 = $this->authController->loginAction([
            'email'    => 'tc001@example.com',
            'password' => 'WrongPass999!',
        ]);
        $results['TC-AUTH-007'] = ($r7['status'] === 'error' && $r7['code'] === 401);

        // TC-AUTH-008: Login with non-existent email (anti-enumeration)
        $r8 = $this->authController->loginAction([
            'email'    => 'nonexistent@example.com',
            'password' => 'Password123!',
        ]);
        $results['TC-AUTH-008'] = ($r8['status'] === 'error' && $r8['code'] === 401 && $r8['message'] === 'Invalid email or password.');

        // TC-AUTH-009: Get profile with valid Bearer token
        $r9 = $this->userController->getProfileAction("Bearer {$token}");
        $results['TC-AUTH-009'] = ($r9['status'] === 'success' && $r9['code'] === 200 && ($r9['data']['username'] ?? '') === 'tc001user');

        // TC-AUTH-010: Get profile without Authorization header
        $r10 = $this->userController->getProfileAction(null);
        $results['TC-AUTH-010'] = ($r10['status'] === 'error' && $r10['code'] === 401);

        // TC-AUTH-011: Get profile with malformed/fake token
        $r11 = $this->userController->getProfileAction("Bearer fake_invalid_token_12345");
        $results['TC-AUTH-011'] = ($r11['status'] === 'error' && $r11['code'] === 401);

        // TC-AUTH-012: Get profile with expired token
        $expiredToken = bin2hex(random_bytes(32));
        $stmt = $this->db->prepare("INSERT INTO auth_tokens (token, user_id, expires_at, created_at) VALUES (:tok, :uid, :exp, :now)");
        $stmt->execute([
            'tok' => $expiredToken,
            'uid' => $r1['data']['id'],
            'exp' => date('Y-m-d H:i:s', time() - 3600),
            'now' => date('Y-m-d H:i:s', time() - 7200),
        ]);
        $r12 = $this->userController->getProfileAction("Bearer {$expiredToken}");
        $results['TC-AUTH-012'] = ($r12['status'] === 'error' && $r12['code'] === 401);

        // TC-AUTH-013: Update profile with valid full name and bio
        $r13 = $this->userController->updateProfileAction("Bearer {$token}", [
            'full_name'  => 'TC One Updated',
            'bio'        => 'Lead Automated Testing Engineer',
            'avatar_url' => 'https://example.com/tc001.png',
        ]);
        $results['TC-AUTH-013'] = ($r13['status'] === 'success' && $r13['code'] === 200 && ($r13['data']['bio'] ?? '') === 'Lead Automated Testing Engineer');

        // TC-AUTH-014: Update profile with bio > 500 characters
        $r14 = $this->userController->updateProfileAction("Bearer {$token}", [
            'bio' => str_repeat('z', 501),
        ]);
        $results['TC-AUTH-014'] = ($r14['status'] === 'error' && $r14['code'] === 400);

        // TC-AUTH-015: SQL Injection attack defense
        $r15 = $this->authController->loginAction([
            'email'    => "' OR '1'='1' --",
            'password' => "' OR '1'='1' --",
        ]);
        $results['TC-AUTH-015'] = ($r15['status'] === 'error' && $r15['code'] === 401);

        return $results;
    }
}
