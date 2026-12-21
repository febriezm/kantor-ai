<?php
declare(strict_types=1);

namespace App\Models;

/**
 * Users Model
 * Represents the 'users' database table
 */
class Users
{
    public string $id;
    public string $username;
    public string $email;
    public string $password_hash;
    public string $password_salt;
    public string $role = 'user';
    public string $created_at;
    public string $updated_at;

    public function getSource(): string
    {
        return 'users';
    }

    public function initialize(): void
    {
        // Phalcon Relationship mappings
        // $this->hasOne('id', UserProfiles::class, 'user_id', ['alias' => 'profile']);
        // $this->hasMany('id', AuthTokens::class, 'user_id', ['alias' => 'tokens']);
    }

    /**
     * Mask sensitive fields before converting to public array
     */
    public function toPublicArray(): array
    {
        return [
            'id'         => $this->id,
            'username'   => $this->username,
            'email'      => $this->email,
            'role'       => $this->role,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }

    /**
     * Find a user by email using parameterized query
     */
    public static function findFirstByEmail(\PDO $db, string $email): ?self
    {
        $stmt = $db->prepare("SELECT * FROM users WHERE LOWER(email) = LOWER(:email) LIMIT 1");
        $stmt->execute(['email' => $email]);
        $row = $stmt->fetch();

        if (!$row) {
            return null;
        }

        $user = new self();
        foreach ($row as $key => $val) {
            $user->{$key} = (string) $val;
        }
        return $user;
    }

    /**
     * Find a user by username using parameterized query
     */
    public static function findFirstByUsername(\PDO $db, string $username): ?self
    {
        $stmt = $db->prepare("SELECT * FROM users WHERE LOWER(username) = LOWER(:username) LIMIT 1");
        $stmt->execute(['username' => $username]);
        $row = $stmt->fetch();

        if (!$row) {
            return null;
        }

        $user = new self();
        foreach ($row as $key => $val) {
            $user->{$key} = (string) $val;
        }
        return $user;
    }

    /**
     * Find user by primary key ID
     */
    public static function findFirstById(\PDO $db, string $id): ?self
    {
        $stmt = $db->prepare("SELECT * FROM users WHERE id = :id LIMIT 1");
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch();

        if (!$row) {
            return null;
        }

        $user = new self();
        foreach ($row as $key => $val) {
            $user->{$key} = (string) $val;
        }
        return $user;
    }

    /**
     * Insert new user record
     */
    public function create(\PDO $db): bool
    {
        $now = date('Y-m-d H:i:s');
        $this->created_at = $now;
        $this->updated_at = $now;

        $stmt = $db->prepare("
            INSERT INTO users (id, username, email, password_hash, password_salt, role, created_at, updated_at)
            VALUES (:id, :username, :email, :password_hash, :password_salt, :role, :created_at, :updated_at)
        ");

        return $stmt->execute([
            'id'            => $this->id,
            'username'      => $this->username,
            'email'         => $this->email,
            'password_hash' => $this->password_hash,
            'password_salt' => $this->password_salt,
            'role'          => $this->role,
            'created_at'    => $this->created_at,
            'updated_at'    => $this->updated_at,
        ]);
    }
}
