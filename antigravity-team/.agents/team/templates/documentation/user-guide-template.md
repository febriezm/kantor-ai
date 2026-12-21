# User Guide / Manual Guide Template

# Manual Guide: [Feature / Module Name]

- **Document Version**: 1.0.0
- **Author**: [Technical Writer]
- **Target Audience**: [ End-User | Business Operator | System Administrator ]
- **Prerequisite Gate**: PM Manual UAT Sign-Off (Scenario B)
- **Last Updated**: YYYY-MM-DD

---

## 1. Overview & Business Purpose
*Describe what this feature enables users to do, what problem it solves, and when users should use it.*

Example:
> The User Profile Management module allows authenticated users to review their personal account details, update display preferences, and securely modify their account credentials.

---

## 2. Prerequisites & Access Requirements
Before proceeding with this guide, ensure that:
- [ ] You have an active, verified account in the system.
- [ ] You are using a supported modern web browser (Chrome 110+, Firefox 110+, Safari 16+, Edge 110+).
- [ ] You have successfully logged in and can access the user portal at `http://portal.aurora.local`.
- [ ] [If Administrator]: Your user account is assigned the `Admin` or `Manager` role.

---

## 3. Step-by-Step Instructions

### Step 1: Navigating to the Feature Screen
1. Open your web browser and navigate to the application dashboard.
2. In the top navigation bar, click on your profile icon located at the upper-right corner.
3. Select **Account Settings** from the dropdown menu.
4. *Expected Result*: The Profile Overview page will render displaying your current registered details.

### Step 2: Modifying Account Information
1. On the **Profile Information** card, click the **Edit Profile** button.
2. Update the desired fields according to the criteria below:

| Field Label | Description | Allowed Format / Constraints |
| :--- | :--- | :--- |
| **Full Name** | Your display and legal name | 2–100 characters, letters and spaces |
| **Email Address** | Primary communication email | Must be a valid email format |
| **Phone Number** | Optional contact number | International format (e.g. `+628123456789`) |

3. Click the blue **Save Changes** button.
4. *Expected Result*: A green toast notification stating *"Profile updated successfully"* appears, and updated details reflect immediately on the screen.

---

## 4. Administrative Controls (For Administrators Only)
*Describe controls accessible only to elevated roles.*

1. **User Status Management**: Administrators can suspend or reactivate users via the **Admin Console -> User Directory**.
2. **Session Revocation**: Click **Revoke All Active Sessions** to force token invalidation for a compromised account.
3. **Audit Trail Review**: Navigate to **Audit Logs** to inspect timestamped records of profile changes.

---

## 5. Troubleshooting & Frequently Asked Questions (FAQ)

### Q1: Why do I receive an "Invalid Credentials" error when attempting to log in?
- **Cause**: The password or email entered does not match system records, or caps-lock is enabled.
- **Resolution**: Verify that caps-lock is off. If the password has been forgotten, click **Forgot Password?** on the login screen to initiate a reset link.

### Q2: Why does the system display "Email already registered" when saving?
- **Cause**: Another existing account in the database is already using that email address.
- **Resolution**: Each account requires a unique email. Provide an alternative email address or contact support if you believe this is an error.

### Q3: What should I do if the page displays an error icon and fails to save?
- **Cause**: Network interruption or session timeout.
- **Resolution**: Refresh the page, verify your internet connection, and re-enter your updates. If the issue persists, capture the reference ID shown on screen and submit a ticket to the IT Helpdesk.
