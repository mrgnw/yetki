import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { d1Adapter, type D1AdapterOptions } from "./d1.js";
import { d1FromSqlite } from "../_test/d1-from-sqlite.js";

function setup(options: D1AdapterOptions = {}) {
	const sqlite = new Database(":memory:");
	const d1 = d1FromSqlite(sqlite);
	const adapter = d1Adapter(d1, options);
	return { sqlite, d1, adapter };
}

describe("d1Adapter.init()", () => {
	it("creates the three entitlement tables and can run twice", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();
		await adapter.init();

		const rows = sqlite
			.query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
			.all() as { name: string }[];
		expect(rows.map((row) => row.name)).toEqual([
			"yetki_grants",
			"yetki_roles",
			"yetki_subscriptions",
		]);
	});

	it("honors a custom tablePrefix for schema creation and reads", async () => {
		const { sqlite, adapter } = setup({ tablePrefix: "app_" });
		await adapter.init();
		sqlite.run("INSERT INTO app_roles (user_id, role) VALUES (?, ?)", ["u1", "editor"]);

		const rows = sqlite
			.query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
			.all() as { name: string }[];
		expect(rows.map((row) => row.name)).toEqual(["app_grants", "app_roles", "app_subscriptions"]);
		expect((await adapter.getRoles("u1")).map((role) => role.role)).toEqual(["editor"]);
	});
});


describe("d1Adapter.getActiveGrants()", () => {
	function insertGrant(
		sqlite: Database,
		g: {
			id: string;
			user_id: string;
			type: string;
			expires_at?: number | null;
			revoked_at?: number | null;
		},
	) {
		sqlite
			.prepare(
				"INSERT INTO yetki_grants (id, user_id, type, granted_by, reason, expires_at, revoked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.run(
				g.id,
				g.user_id,
				g.type,
				"fixture-admin",
				null,
				g.expires_at ?? null,
				g.revoked_at ?? null,
				0,
			);
	}

	it("returns only non-revoked, non-expired grants for the user", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();

		const past = Math.floor(Date.now() / 1000) - 60;
		insertGrant(sqlite, { id: "a", user_id: "u1", type: "internal" });
		insertGrant(sqlite, { id: "b", user_id: "u1", type: "all_access", revoked_at: 1 });
		insertGrant(sqlite, { id: "c", user_id: "u1", type: "extra_language", expires_at: past });
		insertGrant(sqlite, { id: "d", user_id: "u2", type: "internal" });

		const grants = await adapter.getActiveGrants("u1");
		expect(grants.length).toBe(1);
		expect(grants[0].id).toBe("a");
	});
});

describe("d1Adapter.getActiveSubscription()", () => {
	it("returns the active subscription if present, null otherwise", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();

		expect(await adapter.getActiveSubscription("u1")).toBeNull();

		sqlite
			.prepare(
				"INSERT INTO yetki_subscriptions (id, user_id, plan, status, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)",
			)
			.run("s1", "u1", "pro", "active", 100, null);

		const sub = await adapter.getActiveSubscription("u1");
		expect(sub?.plan).toBe("pro");
		expect(sub?.status).toBe("active");
	});

	it("ignores canceled subscriptions", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();
		sqlite
			.prepare(
				"INSERT INTO yetki_subscriptions (id, user_id, plan, status, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)",
			)
			.run("s1", "u1", "pro", "canceled", 100, null);

		expect(await adapter.getActiveSubscription("u1")).toBeNull();
	});
});

describe("d1Adapter.getRoles()", () => {
	it("returns the user's roles as rows", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();
		sqlite
			.prepare("INSERT INTO yetki_roles (user_id, role, assigned_at) VALUES (?, ?, ?)")
			.run("u1", "admin", 101);
		sqlite
			.prepare("INSERT INTO yetki_roles (user_id, role, assigned_at) VALUES (?, ?, ?)")
			.run("u1", "editor", 101);

		const roles = await adapter.getRoles("u1");
		expect(roles.map((r) => r.role).sort()).toEqual(["admin", "editor"]);
	});
});
