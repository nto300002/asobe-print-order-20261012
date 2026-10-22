import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const appSessions = sqliteTable("app_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull(),
  lastActivityMs: integer("last_activity_ms").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
}, table => [index("app_sessions_user_id_idx").on(table.userId)]);

export const appState = sqliteTable("app_state", {
  id: integer("id").primaryKey(),
  revision: integer("revision").notNull().default(0),
  data: text("data").notNull(),
});

export const staffAccounts = sqliteTable('staff_accounts', {
  userId: text('user_id').primaryKey(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull(),
  active: integer('active').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const auditLogs = sqliteTable('audit_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  actorUserId: text('actor_user_id').notNull(),
  occurredAt: text('occurred_at').notNull(),
  action: text('action').notNull(),
  target: text('target').notNull(),
}, table => [index('audit_logs_occurred_at_idx').on(table.occurredAt)]);
