<?php
declare(strict_types=1);

namespace App\Models;

/**
 * UserProfiles Model
 * Represents the 'user_profiles' database table (1:1 with users)
 */
class UserProfiles
{
    public string $id;
    public string $user_id;
    public ?string $full_name = null;
    public ?string $bio = null;
    public ?string $avatar_url = null;
    public string $updated_at;

    public function getSource(): string
    {
        return 'user_profiles';
    }

    public function initialize(): void
    {
        // Phalcon Relationship mappings
        // $this->belongsTo('user_id', Users::class, 'id', ['alias' => 'user']);
    }

    public function toArray(): array
    {
        return [
            'id'         => $this->id,
            'user_id'    => $this->user_id,
            'full_name'  => $this->full_name,
            'bio'        => $this->bio,
            'avatar_url' => $this->avatar_url,
            'updated_at' => $this->updated_at,
        ];
    }

    /**
     * Find profile by user_id
     */
    public static function findFirstByUserId(\PDO $db, string $userId): ?self
    {
        $stmt = $db->prepare("SELECT * FROM user_profiles WHERE user_id = :user_id LIMIT 1");
        $stmt->execute(['user_id' => $userId]);
        $row = $stmt->fetch();

        if (!$row) {
            return null;
        }

        $profile = new self();
        foreach ($row as $key => $val) {
            $profile->{$key} = $val !== null ? (string) $val : null;
        }
        return $profile;
    }

    /**
     * Insert new profile record
     */
    public function create(\PDO $db): bool
    {
        $this->updated_at = date('Y-m-d H:i:s');

        $stmt = $db->prepare("
            INSERT INTO user_profiles (id, user_id, full_name, bio, avatar_url, updated_at)
            VALUES (:id, :user_id, :full_name, :bio, :avatar_url, :updated_at)
        ");

        return $stmt->execute([
            'id'         => $this->id,
            'user_id'    => $this->user_id,
            'full_name'  => $this->full_name,
            'bio'        => $this->bio,
            'avatar_url' => $this->avatar_url,
            'updated_at' => $this->updated_at,
        ]);
    }

    /**
     * Update existing profile record
     */
    public function update(\PDO $db): bool
    {
        $this->updated_at = date('Y-m-d H:i:s');

        $stmt = $db->prepare("
            UPDATE user_profiles 
            SET full_name = :full_name, bio = :bio, avatar_url = :avatar_url, updated_at = :updated_at
            WHERE id = :id
        ");

        return $stmt->execute([
            'id'         => $this->id,
            'full_name'  => $this->full_name,
            'bio'        => $this->bio,
            'avatar_url' => $this->avatar_url,
            'updated_at' => $this->updated_at,
        ]);
    }
}
