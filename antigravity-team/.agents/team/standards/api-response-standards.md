# Engineering Standards: API & AJAX Unified Response Standards (Bahasa Indonesia User Notifications)

## 1. Overview and Core Philosophy
This standard establishes non-negotiable conventions for all API endpoints and asynchronous AJAX responses across the **Aurora Management Dashboard** ecosystem.

The fundamental goals are:
- **Universal Predictability**: Every client (browser AJAX, mobile, or external integration) receives a uniform JSON response structure.
- **Bahasa Indonesia User-Facing Messages & Alerts**: Sesuai instruksi baku PM, seluruh pesan operasional, notifikasi alert, tooltip validasi, dan deskripsi status yang dilihat pengguna (`message`) wajib menggunakan **Bahasa Indonesia Baku**. Kunci teknis JSON (`success`, `error`, `message`, `data`, `errors`) tetap mempertahankan standar bahasa Inggris.
- **Semantic HTTP Status Codes**: Responses must use proper RFC 7231 / RFC 9110 HTTP status codes, never masking errors behind an arbitrary HTTP 200.
- **Zero Raw Output**: Returning raw integers (`echo 1;`, `echo 0;`) or unformatted text strings is **strictly prohibited**.
- **Dual-Field Compatibility**: Responses provide both `success` (boolean) and `error` (integer 0/1) to guarantee 100% backward compatibility with legacy DataTables and AJAX scripts.

---

## 2. Universal Response Envelope Schema

Every response returned by a Controller must adhere to the following JSON structure:

### 2.1 Success Response (`success: true`, `error: 0`)
```json
{
  "success": true,
  "error": 0,
  "message": "Data berhasil disimpan.",
  "data": {
    "id": 42,
    "kodeBarang": "BRG-001",
    "namaBarang": "Pipa HDPE 2 Inch"
  },
  "lastId": 42
}
```

- `success` *(boolean, mandatory)*: `true`.
- `error` *(integer, mandatory)*: `0` (for legacy script compatibility).
- `message` *(string, mandatory)*: Ringkasan informatif tindakan yang berhasil dalam Bahasa Indonesia.
- `data` *(mixed: object|array|null, optional)*: Payload result returned to the client.
- `lastId` *(integer|string|null, optional)*: Primary key identifier of the created/modified record.

### 2.2 Error / Failure Response (`success: false`, `error: 1`)
```json
{
  "success": false,
  "error": 1,
  "message": "Validasi gagal. Silakan periksa kembali isian formulir Anda.",
  "errors": {
    "kodeBarang": ["Kode barang sudah digunakan oleh data lain."],
    "harga": ["Harga harus berupa angka yang valid."]
  }
}
```

- `success` *(boolean, mandatory)*: `false`.
- `error` *(integer, mandatory)*: `1` (for legacy script compatibility).
- `message` *(string, mandatory)*: English summary of why the request failed.
- `errors` *(object|array, optional)*: Granular field-level validation errors mapped by field name.

---

## 3. Standard HTTP Status Codes & English Messages

Controllers must pair appropriate HTTP status codes with semantic English messages:

| HTTP Code | Constant / Meaning | Standard Message Pattern | Typical Scenario |
| :--- | :--- | :--- | :--- |
| **200 OK** | Success | `"Data retrieved successfully."`<br>`"Record updated successfully."`<br>`"Record deleted successfully."`<br>`"Status updated successfully."` | General success (Read, Update, Delete, Toggle Status, Batch operations). |
| **201 Created** | Created | `"Record created successfully."` | Successful resource creation via `POST`. |
| **400 Bad Request** | Client Error | `"Bad request. Missing required parameters."`<br>`"Duplicate entry detected."` | Malformed request or business logic guard failure. |
| **401 Unauthorized** | Unauthenticated | `"Unauthorized. Please log in to continue."` | User session missing, expired, or invalid. |
| **403 Forbidden** | Access Denied | `"Forbidden. You do not have permission to perform this action."` | User lacks specific RBAC privilege (`is_can_insert`, `is_can_update`, `is_can_delete`). |
| **404 Not Found** | Missing Resource | `"Resource not found."` | Requested record ID does not exist in database. |
| **405 Method Not Allowed** | Wrong Verb | `"Method not allowed."` | Accessing a `POST` route with `GET`. |
| **422 Unprocessable** | Validation Failure | `"Validation failed. Please verify your input."` | Form or DTO field validation rules failed. |
| **500 Internal Error** | Server Error | `"An unexpected error occurred. Please contact administrator."` | Uncaught DB or system exception (*Zero stack trace leak*). |

---

## 4. Helper Implementation (`app/helpers/response_helper.php`)

All controllers must use the centralized response helpers:

```php
declare(strict_types=1);

if (!function_exists('json_response')) {
    function json_response(array $payload, int $status = 200)
    {
        $response = \Phalcon\Di\Di::getDefault()->getShared('response');
        $response->setStatusCode($status);
        $response->setContentType('application/json', 'UTF-8');

        return $response->setJsonContent($payload);
    }
}

if (!function_exists('json_success')) {
    function json_success(string $message = 'Action completed successfully.', $data = null, array $extra = [])
    {
        $payload = [
            'success' => true,
            'error'   => 0,
            'message' => $message,
        ];

        if ($data !== null) {
            $payload['data'] = $data;
        }

        return json_response($payload + $extra, 200);
    }
}

if (!function_exists('json_error')) {
    function json_error(string $message = 'An error occurred.', int $status = 400, array $extra = [])
    {
        return json_response([
            'success' => false,
            'error'   => 1,
            'message' => $message,
        ] + $extra, $status);
    }
}
```

---

## 5. Controller Implementation Patterns

### 5.1 Standard CRUD Operations
```php
// Creating record
if ($model->save()) {
    $this->db->commit();
    return json_success('Record created successfully.', $model->toArray(), ['lastId' => $model->id]);
}

// Updating record
if ($model->save()) {
    $this->db->commit();
    return json_success('Record updated successfully.', null, ['lastId' => $id]);
}

// Deleting record
if ($model->delete()) {
    $this->db->commit();
    return json_success('Record deleted successfully.', null, ['lastId' => $id]);
}

// Validation failure
if ($validationErrors !== null) {
    return json_error('Validation failed. Please verify your input.', 422, [
        'errors' => $validationErrors,
    ]);
}

// Not found
if (!$record) {
    return json_error('Record not found.', 404);
}
```

### 5.2 Interactive Toggle Status Operations
```php
// Updating status
$statusLabel = ($status === 1) ? 'activated' : 'deactivated';
return json_success("Status successfully {$statusLabel}.", [
    'id'     => $id,
    'status' => $status,
]);
```

### 5.3 Batch Operations
```php
// Batch permission update
return json_success('Batch permissions updated successfully.', [
    'roleId'     => $roleId,
    'totalMenus' => count($menuIds),
]);
```

---

## 6. Frontend JavaScript Consumption Standards

In all `.js` files, AJAX response callbacks must inspect both `res.success` and `res.error` for maximum robustness:

```javascript
$.ajax({
    type: "POST",
    url: defaultUrl + "saveData",
    data: formData,
    dataType: "JSON",
    success: function (response) {
        if (response.success || response.error === 0) {
            notyf.success(response.message || "Operation completed successfully.");
            refreshData();
            manageModal.modal("hide");
        } else {
            notyf.error(response.message || "Operation failed.");
        }
    },
    error: function (xhr) {
        let errorMsg = "An unexpected error occurred.";
        if (xhr.responseJSON && xhr.responseJSON.message) {
            errorMsg = xhr.responseJSON.message;
        }
        notyf.error(errorMsg);
    }
});
```

---

## 7. Migration Checklist for Legacy Modules
When refactoring or authoring modules:
- [ ] Replace all `echo 1;` with `return json_success('Access permission updated successfully.');`
- [ ] Replace all `echo 0;` with `return json_error('Failed to update access permission.', 400);`
- [ ] Ensure all JSON responses set `Content-Type: application/json`.
- [ ] Ensure all messages use clear, professional English.
- [ ] Retain both `success: true/false` and `error: 0/1` in the envelope for zero frontend regression.
