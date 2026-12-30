# Vision 2027

Dream it. Visualize it. Live it.

A responsive React + TypeScript vision board builder. This repository starts with a clean MVP foundation for goal entry, personalisation, AI generation, editing, export, Supabase Auth, and a saved boards dashboard.

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env` and add your Supabase project URL and publishable/anon key.
3. Run `npm install`, then `npm run dev`.
4. Apply `supabase/migrations/202612300001_vision_2027.sql` to your Supabase project.
5. Deploy the `generate-board` Edge Function and set the `OPENAI_API_KEY` secret with `supabase secrets set OPENAI_API_KEY=...`.

The image API key and Supabase service role key belong in Edge Function secrets only. Do not add either to `.env` or browser code. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are public client configuration.

## What works

- Responsive landing page, three-step explanation, and category-based multi-goal input.
- A 2027 month picker per goal plus a no-deadline option.
- Vision description and six aesthetic choices.
- Supabase anonymous authentication: users enter directly without a signup or login screen, while RLS still scopes data to a private Supabase user.
- Authenticated generation calls the `generate-board` Edge Function. It makes a goal-specific image and affirmation, stores images in the private `vision-images` bucket, and returns signed URLs.
- Board is persisted with its goals; users can list and delete boards, edit board text/affirmations/deadlines/aesthetic, and export landscape or phone PNGs.
- Missing configuration and provider errors are surfaced. No successful AI result is fabricated.

## Current implementation notes

- The editor has working text/affirmation/deadline/aesthetic edits and PNG export. Drag/drop, per-card image replacement/regeneration, undo/redo, and personal image upload are not yet implemented.
- Generation currently processes all requested goals as one operation; per-image retry/progress reporting is a follow-up. Provider failures return an error and do not claim success.
- The board save path should be reviewed before public deployment: generated files are stored privately, while the client currently receives signed URLs valid for one year. A production pass should persist storage paths in `vision_board_items`, sign URLs on board open, and update item rows transactionally.
- Generated image URLs are persisted on `goals.image_url`; `vision_board_items` is included in the schema for future free-form layout positions but the current editor uses a responsive grid.

## Handoff for the next LLM

1. First inspect `git status`, `README.md`, `.env.example`, and this migration.
2. Configure Supabase, enable anonymous sign-ins, and deploy the Edge Function before testing real generation.
3. Finish durable image storage references and recovery/retry for failed goals.
4. Add editor image upload/replacement, drag-and-drop, undo/redo, then validate exports on mobile.
5. Run `npm run build` and exercise sign-up → goals → generation → edit → save → export.

No provider credentials are included in this repository.
