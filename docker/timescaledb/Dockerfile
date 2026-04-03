FROM timescale/timescaledb:latest-pg16

# Copy init SQL — runs automatically on first container start (empty data dir)
COPY init.sql /docker-entrypoint-initdb.d/000_init.sql
