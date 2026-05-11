-- Scout — Initial Schema
-- Migration 001

-- Fuzzy title matching for deduplication
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- API key authentication
CREATE TABLE IF NOT EXISTS api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label TEXT NOT NULL,
    key_hash TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    last_used_at TIMESTAMP
);

-- Persona profiles — track key figures and entities over time
-- persona_type: 'individual', 'organization', 'media', 'analyst_firm', 'government'
CREATE TABLE IF NOT EXISTS personas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    handle TEXT,
    role TEXT,
    bio TEXT,
    persona_type TEXT DEFAULT 'individual',
    sectors TEXT[],
    track_record JSONB DEFAULT '{"total_predictions": 0, "correct": 0, "incorrect": 0, "pending": 0, "accuracy": null}'::JSONB,
    sources TEXT[],
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Core content table — every signal lives here regardless of source
-- source_count: how many outlets have reported the same story
-- corroborating_sources: [{name, url}] array of additional sources on same story
-- persona_role: 'author' (they said/wrote it) or 'subject' (story is about them)
CREATE TABLE IF NOT EXISTS signals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_type TEXT NOT NULL,
    source_url TEXT,
    title TEXT,
    raw_content TEXT,
    summary TEXT,
    category TEXT,
    subcategory TEXT,
    sentiment TEXT,
    confidence_score DECIMAL(3,2),
    tickers TEXT[],
    sectors TEXT[],
    persona_id UUID REFERENCES personas(id),
    persona_role TEXT,
    source_count INTEGER DEFAULT 1,
    corroborating_sources JSONB DEFAULT '[]',
    ingested_at TIMESTAMP DEFAULT NOW(),
    published_at TIMESTAMP,
    metadata JSONB
);

-- Prediction tracking — accountability for key figures
CREATE TABLE IF NOT EXISTS predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    persona_id UUID REFERENCES personas(id),
    signal_id UUID REFERENCES signals(id),
    claim TEXT NOT NULL,
    direction TEXT,
    tickers TEXT[],
    timeframe TEXT,
    predicted_at TIMESTAMP NOT NULL,
    outcome TEXT DEFAULT 'pending',
    outcome_date TIMESTAMP,
    outcome_notes TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Daily briefings — generated output
CREATE TABLE IF NOT EXISTS briefings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    date DATE NOT NULL,
    type TEXT DEFAULT 'daily',
    content TEXT NOT NULL,
    signal_ids UUID[],
    delivered_via TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE (date, type)
);

-- Tags for flexible categorization
CREATE TABLE IF NOT EXISTS signal_tags (
    signal_id UUID REFERENCES signals(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    PRIMARY KEY (signal_id, tag)
);

-- Feed sources configuration
CREATE TABLE IF NOT EXISTS feed_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    url TEXT NOT NULL,
    category TEXT,
    enabled BOOLEAN DEFAULT true,
    fetch_interval_minutes INTEGER DEFAULT 60,
    last_fetched_at TIMESTAMP,
    metadata JSONB,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_signals_source_type ON signals(source_type);
CREATE INDEX IF NOT EXISTS idx_signals_category ON signals(category);
CREATE INDEX IF NOT EXISTS idx_signals_sentiment ON signals(sentiment);
CREATE INDEX IF NOT EXISTS idx_signals_tickers ON signals USING GIN(tickers);
CREATE INDEX IF NOT EXISTS idx_signals_sectors ON signals USING GIN(sectors);
CREATE INDEX IF NOT EXISTS idx_signals_ingested_at ON signals(ingested_at DESC);
CREATE INDEX IF NOT EXISTS idx_signals_persona ON signals(persona_id);
CREATE INDEX IF NOT EXISTS idx_signals_no_summary ON signals(id) WHERE summary IS NULL;
CREATE INDEX IF NOT EXISTS idx_signals_source_count ON signals(source_count DESC);
CREATE INDEX IF NOT EXISTS idx_predictions_persona ON predictions(persona_id);
CREATE INDEX IF NOT EXISTS idx_predictions_outcome ON predictions(outcome);
CREATE INDEX IF NOT EXISTS idx_briefings_date ON briefings(date DESC);

-- GIN trigram index for title-based deduplication (requires pg_trgm)
CREATE INDEX IF NOT EXISTS idx_signals_title_trgm ON signals USING GIN(title gin_trgm_ops);
