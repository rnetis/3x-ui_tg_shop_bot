-- PostgreSQL initialization script
-- This runs once when the container is first created

-- Enable useful extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";  -- For fuzzy text search

-- Set timezone
SET timezone = 'Asia/Tehran';

-- Performance settings (adjust based on your server RAM)
-- These are set per-connection via ALTER SYSTEM for persistence
-- ALTER SYSTEM SET shared_buffers = '256MB';
-- ALTER SYSTEM SET effective_cache_size = '1GB';
-- ALTER SYSTEM SET work_mem = '4MB';
-- SELECT pg_reload_conf();
