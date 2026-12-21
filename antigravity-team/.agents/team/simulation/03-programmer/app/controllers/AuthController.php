<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Services\AuthService;

/**
 * AuthController: Handles user registration and authentication
 */
class AuthController extends BaseController
{
    private AuthService $authService;

    public function __construct(AuthService $authService)
    {
        $this->authService = $authService;
    }

    /**
     * Action: POST /api/v1/auth/register
     */
    public function registerAction(array $payload): array
    {
        try {
            $user = $this->authService->register($payload);
            return $this->sendSuccess($user, 'User registered successfully', 201);
        } catch (\InvalidArgumentException $e) {
            return $this->sendError($e->getMessage(), 400);
        } catch (\DomainException $e) {
            $code = $e->getCode() >= 400 && $e->getCode() < 500 ? $e->getCode() : 409;
            return $this->sendError($e->getMessage(), $code);
        } catch (\Throwable $e) {
            return $this->sendError('Internal server error: ' . $e->getMessage(), 500);
        }
    }

    /**
     * Action: POST /api/v1/auth/login
     */
    public function loginAction(array $payload): array
    {
        try {
            $session = $this->authService->login($payload);
            return $this->sendSuccess($session, 'Authentication successful', 200);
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
