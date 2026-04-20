export { resolveAccess, computeAccess } from "./resolver.js";
export {
	buildDescriptor,
	YETKI_VERSION,
	DEFAULT_PREFIX,
	DEFAULT_USERS_TABLE,
	DEFAULT_USERS_ID_COLUMN,
	DEFAULT_USERS_DISPLAY_COLUMN,
} from "./descriptor.js";
export type {
	AccessGrant,
	ResolvedAccess,
	UserPurchase,
	UserRole,
	UserSubscription,
	YetkiAdapter,
	YetkiPolicy,
} from "./types.js";
export type {
	DescriptorOptions,
	ModuleAction,
	ModuleDescriptor,
	ModuleInput,
	ModuleWidget,
} from "./descriptor.js";
