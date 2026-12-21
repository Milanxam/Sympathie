# Store submission notes

The web game is unchanged in layout, colors, and existing API calls. Native
apps are the same web build wrapped with Capacitor.

## URLs reviewers will open

- Privacy: https://sympathie.vercel.app/privacy.html
- Support: https://sympathie.vercel.app/support.html
- Account deletion: https://sympathie.vercel.app/delete-account.html
- Playable web app: https://sympathie.vercel.app/

Deploy the frontend and the Go server before submitting. Account deletion
needs `POST /auth/delete` on the live server.

## What the stores check

- Privacy policy URL and support URL
- In-app account deletion, because the app offers email accounts
- Photo library / camera purpose strings
- HTTPS only
- No unused dangerous permissions
- Accessibility: labels, skip link, keyboard ranking, zoom allowed
- Encryption export: the iOS build sets `ITSAppUsesNonExemptEncryption` to false

## Build

```bash
cd web
npm install
npm run build:native
npx cap sync
node ../scripts/patch-native.mjs
```

Android App Bundle (needs Android SDK / Android Studio):

```bash
cd web/android
./gradlew bundleRelease
```

iOS archive needs a Mac with Xcode, an Apple Developer team, and signing.
This Windows machine can generate the iOS project but cannot produce an IPA.

## Suggested listing

- Name: Sympathie
- Category: Games / Party
- Age: 12+ (user-chosen photos stay inside a room; no public feed)
- Data collected: email (optional account), photos the user uploads, display name in a room
- Tracking: none

## Data safety answers (Play)

- Collected: email, photos, name in a game
- Shared: photos are shown to other players in the same room
- Encrypted in transit: yes
- Users can request deletion: yes, in the app
- Sold: no

Do not submit until the privacy pages and `/auth/delete` are live on production.
Account deletion must also cancel a Premium subscription on the live server.
