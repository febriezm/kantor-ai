<?php
declare(strict_types=1);

namespace Tests\Unit;

use App\Services\AuthService;
use App\Services\UserService;

/**
 * Unit Test Suite for UserService & Profiles
 */
class UserTest
{
    private \PDO $db;
    private AuthService $authService;
    private UserService $userService;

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

        $this->authService = new AuthService($this->db, $security, 3600);
        $this->userService = new UserService($this->db);
    }

    public function testProfileRetrievalAndBioValidation(): void
    {
        $user = $this->authService->register([
            'username'  => 'profileuser',
            'email'     => 'profile@example.com',
            'password'  => 'Password123!',
            'full_name' => 'Profile User',
        ]);

        $profile = $this->userService->getProfile($user['id']);
        assert($profile['username'] === 'profileuser', 'Username matches');
        assert($profile['full_name'] === 'Profile User', 'Full name matches');
        assert($profile['bio'] === null, 'Bio initially null');
    }

    public function testBioExceeding500CharsThrowsException(): void
    {
        $user = $this->authService->register([
            'username'  => 'biouser',
            'email'     => 'bio@example.com',
            'password'  => 'Password123!',
        ]);

        $longBio = str_repeat('a', 501);
        $caught = false;
        try {
            $this->userService->updateProfile($user['id'], ['bio' => $longBio]);
        } catch (\InvalidArgumentException $e) {
            $caught = true;
            assert($e->getCode() === 400, 'Status code must be 400');
        }
        assert($caught, 'Bio > 500 characters must throw InvalidArgumentException');
    }

    public function testInvalidAvatarUrlThrowsException(): void
    {
        $user = $this->authService->register([
            'username'  => 'avataruser',
            'email'     => 'avatar@example.com',
            'password'  => 'Password123!',
        ]);

        $caught = false;
        try {
            $this->userService->updateProfile($user['id'], ['avatar_url' => 'not-a-valid-url']);
        } catch (\InvalidArgumentException $e) {
            $caught = true;
            assert($e->getCode() === 400, 'Status code must be 400');
        }
        assert($caught, 'Invalid avatar URL must throw InvalidArgumentException');
    }

    public function testUpdateFullNameAndBioSucceeds(): void
    {
        $user = $this->authService->register([
            'username'  => 'updateuser',
            'email'     => 'update@example.com',
            'password'  => 'Password123!',
        ]);

        $updated = $this->userService->updateProfile($user['id'], [
            'full_name'  => 'Johnathon Updated',
            'bio'        => 'Lead Developer',
            'avatar_url' => 'https://example.com/avatar.png',
        ]);

        assert($updated['full_name'] === 'Johnathon Updated');
        assert($updated['bio'] === 'Lead Developer');
        assert($updated['avatar_url'] === 'https://example.com/avatar.png');
    }
}
