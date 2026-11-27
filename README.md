# SplitEasy — Splitwise-style expense splitting for Android & iOS

One React Native (Expo SDK 58) codebase → Play Store + App Store apps.
**Your mobile number is your account**: sign in with an SMS code, add friends by number (typed or from contacts).
People can be added *before* they install the app — when they sign in with that number, every group,
expense and balance they're part of is already there.

## Features
- Phone-number login with 6-digit SMS OTP (auto-fill on iOS/Android)
- Groups (trip / home / couple / other) with per-group currency
- Friends list with "owes you / you owe" balances, from a typed number or the phone's contacts
- Add & edit expenses: split **equally, by exact amounts, by %, or by shares**, choose who paid, category, date, notes
- Non-group expenses between friends
- **Settle up** with simplified debts (fewest payments), and recorded payments
- Activity feed, live updates when friends add expenses (Supabase Realtime)
- Multi-currency balances kept separate (CAD, USD, INR, GBP, EUR, AED, AUD)
- Row-level security: you only ever see groups you belong to and expenses you're part of

## 1. Backend (Supabase, ~10 min)
1. Create a project at supabase.com.
2. **SQL Editor → New query** → paste all of `supabase/schema.sql` → **Run**.
3. **Authentication → Providers → Phone**: enable it and connect an SMS provider (Twilio, MessageBird, Vonage or Textlocal).
   - For development you can skip paying for SMS: add **test phone numbers + fixed OTPs** in the same Phone settings.
4. **Project Settings → API**: copy the Project URL and the `anon` public key.

## 2. Run the app
```bash
cp .env.example .env        # paste your URL and anon key
npm install
npx expo start              # scan the QR with Expo Go on Android or iPhone
```

## 3. Ship to the stores (EAS — no Mac needed)
```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview   # installable APK for testing
npx eas-cli@latest build --platform all --profile production     # store builds (.aab + .ipa)
npx eas-cli@latest submit --platform all                          # upload to Play Console / App Store Connect
```
Before the first store build, change `ios.bundleIdentifier` and `android.package` in `app.json`
(currently `com.yourcompany.spliteasy`), and replace the icons in `assets/`.
Accounts needed: Apple Developer ($99/yr) and Google Play Console ($25 once).
Set the `.env` values as EAS environment variables (`eas env:create`) so cloud builds get them.

## Project layout
```
src/app/            screens (Expo Router)
  login, verify, onboarding          phone + OTP sign-in
  (tabs)/index, friends, activity, account
  group/new, group/[id], group/settings
  friend/[phone], friend/add
  expense/new (add & edit), expense/[id]
  settle
src/lib/            supabase client, auth, data store, split math, balances, phone utils
src/components/     UI kit, phone field with country code, people picker (number/contacts)
supabase/schema.sql tables, RLS policies, RPCs (create_group, save_expense, lookup_names)
tests/              split & balance math tests
```

## Checks
```bash
npm run typecheck
npm test
npx expo lint
```

## How the data model works
- Everyone is identified by an E.164 phone number (`+14165551234`).
- `group_members` and `expense_splits` store phone numbers, not user ids — that's what lets you add people who haven't signed up.
- `save_expense()` validates that shares add up to the amount and that everyone is a group member, then writes the expense and splits atomically.
- A payment ("settle up") is an expense with `is_settlement = true`: the payer paid, the receiver's share is the amount.

## Web app / installable PWA
The same code runs as a website that people "install" from the browser:
- **iPhone:** open the link in Safari → Share → **Add to Home Screen**
- **Android:** open in Chrome → ⋮ → **Install app**

It opens full-screen with its own icon, caches the app for instant start, and keeps the last-loaded
balances on the device so they show even offline. Data itself lives in Supabase so friends see the same numbers.

```bash
npx expo export --platform web   # static site in dist/
```
Vercel settings: build command `npx expo export --platform web`, output directory `dist`,
env vars `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. `vercel.json` handles SPA routing and service-worker caching.
On iPhone the contacts picker isn't available in browsers, so numbers are typed in there.
