<?php
declare(strict_types=1);

namespace App\Models;

/**
 * AuthTokens Model
 * Represents active bearer authentication sessions in 'auth_tokens' table
 */
class AuthTokens
{
    public string $token;
    public string $user_id;
    public string $expires_at;
    public string $created_at;

    public function getSource(): string
    {
        return 'auth_tokens';
    }

    public function initialize(): void
    {
        // Phalcon Relationship mappings
        // $this->belongsTo('user_id', Users::class, 'id', ['alias' => 'user']);
    }

    /**
     * Check if token is still valid (not expired)
     */
    public function isValid(): bool
    {
        $now = time();
        $expireTime = strtotime($this->expires_at);
        return $expireTime !== false && $expireTime > $now;
    }

    /**
     * Find token by token string
     */
    public static function findFirstByToken(\PDO $db, string $token): ?self
    {
        $stmt = $db->prepare("SELECT * FROM auth_tokens WHERE token = :token LIMIT 1");
        $stmt->execute(['token' => $token]);
        $row = $stmt->fetch();

        if (!$row) {
            return null;
        }

        $authToken = new self();
        foreach ($row as $key => $val) {
            $authToken->{$key} = (string) $val;
        }
        return $authToken;
    }

    /**
     * Create new auth token session
     */
    public function create(\PDO $db): bool
    {
        $this->created_at = date('Y-m-d H:i:s');

        $stmt = $db->prepare("
            INSERT INTO auth_tokens (token, user_id, expires_at, created_at)
            VALUES (:token, :user_id, :expires_at, :created_at)
        ");

        return $stmt->execute([
            'token'      => $this->token,
            'user_id'    => $this->user_id,
            'expires_at' => $this->expires_at,
            'created_at' => $this->created_at,
        ]);
    }

    /**
     * Revoke / delete a token
     */
    public static function revoke(\PDO $db, string $token): bool
    {
        $stmt = $db->prepare("DELETE FROM auth_tokens WHERE token = :token");
        return $stmt->execute(['token' => $token]);
    }
}
