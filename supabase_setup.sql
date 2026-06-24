-- Target Initialization Environment Script
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS vector;

-- Drop existing tables/functions if they exist to allow clean re-runs
DROP FUNCTION IF EXISTS public.match_bookmarks(vector(1536), float, int, varchar);
DROP TABLE IF EXISTS public.auth_pins;
DROP TABLE IF EXISTS public.bookmarks;
DROP TABLE IF EXISTS public.buckets;

-- 1. Interest Target Categorization Nodes
CREATE TABLE public.buckets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_telegram_id VARCHAR(50) NOT NULL,
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_telegram_id, name)
);

-- 2. Consolidated Knowledge Ledger
CREATE TABLE public.bookmarks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_telegram_id VARCHAR(50) NOT NULL,
    source_url TEXT NOT NULL,
    platform VARCHAR(30) NOT NULL,
    title VARCHAR(500),
    extracted_text TEXT,
    user_notes TEXT,
    bucket_id UUID REFERENCES public.buckets(id) ON DELETE SET NULL,
    text_embedding vector(1536), -- Designed for OpenAI text-embedding-3-small (1536 dimensions)
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE (user_telegram_id, source_url)
);

-- 3. Secure One-Time Password (OTP) Pins for local-friendly authentication
CREATE TABLE public.auth_pins (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_telegram_id VARCHAR(50) NOT NULL,
    pin_code VARCHAR(6) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Performance Optimization Indexes
CREATE INDEX idx_bookmarks_user_tg ON public.bookmarks(user_telegram_id);
CREATE INDEX idx_bookmarks_vector ON public.bookmarks USING hnsw (text_embedding vector_cosine_ops);
CREATE INDEX idx_bookmarks_fts ON public.bookmarks USING gin(to_tsvector('english', coalesce(title, '') || ' ' || coalesce(extracted_text, '')));
CREATE INDEX idx_auth_pins_lookup ON public.auth_pins(user_telegram_id, pin_code);

-- 5. Vector Similarity Cosine Search Function
CREATE OR REPLACE FUNCTION public.match_bookmarks (
  query_embedding vector(1536),
  match_threshold float,
  match_count int,
  p_user_telegram_id varchar
)
RETURNS TABLE (
  id UUID,
  user_telegram_id VARCHAR,
  source_url TEXT,
  platform VARCHAR,
  title VARCHAR,
  extracted_text TEXT,
  user_notes TEXT,
  bucket_id UUID,
  created_at TIMESTAMP WITH TIME ZONE,
  similarity float
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    bookmarks.id,
    bookmarks.user_telegram_id,
    bookmarks.source_url,
    bookmarks.platform,
    bookmarks.title,
    bookmarks.extracted_text,
    bookmarks.user_notes,
    bookmarks.bucket_id,
    bookmarks.created_at,
    1 - (bookmarks.text_embedding <=> query_embedding) AS similarity
  FROM bookmarks
  WHERE bookmarks.user_telegram_id = p_user_telegram_id
    AND 1 - (bookmarks.text_embedding <=> query_embedding) > match_threshold
  ORDER BY bookmarks.text_embedding <=> query_embedding
  LIMIT match_count;
END;
$$;
