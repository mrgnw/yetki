# Yetki

Yetki resolves product entitlements from local plan, role, and grant records. It returns feature flags, usage limits, roles, the selected plan, and reasons for the decision. The D1-compatible database adapter runs locally through the in-memory SQLite adapter in `src/_test/d1-from-sqlite.ts`.

## Run offline

Have Bun installed before going offline. The commands below were tested with Bun 1.3.12. Run them from the repository root. Bun supplies both the TypeScript runtime and SQLite, so the example and tests require zero package installs.

```sh
bun - <<'TS'
import { Database } from 'bun:sqlite';
import { d1FromSqlite } from './src/_test/d1-from-sqlite.ts';
import { d1Adapter } from './src/db/d1.ts';
import { resolveAccess } from './src/index.ts';

const db = new Database(':memory:');
const adapter = d1Adapter(d1FromSqlite(db));
await adapter.init();

db.run('INSERT INTO yetki_grants (id, user_id, type, granted_by) VALUES (?, ?, ?, ?)', [
	'grant-demo', 'user-demo', 'extra_language', 'fixture-operator',
]);

const access = await resolveAccess(adapter, 'user-demo');
console.log(access.limits.target_languages_max, access.reasons);
db.close();
TS
```

The example prints a limit of `2` and the reasons `grant:extra_language#grant-de` and `grants:extra_language*1`.

## Run tests

```sh
bun test
```

The suite covers the resolver and its SQLite-backed adapter, including grant expiry, revocation, and stacking. All records use invented identifiers. The adapter uses `user_id` as the key for entitlement records.

## Optional type check and build

The compiler is pinned in `pnpm-lock.yaml`. For these two commands, bring pnpm and a populated package store. Run `pnpm fetch` while online before moving the store to an offline machine.

```sh
pnpm install --offline --frozen-lockfile
pnpm check
pnpm build
```

`pnpm build` emits JavaScript and declarations into `dist/`.

## License

[MIT](LICENSE)
