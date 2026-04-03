-- Runs once on first container start.
-- Enables TimescaleDB extension — all migrations run separately via the app.
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;
