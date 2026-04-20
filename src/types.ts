export interface User {
	id: string;
	email: string;
	created_at: number;
}

export interface UserRole {
	user_id: string;
	role: string;
	assigned_at: number;
}

export interface UserSubscription {
	id: string;
	user_id: string;
	plan: string;
	status: "active" | "canceled" | "expired" | string;
	started_at: number;
	ends_at: number | null;
}

export interface UserPurchase {
	id: string;
	user_id: string;
	sku: string;
	paid_amount: number;
	currency: string;
	purchased_at: number;
}

export interface AccessGrant {
	id: string;
	user_id: string;
	type: string;
	granted_by: string;
	reason: string | null;
	expires_at: number | null;
	revoked_at: number | null;
	created_at: number;
}

export interface ResolvedAccess {
	flags: { internal: boolean; all_access: boolean; [key: string]: boolean };
	limits: { target_languages_max: number; [key: string]: number };
	roles: string[];
	plan: { name: string; status: string } | null;
	reasons: string[];
}

export interface YetkiPolicy {
	default_limits?: { target_languages_max?: number; [k: string]: number | undefined };
	plan_limits?: { [plan: string]: { target_languages_max?: number } };
}

export interface YetkiAdapter {
	init(): Promise<void>;
	getUser(userId: string): Promise<User | null>;
	getRoles(userId: string): Promise<UserRole[]>;
	getActiveSubscription(userId: string): Promise<UserSubscription | null>;
	getActiveGrants(userId: string): Promise<AccessGrant[]>;
}
