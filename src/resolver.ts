import type {
	AccessGrant,
	ResolvedAccess,
	UserRole,
	UserSubscription,
	YetkiAdapter,
	YetkiPolicy,
} from "./types.js";

const DEFAULT_POLICY: Required<Pick<YetkiPolicy, "default_limits">> & YetkiPolicy = {
	default_limits: { target_languages_max: 1 },
};

export async function resolveAccess(
	adapter: YetkiAdapter,
	userId: string,
	policy: YetkiPolicy = {},
): Promise<ResolvedAccess> {
	const [roles, subscription, grants] = await Promise.all([
		adapter.getRoles(userId),
		adapter.getActiveSubscription(userId),
		adapter.getActiveGrants(userId),
	]);

	return computeAccess(roles, subscription, grants, policy);
}

export function computeAccess(
	roles: UserRole[],
	subscription: UserSubscription | null,
	grants: AccessGrant[],
	policy: YetkiPolicy = {},
): ResolvedAccess {
	const reasons: string[] = [];
	const flags: ResolvedAccess["flags"] = { internal: false, all_access: false };

	for (const g of grants) {
		flags[g.type] = true;
		reasons.push(`grant:${g.type}#${g.id.slice(0, 8)}`);
	}

	const defaultLimits = { ...DEFAULT_POLICY.default_limits, ...policy.default_limits };
	const limits: ResolvedAccess["limits"] = {
		target_languages_max: defaultLimits.target_languages_max ?? 1,
	};

	const planName = subscription?.plan ?? null;
	const planLimits = planName ? policy.plan_limits?.[planName] : undefined;
	if (planLimits) {
		for (const [k, v] of Object.entries(planLimits)) {
			if (typeof v === "number") {
				limits[k] = v;
				reasons.push(`plan:${planName}.${k}=${v}`);
			}
		}
	}

	const extraLanguageCount = grants.filter((g) => g.type === "extra_language").length;
	if (extraLanguageCount > 0) {
		limits.target_languages_max += extraLanguageCount;
		reasons.push(`grants:extra_language*${extraLanguageCount}`);
	}

	if (flags.internal || flags.all_access) {
		limits.target_languages_max = Number.POSITIVE_INFINITY;
		reasons.push(flags.internal ? "override:internal" : "override:all_access");
	}

	return {
		flags,
		limits,
		roles: roles.map((r) => r.role),
		plan: subscription ? { name: subscription.plan, status: subscription.status } : null,
		reasons,
	};
}
