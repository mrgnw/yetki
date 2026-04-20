export const YETKI_VERSION = "0.0.1";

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

export function buildDescriptor(prefix = ""): ModuleDescriptor {
	return {
		name: "yetki",
		version: YETKI_VERSION,
		prefix,
		entity: { name: "user", table: "users", id_column: "id", display_column: "email" },
		tables: ["users", "user_roles", "user_subscriptions", "user_purchases", "user_access_grants"],
		widgets: [
			{
				id: "active_grants",
				title: "Active grants",
				query:
					"SELECT COUNT(*) AS value FROM {prefix}user_access_grants WHERE revoked_at IS NULL",
				scope: "global",
			},
			{
				id: "internal_users",
				title: "Internal users",
				query:
					"SELECT COUNT(DISTINCT user_id) AS value FROM {prefix}user_access_grants WHERE type = 'internal' AND revoked_at IS NULL",
				scope: "global",
			},
			{
				id: "user_grants",
				title: "Grants",
				query:
					"SELECT id, type, reason, granted_by, expires_at, revoked_at, created_at FROM {prefix}user_access_grants WHERE user_id = :entity_id ORDER BY created_at DESC",
				scope: "entity",
			},
		],
		actions: [
			{
				id: "mark_internal",
				label: "Mark internal",
				entity: "user",
				target_table: "users",
				description: "Grant the 'internal' flag — unlimited access override.",
				inputs: [
					{ name: "user_id", type: "user_id", required: true, from_row: "id" },
					{
						name: "reason",
						type: "text",
						required: true,
						placeholder: "e.g. team member",
					},
				],
				steps: [
					{
						sql: "INSERT INTO {prefix}user_access_grants (id, user_id, type, granted_by, reason, created_at) VALUES (lower(hex(randomblob(16))), :user_id, 'internal', :actor, :reason, unixepoch())",
					},
				],
			},
			{
				id: "grant_all_access",
				label: "Grant all-access",
				entity: "user",
				target_table: "users",
				description: "Grant full access to all features (e.g. for investors).",
				inputs: [
					{ name: "user_id", type: "user_id", required: true, from_row: "id" },
					{
						name: "reason",
						type: "text",
						required: true,
						placeholder: "e.g. investor grant",
					},
				],
				steps: [
					{
						sql: "INSERT INTO {prefix}user_access_grants (id, user_id, type, granted_by, reason, created_at) VALUES (lower(hex(randomblob(16))), :user_id, 'all_access', :actor, :reason, unixepoch())",
					},
				],
			},
			{
				id: "grant_extra_language",
				label: "+1 language forever",
				entity: "user",
				target_table: "users",
				description: "Add one extra target language permanently.",
				inputs: [
					{ name: "user_id", type: "user_id", required: true, from_row: "id" },
					{
						name: "reason",
						type: "text",
						required: false,
						placeholder: "optional note",
					},
				],
				steps: [
					{
						sql: "INSERT INTO {prefix}user_access_grants (id, user_id, type, granted_by, reason, created_at) VALUES (lower(hex(randomblob(16))), :user_id, 'extra_language', :actor, :reason, unixepoch())",
					},
				],
			},
		],
	};
}
