<?php
declare(strict_types=1);

namespace App\Controllers;

/**
 * BaseController: Shared envelope formatting and HTTP helpers
 */
abstract class BaseController
{
    /**
     * Send standard success JSON envelope
     */
    protected function sendSuccess(mixed $data = null, string $message = 'Operation successful', int $code = 200): array
    {
        http_response_code($code);
        return [
            'status'  => 'success',
            'code'    => $code,
            'message' => $message,
            'data'    => $data,
        ];
    }

    /**
     * Send standard error JSON envelope
     */
    protected function sendError(string $message, int $code = 400, mixed $detail = null): array
    {
        http_response_code($code);
        return [
            'status'  => 'error',
            'code'    => $code,
            'message' => $message,
            'error'   => $detail !== null 
                ? (is_array($detail) ? $detail : ['detail' => (string) $detail]) 
                : ['detail' => $message],
        ];
    }

    /**
     * Extract Bearer token from HTTP Authorization header
     */
    protected function extractBearerToken(?string $header): ?string
    {
        if (empty($header)) {
            return null;
        }

        if (preg_match('/Bearer\s+([a-fA-F0-9]{64})/i', $header, $matches)) {
            return $matches[1];
        }

        // Also permit non-strict prefix for malformed token handling in tests
        if (str_starts_with($header, 'Bearer ')) {
            return trim(substr($header, 7));
        }

        return null;
    }
}
