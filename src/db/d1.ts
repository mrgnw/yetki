import { buildDescriptor, YETKI_VERSION } from "../descriptor.js";
import type {
	AccessGrant,
	User,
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
	tablePrefix?: string;
}

export function d1Adapter(db: D1Database, options: D1AdapterOptions = {}): YetkiAdapter {
	const p = options.tablePrefix ?? "";
	const t = {
		users: `${p}users`,
		roles: `${p}user_roles`,
		subs: `${p}user_subscriptions`,
		purchases: `${p}user_purchases`,
		grants: `${p}user_access_grants`,
	};

	return {
		async init() {
			await db
				.prepare(
					`CREATE TABLE IF NOT EXISTS ${t.users} (
						id TEXT PRIMARY KEY,
						email TEXT UNIQUE NOT NULL,
						created_at INTEGER NOT NULL DEFAULT (unixepoch())
					)`,
				)
				.run();
			await db
				.prepare(
					`CREATE TABLE IF NOT EXISTS ${t.roles} (
						user_id TEXT NOT NULL REFERENCES ${t.users}(id),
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
						user_id TEXT NOT NULL REFERENCES ${t.users}(id),
						plan TEXT NOT NULL,
						status TEXT NOT NULL,
						started_at INTEGER NOT NULL DEFAULT (unixepoch()),
						ends_at INTEGER
					)`,
				)
				.run();
			await db
				.prepare(
					`CREATE INDEX IF NOT EXISTS idx_${p}subs_user_status ON ${t.subs}(user_id, status)`,
				)
				.run();
			await db
				.prepare(
					`CREATE TABLE IF NOT EXISTS ${t.purchases} (
						id TEXT PRIMARY KEY,
						user_id TEXT NOT NULL REFERENCES ${t.users}(id),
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
						user_id TEXT NOT NULL REFERENCES ${t.users}(id),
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
					`CREATE INDEX IF NOT EXISTS idx_${p}grants_user_type ON ${t.grants}(user_id, type, revoked_at)`,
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

			const descriptor = buildDescriptor(p);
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
				.bind("yetki", YETKI_VERSION, p, JSON.stringify(descriptor))
				.run();
		},

		async getUser(userId) {
			return db
				.prepare(`SELECT id, email, created_at FROM ${t.users} WHERE id = ?`)
				.bind(userId)
				.first<User>();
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
