<?php
declare(strict_types=1);

namespace App\Services;

use App\Models\Users;
use App\Models\UserProfiles;

/**
 * Domain Service: User Profile Management
 */
class UserService
{
    private \PDO $db;

    public function __construct(\PDO $db)
    {
        $this->db = $db;
    }

    /**
     * Get user profile by user ID
     */
    public function getProfile(string $userId): array
    {
        $user = Users::findFirstById($this->db, $userId);
        if ($user === null) {
            throw new \DomainException("User not found.", 404);
        }

        $profile = UserProfiles::findFirstByUserId($this->db, $userId);

        return [
            'id'         => $user->id,
            'username'   => $user->username,
            'email'      => $user->email,
            'full_name'  => $profile ? $profile->full_name : null,
            'bio'        => $profile ? $profile->bio : null,
            'avatar_url' => $profile ? $profile->avatar_url : null,
            'role'       => $user->role,
            'created_at' => $user->created_at,
            'updated_at' => $profile ? $profile->updated_at : $user->updated_at,
        ];
    }

    /**
     * Update user profile
     */
    public function updateProfile(string $userId, array $data): array
    {
        $user = Users::findFirstById($this->db, $userId);
        if ($user === null) {
            throw new \DomainException("User not found.", 404);
        }

        $profile = UserProfiles::findFirstByUserId($this->db, $userId);
        if ($profile === null) {
            // Lazy initialize if not yet exists
            $profile = new UserProfiles();
            $profile->id = 'prof_' . bin2hex(random_bytes(16));
            $profile->user_id = $userId;
            $profile->create($this->db);
        }

        // 1. Validation: Full Name
        if (isset($data['full_name'])) {
            $fullName = trim((string) $data['full_name']);
            if (strlen($fullName) > 100) {
                throw new \InvalidArgumentException("Full name must not exceed 100 characters.", 400);
            }
            $profile->full_name = $fullName !== '' ? $fullName : null;
        }

        // 2. Validation: Bio
        if (isset($data['bio'])) {
            $bio = (string) $data['bio'];
            if (mb_strlen($bio) > 500) {
                throw new \InvalidArgumentException("Biography must not exceed 500 characters.", 400);
            }
            $profile->bio = trim($bio) !== '' ? trim($bio) : null;
        }

        // 3. Validation: Avatar URL
        if (isset($data['avatar_url'])) {
            $avatarUrl = trim((string) $data['avatar_url']);
            if ($avatarUrl !== '' && !filter_var($avatarUrl, FILTER_VALIDATE_URL)) {
                throw new \InvalidArgumentException("Avatar URL must be a valid URL.", 400);
            }
            $profile->avatar_url = $avatarUrl !== '' ? $avatarUrl : null;
        }

        $profile->update($this->db);

        return $this->getProfile($userId);
    }
}
