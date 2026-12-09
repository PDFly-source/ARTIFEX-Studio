-- ARTIFEX Platform API — initial metadata schema
-- No project HTML/CSS/JS bundle bodies are stored in D1.
-- Large/versioned artifacts live in GitHub repositories; D1 stores metadata only.
-- Cloudflare R2 is intentionally not used.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT,
  display_name TEXT,
  avatar_url TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'deleted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique
  ON users(lower(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_identities (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_subject TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  created_at INTEGER NOT NULL,
  UNIQUE(provider, provider_subject)
);

CREATE INDEX IF NOT EXISTS idx_user_identities_user
  ON user_identities(user_id);

-- Only a hash of a random opaque session token is stored.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER,
  user_agent_hash TEXT,
  ip_prefix_hash TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_active
  ON sessions(user_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS owner_access (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  granted_by TEXT,
  granted_at INTEGER NOT NULL,
  revoked_at INTEGER,
  reason TEXT
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  project_kind TEXT NOT NULL DEFAULT 'user'
    CHECK (project_kind IN ('user', 'buyer_copy')),
  source_product_id TEXT,
  source_product_version_id TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'archived', 'deleted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_projects_owner_updated
  ON projects(owner_user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS project_revisions (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL CHECK (revision_number > 0),
  repository_id TEXT NOT NULL,
  repository_path TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL,
  total_bytes INTEGER NOT NULL CHECK (total_bytes >= 0),
  file_count INTEGER NOT NULL CHECK (file_count > 0),
  created_at INTEGER NOT NULL,
  UNIQUE(project_id, revision_number),
  UNIQUE(repository_id, repository_path, commit_sha)
);

CREATE TABLE IF NOT EXISTS publications (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  public_slug TEXT NOT NULL UNIQUE,
  public_url TEXT,
  active_revision_id TEXT REFERENCES project_revisions(id),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'queued', 'publishing', 'published', 'failed', 'unpublished', 'suspended')),
  visibility TEXT NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  published_at INTEGER,
  unpublished_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_publications_project
  ON publications(project_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS publish_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  revision_id TEXT REFERENCES project_revisions(id),
  action TEXT NOT NULL CHECK (action IN ('publish', 'update', 'unpublish', 'rollback')),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'deploying', 'verifying', 'succeeded', 'failed', 'cancelled')),
  github_run_id TEXT,
  github_commit_sha TEXT,
  deployment_id TEXT,
  error_code TEXT,
  safe_error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_publish_jobs_queue
  ON publish_jobs(status, created_at);

CREATE TABLE IF NOT EXISTS store_products (
  id TEXT PRIMARY KEY NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT,
  description TEXT,
  category TEXT,
  access_model TEXT NOT NULL DEFAULT 'free'
    CHECK (access_model IN ('free', 'one_time', 'subscription')),
  price_minor INTEGER CHECK (price_minor IS NULL OR price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  billing_interval TEXT CHECK (billing_interval IS NULL OR billing_interval IN ('month', 'year')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'archived', 'disabled')),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  current_version_id TEXT,
  license_text TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  published_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_store_products_status
  ON store_products(status, featured, updated_at DESC);

CREATE TABLE IF NOT EXISTS store_product_versions (
  id TEXT PRIMARY KEY NOT NULL,
  product_id TEXT NOT NULL REFERENCES store_products(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  repository_id TEXT NOT NULL,
  repository_path TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL,
  total_bytes INTEGER NOT NULL CHECK (total_bytes >= 0),
  file_count INTEGER NOT NULL CHECK (file_count > 0),
  changelog TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(product_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_product_versions_product
  ON store_product_versions(product_id, version_number DESC);

CREATE TABLE IF NOT EXISTS product_assets (
  id TEXT PRIMARY KEY NOT NULL,
  product_version_id TEXT NOT NULL REFERENCES store_product_versions(id) ON DELETE CASCADE,
  asset_kind TEXT NOT NULL CHECK (asset_kind IN ('thumbnail', 'screenshot', 'preview')),
  repository_path TEXT NOT NULL,
  alt_text TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY NOT NULL,
  buyer_user_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL REFERENCES store_products(id),
  product_version_id TEXT NOT NULL REFERENCES store_product_versions(id),
  access_model TEXT NOT NULL CHECK (access_model IN ('one_time', 'subscription')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  payment_provider TEXT,
  provider_order_id TEXT,
  provider_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'failed', 'refunded', 'disputed', 'cancelled')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  paid_at INTEGER,
  UNIQUE(payment_provider, provider_order_id)
);

CREATE INDEX IF NOT EXISTS idx_orders_buyer
  ON orders(buyer_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS entitlements (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES store_products(id),
  product_version_id TEXT NOT NULL REFERENCES store_product_versions(id),
  order_id TEXT REFERENCES orders(id),
  source TEXT NOT NULL CHECK (source IN ('free_claim', 'verified_purchase', 'subscription', 'owner_grant')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'revoked')),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entitlements_user_product
  ON entitlements(user_id, product_id, status);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL REFERENCES store_products(id),
  entitlement_id TEXT REFERENCES entitlements(id),
  payment_provider TEXT NOT NULL,
  provider_subscription_id TEXT NOT NULL,
  status TEXT NOT NULL
    CHECK (status IN ('pending', 'active', 'past_due', 'cancelled', 'expired', 'refunded')),
  current_period_start INTEGER,
  current_period_end INTEGER,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(payment_provider, provider_subscription_id)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY NOT NULL,
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  processed_at INTEGER,
  processing_status TEXT NOT NULL DEFAULT 'received'
    CHECK (processing_status IN ('received', 'processing', 'processed', 'failed', 'ignored')),
  safe_error_code TEXT,
  UNIQUE(provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS github_repositories (
  id TEXT PRIMARY KEY NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('user_publications', 'owner_products')),
  repository_full_name TEXT NOT NULL UNIQUE,
  repository_numeric_id INTEGER,
  is_private INTEGER NOT NULL CHECK (is_private IN (0, 1)),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS github_artifacts (
  id TEXT PRIMARY KEY NOT NULL,
  repository_id TEXT NOT NULL REFERENCES github_repositories(id),
  repository_path TEXT NOT NULL,
  commit_sha TEXT NOT NULL,
  artifact_kind TEXT NOT NULL CHECK (artifact_kind IN ('user_project', 'owner_product')),
  owner_record_id TEXT NOT NULL,
  revision_record_id TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL,
  total_bytes INTEGER NOT NULL CHECK (total_bytes >= 0),
  created_at INTEGER NOT NULL,
  UNIQUE(repository_id, repository_path, commit_sha)
);

CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key TEXT PRIMARY KEY NOT NULL,
  setting_value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  actor_user_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'denied', 'failure')),
  request_id TEXT,
  metadata_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_events_created
  ON audit_events(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_actor
  ON audit_events(actor_user_id, created_at DESC);
