# API Reference Template

# API Reference: [Endpoint Action Name]

`[HTTP_METHOD] /api/v1/[resource-path]`

> **Routing Standard**: All resource paths and URL segments must use kebab-case (e.g. `/setting/profile-aplikasi`, `/master/data-barang`). Underscores (`_`) are strictly prohibited.

*Provide a clear 1-2 sentence description of what the endpoint does, required privileges, and side effects.*

Example:
> Registers a new user account, creates an active identity record in the database, and returns the newly generated user profile.

---

## 1. Authentication & Security
- **Authentication**: [ None (Public) | Bearer JWT Token | API Key ]
- **Authorization Scope**: [ `user` | `admin` | `system` ]
- **Rate Limit**: [ E.g., 60 requests per minute per IP ]

---

## 2. Request Headers

| Header | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `Content-Type` | string | **Yes** | `application/json` | Format of the request body |
| `Accept` | string | **Yes** | `application/json` | Expected format of the response |
| `Authorization` | string | Conditional | — | `Bearer <jwt_token>` (required for authenticated routes) |

---

## 3. URL Parameters / Query Parameters

| Parameter | Type | In | Required | Description | Example |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `id` | integer | path | Yes | Unique numerical user ID | `42` |
| `include_profile`| boolean | query | No | Include expanded profile object | `true` |

---

## 4. Request Body Schema

| Field | Type | Required | Constraints | Description |
| :--- | :--- | :---: | :--- | :--- |
| `email` | string | **Yes** | Valid RFC 5322 email format; max 255 chars | User's unique login email |
| `password` | string | **Yes** | Min 8 chars, at least 1 uppercase, 1 digit, 1 special char | Plaintext account password |
| `full_name` | string | **Yes** | 2 to 100 characters; UTF-8 | Full legal or display name |
| `phone_number` | string | No | E.164 phone format (e.g. `+628123456789`) | Contact telephone number |

### Request Body Example
```json
{
  "email": "jane.doe@example.com",
  "password": "SecurePassword123!",
  "full_name": "Jane Doe",
  "phone_number": "+628123456789"
}
```

---

## 5. Code Invocation Examples

### 5.1 cURL
```bash
curl -X POST http://localhost:8000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -d '{
    "email": "jane.doe@example.com",
    "password": "SecurePassword123!",
    "full_name": "Jane Doe"
  }'
```

### 5.2 PHP (Guzzle HTTP Client)
```php
<?php

declare(strict_types=1);

use GuzzleHttp\Client;
use GuzzleHttp\Exception\ClientException;

$client = new Client(['base_uri' => 'http://localhost:8000']);

try {
    $response = $client->post('/api/v1/auth/register', [
        'json' => [
            'email'     => 'jane.doe@example.com',
            'password'  => 'SecurePassword123!',
            'full_name' => 'Jane Doe',
        ],
        'headers' => [
            'Accept' => 'application/json',
        ],
    ]);

    $data = json_decode((string) $response->getBody(), true);
    print_r($data);
} catch (ClientException $e) {
    $errorBody = json_decode((string) $e->getResponse()->getBody(), true);
    echo "Error [{$e->getCode()}]: " . $errorBody['error']['message'];
}
```

---

## 6. Response Codes & Payloads

### 6.1 HTTP 201 Created (Success)
Returned when the user account is created successfully.

```json
{
  "success": true,
  "data": {
    "id": 104,
    "email": "jane.doe@example.com",
    "full_name": "Jane Doe",
    "role": "user",
    "is_active": 1,
    "created_at": "2026-11-05T08:00:00Z"
  }
}
```

### 6.2 HTTP 422 Unprocessable Entity (Validation Error)
Returned when input payload fails validation rules.

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Validation failed for provided fields.",
    "details": [
      {
        "field": "email",
        "message": "Email must be a valid email address."
      },
      {
        "field": "password",
        "message": "Password must contain at least 8 characters."
      }
    ]
  }
}
```

### 6.3 HTTP 409 Conflict (Duplicate Resource)
Returned when the email address is already registered.

```json
{
  "success": false,
  "error": {
    "code": "EMAIL_ALREADY_EXISTS",
    "message": "The specified email address is already registered in the system."
  }
}
```
