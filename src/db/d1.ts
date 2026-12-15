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
}

export function d1Adapter(db: D1Database, options: D1AdapterOptions = {}): YetkiAdapter {
	const prefix = options.tablePrefix ?? "yetki_";
	const t = {
		roles: `${prefix}roles`,
		subs: `${prefix}subscriptions`,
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
