# Google Calendar Integration Setup — Samadhan Setu Staff Portal

## 1. Create a Google Cloud Project & Enable Calendar API

1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Click **Select a project → New Project**, name it `SamadhanSetu-Staff-Calendar`, and click **Create**.
3. Go to **APIs & Services → Library**, search for **Google Calendar API**, and click **Enable**.

## 2. Configure the OAuth Consent Screen

1. Go to **APIs & Services → OAuth consent screen**.
2. Choose **External** (or **Internal** if using Google Workspace for your municipality) and click **Create**.
3. Fill in:
   - **App name:** `Samadhan Setu Staff Portal`
   - **User support email:** your official admin email
   - **Developer contact information:** your admin email
4. Under **Scopes**, add the minimum required scopes:
   - `https://www.googleapis.com/auth/calendar.events`
   - `https://www.googleapis.com/auth/userinfo.email`
5. If in **Testing** publishing status, add staff Google accounts under **Test users** (or click **Publish App** for production).

## 3. Create OAuth 2.0 Web Credentials

1. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
2. Select **Application type: Web application**.
3. Add **Authorized redirect URIs**:
   - **Local Development:** `http://localhost:3000/api/google-calendar/callback`
   - **Production (Railway):** `https://samadhansetu-sggs-production.up.railway.app/api/google-calendar/callback`
4. Copy the generated **Client ID** and **Client Secret**.

## 4. Configure Environment Variables

Add the following variables to `.env.local` (local) and Railway Variables (production):

```env
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_REDIRECT_URI=https://samadhansetu-sggs-production.up.railway.app/api/google-calendar/callback
GOOGLE_CALENDAR_SCOPES="https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email"
TOKEN_ENCRYPTION_KEY=generate-a-strong-32-byte-random-secret
```

> **Security Note:** Refresh tokens are encrypted with AES-256-GCM using `TOKEN_ENCRYPTION_KEY` before storage in `google_calendar_connections`. Tokens are never returned in API responses or stored in `localStorage`.

## 5. How Staff Connect Google Calendar

1. Log in to the Staff Portal (`/field-staff`).
2. In the **Google Calendar & Mobile Reminders** card on the Dashboard or **Task Calendar** tab, click **Connect Google Calendar**.
3. Sign in with your Google account and grant Calendar event permissions.
4. Once redirected back, assigned tasks automatically create/update events in your primary Google Calendar with reminders at **1 day**, **1 hour**, and **10 minutes** before the scheduled time.

## 6. Mobile Phone Notifications (Android & iPhone)

To receive push reminders on your phone:
1. Install and open the **Google Calendar** app on Android or iPhone.
2. Sign in with the **exact same Google account** connected in the Staff Portal.
3. Open **Settings → General / Notifications** in the Google Calendar app and enable event notifications.
4. In your phone's OS **Settings → Apps → Calendar → Notifications**, ensure notifications and background sync are allowed.
5. Tap any task notification to open the **Open task in portal** link (`/field-staff/tasks/[taskId]`), update progress, attach proof photos, and submit for officer review.
