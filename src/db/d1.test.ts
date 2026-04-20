import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { d1Adapter } from "./d1.js";
import { d1FromSqlite } from "../_test/d1-from-sqlite.js";

function setup(prefix = "") {
	const sqlite = new Database(":memory:");
	const d1 = d1FromSqlite(sqlite);
	const adapter = d1Adapter(d1, { tablePrefix: prefix });
	return { sqlite, d1, adapter };
}

describe("d1Adapter.init()", () => {
	it("creates all yetki tables", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();

		const rows = sqlite
			.query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
			.all() as { name: string }[];
		const names = rows.map((r) => r.name);

		expect(names).toContain("users");
		expect(names).toContain("user_roles");
		expect(names).toContain("user_subscriptions");
		expect(names).toContain("user_purchases");
		expect(names).toContain("user_access_grants");
	});

	it("creates the d1dash registry table and registers yetki", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();

		const mod = sqlite
			.query("SELECT * FROM _d1dash_modules WHERE name = 'yetki'")
			.get() as {
			name: string;
			version: string;
			prefix: string;
			descriptor_json: string;
		} | null;

		expect(mod).not.toBeNull();
		expect(mod?.name).toBe("yetki");
		expect(mod?.prefix).toBe("");

		const descriptor = JSON.parse(mod!.descriptor_json);
		expect(descriptor.name).toBe("yetki");
		expect(descriptor.entity.table).toBe("users");
		expect(descriptor.actions.some((a: { id: string }) => a.id === "mark_internal")).toBe(true);
	});

	it("is idempotent — init twice does not error and upserts descriptor", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();
		await adapter.init();

		const rows = sqlite
			.query("SELECT COUNT(*) AS c FROM _d1dash_modules WHERE name='yetki'")
			.get() as { c: number };
		expect(rows.c).toBe(1);
	});

	it("honors tablePrefix for both yetki tables and the descriptor row", async () => {
		const { sqlite, adapter } = setup("app_");
		await adapter.init();

		const rows = sqlite
			.query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
			.all() as { name: string }[];
		const names = rows.map((r) => r.name);
		expect(names).toContain("app_users");
		expect(names).toContain("app_user_access_grants");
		expect(names).not.toContain("users");

		const mod = sqlite
			.query("SELECT prefix, descriptor_json FROM _d1dash_modules WHERE name='yetki'")
			.get() as { prefix: string; descriptor_json: string };
		expect(mod.prefix).toBe("app_");
		const descriptor = JSON.parse(mod.descriptor_json);
		expect(descriptor.prefix).toBe("app_");
	});
});

describe("d1Adapter.getActiveGrants()", () => {
	async function seedUser(sqlite: Database, userId: string) {
		sqlite
			.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)")
			.run(userId, `${userId}@example.com`, 0);
	}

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
				"INSERT INTO user_access_grants (id, user_id, type, granted_by, reason, expires_at, revoked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.run(
				g.id,
				g.user_id,
				g.type,
				"admin@test",
				null,
				g.expires_at ?? null,
				g.revoked_at ?? null,
				0,
			);
	}

	it("returns only non-revoked, non-expired grants for the user", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();
		await seedUser(sqlite, "u1");
		await seedUser(sqlite, "u2");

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
		sqlite
			.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)")
			.run("u1", "u1@test", 0);

		expect(await adapter.getActiveSubscription("u1")).toBeNull();

		sqlite
			.prepare(
				"INSERT INTO user_subscriptions (id, user_id, plan, status, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)",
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
			.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)")
			.run("u1", "u1@test", 0);
		sqlite
			.prepare(
				"INSERT INTO user_subscriptions (id, user_id, plan, status, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)",
			)
			.run("s1", "u1", "pro", "canceled", 100, null);

		expect(await adapter.getActiveSubscription("u1")).toBeNull();
	});
});

describe("d1Adapter.getRoles() and .getUser()", () => {
	it("round-trips roles and users", async () => {
		const { sqlite, adapter } = setup();
		await adapter.init();
		sqlite
			.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)")
			.run("u1", "u1@test", 100);
		sqlite
			.prepare("INSERT INTO user_roles (user_id, role, assigned_at) VALUES (?, ?, ?)")
			.run("u1", "admin", 101);
		sqlite
			.prepare("INSERT INTO user_roles (user_id, role, assigned_at) VALUES (?, ?, ?)")
			.run("u1", "user", 101);

		const user = await adapter.getUser("u1");
		expect(user?.email).toBe("u1@test");

		const roles = await adapter.getRoles("u1");
		expect(roles.map((r) => r.role).sort()).toEqual(["admin", "user"]);
	});
});
