# KEEPER

Everything you own. Everything you need. Nothing forgotten.

A private archive for purchases, receipts, returns, warranties, subscriptions and documents. React and TypeScript in the browser, Supabase for accounts, data, files and server-side AI. It lives in its own folder and shares nothing with Stockholms ölkarta in the rest of this repository.

## Try it

    npm install
    npm run dev        # http://localhost:5173

Without a backend the app runs with the built-in demo. Accounts need Supabase.

The published app uses the Supabase project in `.env.production`. The steps below set up a project of your own.

## Connect Supabase

1. Create a project at supabase.com. Pick an EU region if your users are in the EU.
2. Create the tables, access rules and file storage:

       npx supabase login
       npx supabase link --project-ref <project ref>
       npx supabase db push

3. For local work, copy `.env.example` to `.env`. For the published app, edit `.env.production`. Fill in the project URL and **publishable** key (Project settings, API keys). Both are meant to be public.
4. In Authentication, URL configuration, set the site URL to where the app is hosted and add the same address to the redirect list. Confirmation and password reset emails link there.
5. Before launch, set up your own SMTP server under Authentication, Emails. The built-in sender only writes to members of the Supabase organization, so nobody else can confirm an account or reset a password until this is done.

## Switch on Google sign-in

Create an OAuth client of type web application in Google Cloud with `https://<project ref>.supabase.co/auth/v1/callback` as its redirect URI, publish the consent screen, and enter the client ID and secret under Authentication, Sign In / Providers, Google. The button appears by itself once the provider is on.

An account keeps the way in it was created with. A database trigger refuses to join a Google sign-in to an existing password account, because the address on that account may never have been confirmed.

## Switch on AI

Receipt reading and Ask KEEPER run in Supabase Edge Functions, so the key never reaches the browser.

    npx supabase secrets set ANTHROPIC_API_KEY=<key from platform.claude.com>
    npx supabase functions deploy

| Secret | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Required for AI |
| `KEEPER_AI_MODEL` | `claude-opus-5-6` | Model for both functions. The default needs 30-day data retention on your Anthropic account |
| `KEEPER_DAILY_SCANS` | 30 | Receipts per person and day |
| `KEEPER_DAILY_QUESTIONS` | 60 | Questions per person and day |

Deploy the functions even without an AI key: `delete-account` is one of them. Without AI, scanning falls back to filling in the details by hand, and Ask KEEPER answers the common questions directly from the archive and says so.

## Publish

`sh tools/publish_pages.sh` builds the app and puts it at `/keeper/` on this repository's GitHub Pages site, next to the beer map.

`npm run build` writes a static site to `dist/`. It uses relative paths and hash routes, so it works from any folder on any static host, GitHub Pages included. It is built with the values in `.env.production`.

## Structure

| Part | Where |
|---|---|
| Tables, access rules, storage | `supabase/migrations` |
| Shared rules: dates, money, statuses, reminders, queries | `supabase/functions/_shared/domain` |
| AI and account deletion | `supabase/functions/*` |
| Storage interface, live and demo versions | `src/lib/repo.ts`, `liveRepo.ts`, `demoRepo.ts` |
| Screens | `src/pages` |

The shared rules are used by the app and the functions alike, so a deadline or total can't differ between the home screen and an AI answer.

## Rules the code keeps

- **Return deadlines are never assumed.** They are empty until someone types a date or taps a suggestion. A suggestion comes from the receipt's own printed terms or a number of days the person picks.
- **AI never does the maths or saves anything.** Totals and day counts come from code. Scanned details are shown for review first, and missing ones are marked as not found.
- **Currencies are never mixed.** There are no exchange rates, so each currency keeps its own total.
- **Ownership is enforced by the database.** Every table and the file bucket have row level security, and links between rows include the owner.
- Notifications are worked out from the data. Only their read state is stored.

## Tests

    npm test                                    # dates, money, reminders, local answers
    npx supabase start && npm run test:db       # one person can't reach another's data (needs Docker)

## Adding more later

| Feature | Where it fits |
|---|---|
| Push and email reminders | A scheduled function that calls `reminders()` for each person. `key` identifies what has been sent |
| Receipts by email | An inbound function that stores the file, reuses the `scan-receipt` extraction and saves a draft to review. Add `email` to `entry_source` |
| Bank import, detected subscriptions | New tables that suggest entries for the owner to accept |
| Shared households | A `households` table with members. Replace `user_id = auth.uid()` in the policies with a membership check |
| Export | `loadArchive()` already returns everything a person has |
| Paid plans | A `plans` table only the server can write. Read it in `aiClient()` to set the allowance |
