import { describe, expect, it } from "bun:test";
import { Database } from "bun:sqlite";
import { d1Adapter } from "./db/d1.js";
import { resolveAccess } from "./resolver.js";
import { d1FromSqlite } from "./_test/d1-from-sqlite.js";

describe("yetki ↔ d1dash integration", () => {
	it("full flow: init, apply mark_internal action SQL, resolver reflects the flag", async () => {
		const sqlite = new Database(":memory:");
		const d1 = d1FromSqlite(sqlite);
		const adapter = d1Adapter(d1);
		await adapter.init();

		const mod = sqlite
			.query("SELECT descriptor_json FROM _d1dash_modules WHERE name='yetki'")
			.get() as { descriptor_json: string };
		const descriptor = JSON.parse(mod.descriptor_json) as {
			prefix: string;
			actions: Array<{
				id: string;
				steps: Array<{ sql: string }>;
				inputs: Array<{ name: string; from_row?: string }>;
			}>;
		};

		const markInternal = descriptor.actions.find((a) => a.id === "mark_internal");
		expect(markInternal).toBeTruthy();

		const templateSQL = markInternal!.steps[0].sql;
		const params: Record<string, string> = { user_id: "u-42", reason: "team member" };
		const actor = "op@example.com";
		const binds: unknown[] = [];
		const bound = templateSQL
			.replaceAll("{prefix}", descriptor.prefix)
			.replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, (_m, name: string) => {
				if (name === "actor") {
					binds.push(actor);
				} else {
					binds.push(params[name]);
				}
				return "?";
			});
		sqlite.prepare(bound).run(...binds);

		const row = sqlite
			.query("SELECT type, granted_by FROM yetki_grants WHERE user_id = ?")
			.get("u-42") as { type: string; granted_by: string };
		expect(row.type).toBe("internal");
		expect(row.granted_by).toBe(actor);

		const access = await resolveAccess(adapter, "u-42");
		expect(access.flags.internal).toBe(true);
		expect(access.limits.target_languages_max).toBe(Number.POSITIVE_INFINITY);
		expect(access.reasons.some((r) => r.startsWith("grant:internal"))).toBe(true);
	});

	it("grant_extra_language action stacks on subsequent resolves", async () => {
		const sqlite = new Database(":memory:");
		const adapter = d1Adapter(d1FromSqlite(sqlite));
		await adapter.init();

		for (let i = 0; i < 3; i++) {
			sqlite
				.prepare(
					"INSERT INTO yetki_grants (id, user_id, type, granted_by, reason, created_at) VALUES (?, ?, 'extra_language', 'op@test', NULL, unixepoch())",
				)
				.run(`g${i}`, "u-7");
		}

		const access = await resolveAccess(adapter, "u-7");
		expect(access.limits.target_languages_max).toBe(4);
	});
});
