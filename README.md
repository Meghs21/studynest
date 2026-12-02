# StudyNest 🪺

A free study-together app.

- **Live rooms**: public rooms (Silent Library, Exam Grind, Night Owls…) and private rooms by code or invite link. Video tiles (camera on, mic muted by default), a **shared room clock** everyone controls, live chat, each person's current task, today's focus time, and their to-do list if it's public. Up to 8 people per room (peer-to-peer via the free PeerJS broker; video goes directly between browsers).
- **Solo mode**: everything below. Data is saved in the browser for now.

To try a room with a friend: run the app, open a room, press **Invite**, and send the link. (They need to reach your app; for that, deploy it, e.g. to Vercel, or both use the same Wi-Fi with `npm run dev -- --host`.)

- **Accounts** (Supabase): email/password + Google sign-in, profiles (avatar, bio, username), friends (search, requests, accept, remove, block), privacy settings, and your sessions/to-dos/medals synced to your account. Without keys the app runs in guest mode.

## Turn on accounts (free)

1. Create a project at supabase.com.
2. SQL Editor → paste `supabase/schema.sql` → Run.
3. Copy `.env.example` to `.env.local`, fill in Project URL + anon key (Project Settings → API).
4. Optional Google sign-in: Authentication → Providers → Google (needs a Google Cloud OAuth client).
5. Authentication → URL Configuration: set Site URL to where the app runs (e.g. http://localhost:5173).
6. Restart `npm run dev`.

## Run it

```
npm install
npm run dev
```

Open http://localhost:5173

## What's in step 1

- **Pomodoro timer**: focus / short / long break, adjustable lengths, auto-start, chime + desktop notification, countdown in the tab title. It stores an absolute end time, so it stays accurate in background tabs and after a refresh (the same model the shared room clock will use).
- **To-do pop-up**: add, tick off, delete, mark one task as "working on"; Public/Private switch (sharing goes live in step 2).
- **Sounds**: rain, ocean, fireplace, white/pink/brown noise and a calm drone, all generated in the browser with per-sound volume and presets.
- **Stats**: today, this week, streak, 30-day consistency, to-do %, all-time, plus a 7-day chart with a table view.
- **Medals**: 11 medals × bronze/silver/gold (streak, daily hours, weekly hours, total hours, consistency, goal days, tasks done, clean sweep, pomodoros, early bird, night owl). Earned medals are kept.

Keyboard: `Space` start/pause · `T` to-do · `M` sounds · `S` stats · `A` medals · `,` settings · `Esc` close.

## Code map

- `src/lib/useTimer.ts`: timer logic
- `src/lib/stats.ts`: streaks, consistency, totals
- `src/lib/medals.ts`: medal definitions and thresholds
- `src/lib/audio.ts`: sound engine (Web Audio)
- `src/lib/types.ts`: data shapes, which match the future database tables
- `src/components/*`: the panels

## Next: step 2

Supabase accounts, profiles, friends, privacy settings, and syncing data across devices.
