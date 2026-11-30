# WarungMate

WarungMate is a business workspace for Indonesian shop owners. It combines a business dashboard, inventory and stock movement tracking, sales recording, profit estimates, AI business advice, and AI-generated weekly reports that can be saved as PDF.

## Start the app

```powershell
cd frontend
npm install
npm run dev
```

Without Firebase credentials, the app opens in demo mode with sample data saved in this browser's local storage.

## Connect Firebase

1. Create a Firebase project and register a Web app.
2. Enable **Authentication → Email/Password** and create a **Cloud Firestore** database.
3. Create a score-based reCAPTCHA Enterprise web key in Google Cloud Console for the app's web domain, then register **WarungMate Web** in **Security → App Check** with that key.
4. Copy `frontend/.env.example` to `frontend/.env.local`, then fill in the Web app's `apiKey`, `authDomain`, `projectId`, and `appId` values, plus `VITE_FIREBASE_APPCHECK_SITE_KEY`.
5. Enable **AI Services → AI Logic** and choose the Gemini Developer API provider in the Firebase console. Firebase enforces App Check for AI Logic; the local debug token printed in the browser console must be registered under **Security → App Check → Apps → Manage debug tokens**. Do not commit or share that token.
6. Publish this repository's `firestore.rules` to the Firebase project.
7. Restart the Vite development server. Create an account from the WarungMate sign-in page.

Business data is stored in a user-scoped Firestore document and kept in local storage for quick loading. The Firestore rules restrict each account to its own business document.

## Currency

WarungMate stores and displays business prices in USD. Existing data without a currency marker is converted from IDR once using Bank Indonesia's USD/IDR transaction-rate midpoint for November 30, 2026 (IDR 18,375.005 per USD), then rounded to cents. The migration covers product prices and historical transaction amounts in both local storage and Firestore.

## Hybrid AI proof of concept

The Asisten AI page and Laporan page use Firebase AI Logic for business recommendations and weekly reports. The app offers three inference modes: hybrid (prefer on-device and fall back to cloud), on-device only, and cloud only. It displays the inference source returned by the model so the selected mode is not presented as proof of where a response ran. Firebase, App Check, and AI Logic must be configured before an AI request can run. In development, the app enables App Check's debug mode; register the printed debug token in Firebase Console and keep it private.

On-device web inference requires a supported Chrome desktop with the built-in Prompt API available. The first model download needs an unmetered internet connection and sufficient free space on the drive that holds the Chrome profile (about 22 GB); hardware eligibility also applies. The model can take several minutes to download the first time. On-device mode uses supported single-turn text requests; cloud-only mode provides a direct comparison path.

## Deploy a web demo

Firebase Hosting is configured to serve the built app and route client-side pages such as `/assistant` and `/reports` correctly.

```powershell
npm --prefix frontend run build
firebase deploy --only hosting
```

Before deploying, make sure the Firebase project is selected with `firebase use warungmate` and production Firebase settings are supplied through the Hosting build environment. Never deploy `.env.local` or a debug App Check token.

## Main stack

- React + TypeScript + Vite
- Tailwind CSS 4, with shadcn/ui configuration
- Firebase Authentication, Cloud Firestore, and Firebase AI Logic
- React Router, Framer Motion, Recharts, and Lucide React

The `backend` folder is intentionally not used yet: Firebase provides the auth, database, and AI service for this web MVP.
