<?php
declare(strict_types=1);

namespace App\Services;

use App\Models\Users;
use App\Models\UserProfiles;
use App\Models\AuthTokens;

/**
 * Domain Service: Authentication & Token Management
 */
class AuthService
{
    private \PDO $db;
    private object $security;
    private int $tokenTtl;

    public function __construct(\PDO $db, object $security, int $tokenTtl = 3600)
    {
        $this->db = $db;
        $this->security = $security;
        $this->tokenTtl = $tokenTtl;
    }

    /**
     * Register a new user
     */
    public function register(array $data): array
    {
        $username = trim($data['username'] ?? '');
        $email = trim($data['email'] ?? '');
        $password = (string) ($data['password'] ?? '');
        $fullName = isset($data['full_name']) ? trim($data['full_name']) : null;

        // 1. Validation: Username
        if ($username === '' || strlen($username) < 3 || strlen($username) > 30) {
            throw new \InvalidArgumentException("Username must be between 3 and 30 characters.", 400);
        }
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $username)) {
            throw new \InvalidArgumentException("Username may only contain letters, numbers, and underscores.", 400);
        }

        // 2. Validation: Email
        if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new \InvalidArgumentException("A valid email address is required.", 400);
        }

        // 3. Validation: Password complexity
        if (strlen($password) < 8) {
            throw new \InvalidArgumentException("Password must be at least 8 characters long.", 400);
        }
        if (!preg_match('/[A-Z]/', $password) || !preg_match('/[0-9]/', $password) || !preg_match('/[\W_]/', $password)) {
            throw new \InvalidArgumentException("Password must include at least one uppercase letter, one number, and one special character.", 400);
        }

        // 4. Duplicate Check
        if (Users::findFirstByEmail($this->db, $email) !== null) {
            throw new \DomainException("Email '{$email}' is already registered.", 409);
        }
        if (Users::findFirstByUsername($this->db, $username) !== null) {
            throw new \DomainException("Username '{$username}' is already taken.", 409);
        }

        // 5. Generate secure salt and hash
        $salt = $this->security->generateSalt();
        $hash = $this->security->hashPassword($password, $salt);
        $userId = 'usr_' . bin2hex(random_bytes(16));

        // 6. Persist User entity
        $user = new Users();
        $user->id = $userId;
        $user->username = $username;
        $user->email = strtolower($email);
        $user->password_hash = $hash;
        $user->password_salt = $salt;
        $user->role = 'user';
        $user->create($this->db);

        // 7. Persist default Profile entity
        $profile = new UserProfiles();
        $profile->id = 'prof_' . bin2hex(random_bytes(16));
        $profile->user_id = $userId;
        $profile->full_name = $fullName;
        $profile->bio = null;
        $profile->avatar_url = null;
        $profile->create($this->db);

        return [
            'id'         => $user->id,
            'username'   => $user->username,
            'email'      => $user->email,
            'full_name'  => $fullName,
            'created_at' => $user->created_at,
        ];
    }

    /**
     * Authenticate user and issue Bearer token
     */
    public function login(array $data): array
    {
        $email = trim($data['email'] ?? '');
        $password = (string) ($data['password'] ?? '');

        if ($email === '' || $password === '') {
            throw new \InvalidArgumentException("Email and password are required.", 400);
        }

        // Look up user by email
        $user = Users::findFirstByEmail($this->db, $email);

        // Security: Prevent User Enumeration - generic error message
        if ($user === null) {
            throw new \DomainException("Invalid email or password.", 401);
        }

        // Verify password hash
        $isValid = $this->security->checkHash($password, $user->password_hash, $user->password_salt);
        if (!$isValid) {
            throw new \DomainException("Invalid email or password.", 401);
        }

        // Generate 64-char token & calculate expiry
        $token = $this->security->generateToken();
        $expiresAt = date('Y-m-d H:i:s', time() + $this->tokenTtl);

        $authToken = new AuthTokens();
        $authToken->token = $token;
        $authToken->user_id = $user->id;
        $authToken->expires_at = $expiresAt;
        $authToken->create($this->db);

        return [
            'token'      => $token,
            'token_type' => 'Bearer',
            'expires_in' => $this->tokenTtl,
            'user'       => $user->toPublicArray(),
        ];
    }

    /**
     * Validate an incoming Bearer token and return active User
     */
    public function validateToken(string $token): Users
    {
        if (empty($token)) {
            throw new \DomainException("Missing, invalid or expired authorization token.", 401);
        }

        $authToken = AuthTokens::findFirstByToken($this->db, $token);
        if ($authToken === null || !$authToken->isValid()) {
            throw new \DomainException("Missing, invalid or expired authorization token.", 401);
        }

        $user = Users::findFirstById($this->db, $authToken->user_id);
        if ($user === null) {
            throw new \DomainException("User associated with session not found.", 401);
        }

        return $user;
    }
}
