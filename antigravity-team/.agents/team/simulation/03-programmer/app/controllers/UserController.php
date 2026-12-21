<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Services\AuthService;
use App\Services\UserService;

/**
 * UserController: Handles authenticated profile retrieval and updates
 */
class UserController extends BaseController
{
    private AuthService $authService;
    private UserService $userService;

    public function __construct(AuthService $authService, UserService $userService)
    {
        $this->authService = $authService;
        $this->userService = $userService;
    }

    /**
     * Action: GET /api/v1/user/profile
     */
    public function getProfileAction(?string $authHeader): array
    {
        $token = $this->extractBearerToken($authHeader);
        if ($token === null) {
            return $this->sendError('Missing, invalid or expired authorization token.', 401);
        }

        try {
            $user = $this->authService->validateToken($token);
            $profile = $this->userService->getProfile($user->id);
            return $this->sendSuccess($profile, 'Profile retrieved successfully', 200);
        } catch (\DomainException $e) {
            return $this->sendError($e->getMessage(), 401);
        } catch (\Throwable $e) {
            return $this->sendError('Internal server error: ' . $e->getMessage(), 500);
        }
    }

    /**
     * Action: PUT /api/v1/user/profile
     */
    public function updateProfileAction(?string $authHeader, array $payload): array
    {
        $token = $this->extractBearerToken($authHeader);
        if ($token === null) {
            return $this->sendError('Missing, invalid or expired authorization token.', 401);
        }

        try {
            $user = $this->authService->validateToken($token);
            $profile = $this->userService->updateProfile($user->id, $payload);
            return $this->sendSuccess($profile, 'Profile updated successfully', 200);
        } catch (\InvalidArgumentException $e) {
            return $this->sendError($e->getMessage(), 400);
        } catch (\DomainException $e) {
            $code = $e->getCode() >= 400 && $e->getCode() < 500 ? $e->getCode() : 401;
            return $this->sendError($e->getMessage(), $code);
        } catch (\Throwable $e) {
            return $this->sendError('Internal server error: ' . $e->getMessage(), 500);
        }
    }
}
