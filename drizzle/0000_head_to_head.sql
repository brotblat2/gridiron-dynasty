CREATE TABLE "head_to_head_rooms" (
  "id" TEXT PRIMARY KEY NOT NULL,
  "options" TEXT NOT NULL,
  "host_key" TEXT NOT NULL,
  "guest_key" TEXT,
  "host_seen_at" INTEGER NOT NULL,
  "guest_seen_at" INTEGER,
  "expires_at" INTEGER NOT NULL,
  "closed_by" TEXT CHECK ("closed_by" IN ('host', 'guest')),
  "snapshot" TEXT,
  "snapshot_version" INTEGER NOT NULL DEFAULT 0,
  "guest_input" TEXT,
  "guest_events" TEXT NOT NULL DEFAULT '[]',
  "guest_update_version" INTEGER NOT NULL DEFAULT 0,
  "guest_event_ack" INTEGER NOT NULL DEFAULT 0,
  "guest_last_event" INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX "head_to_head_expiry" ON "head_to_head_rooms" ("expires_at");
