import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { d1Adapter } from "./db/d1.js";
import { resolveAccess } from "./index.js";
import { d1FromSqlite } from "./_test/d1-from-sqlite.js";

describe("entitlements backed by local SQLite", () => {
	it("resolves a local internal grant", async () => {
		const sqlite = new Database(":memory:");
		const adapter = d1Adapter(d1FromSqlite(sqlite));
		await adapter.init();

		sqlite.run("INSERT INTO yetki_grants (id, user_id, type, granted_by) VALUES (?, ?, ?, ?)", [
			"g-internal",
			"u-42",
			"internal",
			"fixture-operator",
		]);

		const access = await resolveAccess(adapter, "u-42");
		expect(access.flags.internal).toBe(true);
		expect(access.limits.target_languages_max).toBe(Number.POSITIVE_INFINITY);
		expect(access.reasons).toContain("override:internal");
	});

	it("stacks local extra-language grants", async () => {
		const sqlite = new Database(":memory:");
		const adapter = d1Adapter(d1FromSqlite(sqlite));
		await adapter.init();

		const insert = sqlite.prepare(
			"INSERT INTO yetki_grants (id, user_id, type, granted_by) VALUES (?, ?, 'extra_language', 'fixture-operator')",
		);
		for (let i = 0; i < 3; i++) {
			insert.run(`g${i}`, "u-7");
		}

		const access = await resolveAccess(adapter, "u-7");
		expect(access.limits.target_languages_max).toBe(4);
	});
});
