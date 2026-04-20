import { describe, expect, it } from "bun:test";
import { computeAccess } from "./resolver.js";
import type { AccessGrant, UserRole, UserSubscription } from "./types.js";

function grant(overrides: Partial<AccessGrant> = {}): AccessGrant {
	return {
		id: overrides.id ?? "g1",
		user_id: "u1",
		type: overrides.type ?? "internal",
		granted_by: "admin@example.com",
		reason: null,
		expires_at: null,
		revoked_at: null,
		created_at: 0,
		...overrides,
	};
}

describe("computeAccess", () => {
	it("returns defaults for a user with nothing", () => {
		const r = computeAccess([], null, []);
		expect(r.flags.internal).toBe(false);
		expect(r.flags.all_access).toBe(false);
		expect(r.limits.target_languages_max).toBe(1);
		expect(r.roles).toEqual([]);
		expect(r.plan).toBeNull();
	});

	it("sets flags.internal when an internal grant is present", () => {
		const r = computeAccess([], null, [grant({ type: "internal" })]);
		expect(r.flags.internal).toBe(true);
		expect(r.reasons.some((s) => s.startsWith("grant:internal"))).toBe(true);
	});

	it("internal grant overrides target_languages_max to Infinity", () => {
		const r = computeAccess([], null, [grant({ type: "internal" })]);
		expect(r.limits.target_languages_max).toBe(Number.POSITIVE_INFINITY);
		expect(r.reasons).toContain("override:internal");
	});

	it("all_access grant also overrides to Infinity", () => {
		const r = computeAccess([], null, [grant({ type: "all_access" })]);
		expect(r.flags.all_access).toBe(true);
		expect(r.limits.target_languages_max).toBe(Number.POSITIVE_INFINITY);
	});

	it("stacks extra_language grants additively on top of the default", () => {
		const r = computeAccess([], null, [
			grant({ id: "a", type: "extra_language" }),
			grant({ id: "b", type: "extra_language" }),
			grant({ id: "c", type: "extra_language" }),
		]);
		expect(r.limits.target_languages_max).toBe(4);
		expect(r.reasons).toContain("grants:extra_language*3");
	});

	it("extra_language grants do not exceed the internal override", () => {
		const r = computeAccess([], null, [
			grant({ id: "a", type: "extra_language" }),
			grant({ id: "b", type: "internal" }),
		]);
		expect(r.limits.target_languages_max).toBe(Number.POSITIVE_INFINITY);
	});

	it("applies plan_limits from policy when the user has that plan", () => {
		const sub: UserSubscription = {
			id: "s1",
			user_id: "u1",
			plan: "pro",
			status: "active",
			started_at: 0,
			ends_at: null,
		};
		const r = computeAccess([], sub, [], {
			plan_limits: { pro: { target_languages_max: 5 } },
		});
		expect(r.limits.target_languages_max).toBe(5);
		expect(r.plan).toEqual({ name: "pro", status: "active" });
		expect(r.reasons).toContain("plan:pro.target_languages_max=5");
	});

	it("respects custom default_limits", () => {
		const r = computeAccess([], null, [], {
			default_limits: { target_languages_max: 3 },
		});
		expect(r.limits.target_languages_max).toBe(3);
	});

	it("extra_language stacks on top of plan_limits", () => {
		const sub: UserSubscription = {
			id: "s1",
			user_id: "u1",
			plan: "pro",
			status: "active",
			started_at: 0,
			ends_at: null,
		};
		const r = computeAccess([], sub, [grant({ type: "extra_language" })], {
			plan_limits: { pro: { target_languages_max: 5 } },
		});
		expect(r.limits.target_languages_max).toBe(6);
	});

	it("passes through unknown grant types as flags", () => {
		const r = computeAccess([], null, [grant({ type: "beta_program" })]);
		expect(r.flags.beta_program).toBe(true);
	});

	it("projects roles to a flat array", () => {
		const roles: UserRole[] = [
			{ user_id: "u1", role: "user", assigned_at: 0 },
			{ user_id: "u1", role: "admin", assigned_at: 0 },
		];
		const r = computeAccess(roles, null, []);
		expect(r.roles).toEqual(["user", "admin"]);
	});
});
