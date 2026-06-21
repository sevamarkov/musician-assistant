# ReleaseBud Project Rules

## Tech Stack
- Next.js (App Router)
- Supabase (Auth + Postgres)
- TypeScript
- No backend server (Supabase handles backend)

## Core Product Goal
Help musicians build their artist identity and manage releases.

## Data Model Priority
1. user (Supabase auth)
2. artist profile (onboarding data)
3. future: releases, tracks, marketing assets

## Rules for AI-generated code
- Prefer simple solutions over complex architecture
- Always use Supabase client from lib/supabase.ts
- Do NOT create custom backend unless explicitly required
- Keep UI minimal and functional (no styling overengineering)
- Always assume multi-tenant (multiple artists per system)
- All user data must be tied to auth.uid()

## Current Phase
Phase 2: MVP Build (Onboarding + Artist Profile System)

## Key Flow
1. User signs in
2. User completes onboarding
3. Artist profile stored in Supabase
4. Dashboard shows profile
