export const YETKI_VERSION = "0.0.2";

export interface ModuleInput {
	name: string;
	type: "user_id" | "text" | "enum" | "int";
	label?: string;
	required?: boolean;
	from_row?: string;
	options?: string[];
	placeholder?: string;
}

export interface ModuleAction {
	id: string;
	label: string;
	entity: string;
	target_table: string;
	description?: string;
	inputs: ModuleInput[];
	steps: { sql: string }[];
}

export interface ModuleWidget {
	id: string;
	title: string;
	query: string;
	scope?: "global" | "entity";
}

export interface ModuleDescriptor {
	name: string;
	version: string;
	prefix: string;
	entity?: { name: string; table: string; id_column: string; display_column: string };
	tables: string[];
	widgets: ModuleWidget[];
	actions: ModuleAction[];
}

export interface DescriptorOptions {
	prefix?: string;
	usersTable?: string;
	usersIdColumn?: string;
	usersDisplayColumn?: string;
}

export const DEFAULT_PREFIX = "yetki_";
export const DEFAULT_USERS_TABLE = "auth_users";
export const DEFAULT_USERS_ID_COLUMN = "id";
export const DEFAULT_USERS_DISPLAY_COLUMN = "email";

export function buildDescriptor(opts: DescriptorOptions = {}): ModuleDescriptor {
	const prefix = opts.prefix ?? DEFAULT_PREFIX;
	const usersTable = opts.usersTable ?? DEFAULT_USERS_TABLE;
	const usersIdColumn = opts.usersIdColumn ?? DEFAULT_USERS_ID_COLUMN;
	const usersDisplayColumn = opts.usersDisplayColumn ?? DEFAULT_USERS_DISPLAY_COLUMN;

	return {
		name: "yetki",
		version: YETKI_VERSION,
		prefix,
		entity: {
			name: "user",
			table: usersTable,
			id_column: usersIdColumn,
			display_column: usersDisplayColumn,
		},
		tables: [`${prefix}roles`, `${prefix}subscriptions`, `${prefix}purchases`, `${prefix}grants`],
		widgets: [
			{
				id: "active_grants",
				title: "Active grants",
				query: `SELECT COUNT(*) AS value FROM ${prefix}grants WHERE revoked_at IS NULL`,
				scope: "global",
			},
			{
				id: "internal_users",
				title: "Internal users",
				query: `SELECT COUNT(DISTINCT user_id) AS value FROM ${prefix}grants WHERE type = 'internal' AND revoked_at IS NULL`,
				scope: "global",
			},
			{
				id: "user_grants",
				title: "Grants",
				query: `SELECT id, type, reason, granted_by, expires_at, revoked_at, created_at FROM ${prefix}grants WHERE user_id = :entity_id ORDER BY created_at DESC`,
				scope: "entity",
			},
		],
		actions: [
			{
				id: "mark_internal",
				label: "Mark internal",
				entity: "user",
				target_table: usersTable,
				description: "Grant the 'internal' flag — unlimited access override.",
				inputs: [
					{ name: "user_id", type: "user_id", required: true, from_row: usersIdColumn },
					{ name: "reason", type: "text", required: true, placeholder: "e.g. team member" },
				],
				steps: [
					{
						sql: `INSERT INTO ${prefix}grants (id, user_id, type, granted_by, reason, created_at) VALUES (lower(hex(randomblob(16))), :user_id, 'internal', :actor, :reason, unixepoch())`,
					},
				],
			},
			{
				id: "grant_all_access",
				label: "Grant all-access",
				entity: "user",
				target_table: usersTable,
				description: "Grant full access to all features (e.g. for investors).",
				inputs: [
					{ name: "user_id", type: "user_id", required: true, from_row: usersIdColumn },
					{ name: "reason", type: "text", required: true, placeholder: "e.g. investor grant" },
				],
				steps: [
					{
						sql: `INSERT INTO ${prefix}grants (id, user_id, type, granted_by, reason, created_at) VALUES (lower(hex(randomblob(16))), :user_id, 'all_access', :actor, :reason, unixepoch())`,
					},
				],
			},
			{
				id: "grant_extra_language",
				label: "+1 language forever",
				entity: "user",
				target_table: usersTable,
				description: "Add one extra target language permanently.",
				inputs: [
					{ name: "user_id", type: "user_id", required: true, from_row: usersIdColumn },
					{ name: "reason", type: "text", required: false, placeholder: "optional note" },
				],
				steps: [
					{
						sql: `INSERT INTO ${prefix}grants (id, user_id, type, granted_by, reason, created_at) VALUES (lower(hex(randomblob(16))), :user_id, 'extra_language', :actor, :reason, unixepoch())`,
					},
				],
			},
		],
	};
}
