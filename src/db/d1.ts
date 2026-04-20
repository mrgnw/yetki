import {
	buildDescriptor,
	DEFAULT_PREFIX,
	DEFAULT_USERS_DISPLAY_COLUMN,
	DEFAULT_USERS_ID_COLUMN,
	DEFAULT_USERS_TABLE,
	YETKI_VERSION,
} from "../descriptor.js";
import type {
	AccessGrant,
	UserRole,
	UserSubscription,
	YetkiAdapter,
} from "../types.js";

interface D1Database {
	prepare(sql: string): D1PreparedStatement;
	exec(sql: string): Promise<unknown>;
}

interface D1PreparedStatement {
	bind(...values: unknown[]): D1PreparedStatement;
	first<T = Record<string, unknown>>(): Promise<T | null>;
	all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
	run(): Promise<{ meta: { changes: number } }>;
}

export interface D1AdapterOptions {
	/** Prefix for yetki's tables. Default: `yetki_`. */
	tablePrefix?: string;
	/** Table that holds your app's users. Only used to populate the d1dash descriptor's entity pointer. Default: `auth_users`. */
	usersTable?: string;
	usersIdColumn?: string;
	usersDisplayColumn?: string;
}

export function d1Adapter(db: D1Database, options: D1AdapterOptions = {}): YetkiAdapter {
	const prefix = options.tablePrefix ?? DEFAULT_PREFIX;
	const usersTable = options.usersTable ?? DEFAULT_USERS_TABLE;
	const usersIdColumn = options.usersIdColumn ?? DEFAULT_USERS_ID_COLUMN;
	const usersDisplayColumn = options.usersDisplayColumn ?? DEFAULT_USERS_DISPLAY_COLUMN;
	const t = {
		roles: `${prefix}roles`,
		subs: `${prefix}subscriptions`,
		purchases: `${prefix}purchases`,
		grants: `${prefix}grants`,
	};

	return {
		async init() {
			await db
				.prepare(
					`CREATE TABLE IF NOT EXISTS ${t.roles} (
						user_id TEXT NOT NULL,
						role TEXT NOT NULL,
						assigned_at INTEGER NOT NULL DEFAULT (unixepoch()),
						PRIMARY KEY (user_id, role)
					)`,
				)
				.run();
			await db
				.prepare(
					`CREATE TABLE IF NOT EXISTS ${t.subs} (
						id TEXT PRIMARY KEY,
						user_id TEXT NOT NULL,
						plan TEXT NOT NULL,
						status TEXT NOT NULL,
						started_at INTEGER NOT NULL DEFAULT (unixepoch()),
						ends_at INTEGER
					)`,
				)
				.run();
			await db
				.prepare(
					`CREATE INDEX IF NOT EXISTS idx_${prefix}subs_user_status ON ${t.subs}(user_id, status)`,
				)
				.run();
			await db
				.prepare(
					`CREATE TABLE IF NOT EXISTS ${t.purchases} (
						id TEXT PRIMARY KEY,
						user_id TEXT NOT NULL,
						sku TEXT NOT NULL,
						paid_amount INTEGER NOT NULL,
						currency TEXT NOT NULL,
						purchased_at INTEGER NOT NULL DEFAULT (unixepoch())
					)`,
				)
				.run();
			await db
				.prepare(
					`CREATE TABLE IF NOT EXISTS ${t.grants} (
						id TEXT PRIMARY KEY,
						user_id TEXT NOT NULL,
						type TEXT NOT NULL,
						granted_by TEXT NOT NULL,
						reason TEXT,
						expires_at INTEGER,
						revoked_at INTEGER,
						created_at INTEGER NOT NULL DEFAULT (unixepoch())
					)`,
				)
				.run();
			await db
				.prepare(
					`CREATE INDEX IF NOT EXISTS idx_${prefix}grants_user_type ON ${t.grants}(user_id, type, revoked_at)`,
				)
				.run();

			await db
				.prepare(
					`CREATE TABLE IF NOT EXISTS _d1dash_modules (
						name TEXT PRIMARY KEY,
						version TEXT NOT NULL,
						prefix TEXT NOT NULL DEFAULT '',
						descriptor_json TEXT NOT NULL,
						installed_at INTEGER DEFAULT (unixepoch())
					)`,
				)
				.run();

			const descriptor = buildDescriptor({
				prefix,
				usersTable,
				usersIdColumn,
				usersDisplayColumn,
			});
			await db
				.prepare(
					`INSERT INTO _d1dash_modules (name, version, prefix, descriptor_json, installed_at)
					VALUES (?, ?, ?, ?, unixepoch())
					ON CONFLICT(name) DO UPDATE SET
						version = excluded.version,
						prefix = excluded.prefix,
						descriptor_json = excluded.descriptor_json,
						installed_at = excluded.installed_at`,
				)
				.bind("yetki", YETKI_VERSION, prefix, JSON.stringify(descriptor))
				.run();
		},

		async getRoles(userId) {
			const { results } = await db
				.prepare(`SELECT user_id, role, assigned_at FROM ${t.roles} WHERE user_id = ?`)
				.bind(userId)
				.all<UserRole>();
			return results;
		},

		async getActiveSubscription(userId) {
			return db
				.prepare(
					`SELECT id, user_id, plan, status, started_at, ends_at
					FROM ${t.subs}
					WHERE user_id = ? AND status = 'active'
					ORDER BY started_at DESC LIMIT 1`,
				)
				.bind(userId)
				.first<UserSubscription>();
		},

		async getActiveGrants(userId) {
			const now = Math.floor(Date.now() / 1000);
			const { results } = await db
				.prepare(
					`SELECT id, user_id, type, granted_by, reason, expires_at, revoked_at, created_at
					FROM ${t.grants}
					WHERE user_id = ?
						AND revoked_at IS NULL
						AND (expires_at IS NULL OR expires_at > ?)
					ORDER BY created_at DESC`,
				)
				.bind(userId, now)
				.all<AccessGrant>();
			return results;
		},
	};
}
