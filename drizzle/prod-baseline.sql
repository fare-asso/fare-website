-- One-time bootstrap for the PRODUCTION database when switching from Prisma
-- to Drizzle. It pre-registers the pulled baseline (20261130172640_motionless_pride)
-- as already applied so `drizzle-kit migrate` never replays it. The baseline
-- migration itself is comment-only — nothing executes here.
--
-- The DEV database already has this row (written by `drizzle-kit pull --init`
-- on 2026-12-05); this script reproduces the exact same bookkeeping on prod.
-- Run once against SUPABASE_POSTGRES_PRISMA_DIRECT_URL, e.g.:
--   psql "$SUPABASE_POSTGRES_PRISMA_DIRECT_URL" -f drizzle/prod-baseline.sql

CREATE SCHEMA IF NOT EXISTS "drizzle";

CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
    "id" SERIAL PRIMARY KEY,
    "hash" text NOT NULL,
    "created_at" bigint,
    "name" text,
    "applied_at" timestamp with time zone DEFAULT now() NOT NULL
);

INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at", "name")
SELECT
    'c722f149d2ee35bf86afac239e59038ef14ed84f94770339dc74befd3ce605e8',
    1796059600000,
    '20261130172640_motionless_pride'
WHERE NOT EXISTS (
    SELECT 1 FROM "drizzle"."__drizzle_migrations"
    WHERE "name" = '20261130172640_motionless_pride'
);
