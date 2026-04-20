import type { Database } from "bun:sqlite";

interface D1Statement {
	bind(...values: unknown[]): D1Statement;
	first<T = Record<string, unknown>>(): Promise<T | null>;
	all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
	run(): Promise<{ meta: { changes: number } }>;
}

interface D1Like {
	prepare(sql: string): D1Statement;
	exec(sql: string): Promise<unknown>;
}

export function d1FromSqlite(db: Database): D1Like {
	return {
		prepare(sql: string): D1Statement {
			const stmt = db.prepare(sql);
			let bound: unknown[] = [];
			const wrap: D1Statement = {
				bind(...values: unknown[]) {
					bound = values;
					return wrap;
				},
				async first<T>() {
					const row = stmt.get(...(bound as [])) as T | null;
					return row ?? null;
				},
				async all<T>() {
					const results = stmt.all(...(bound as [])) as T[];
					return { results };
				},
				async run() {
					const r = stmt.run(...(bound as [])) as { changes: number };
					return { meta: { changes: r.changes ?? 0 } };
				},
			};
			return wrap;
		},
		async exec(sql: string) {
			db.run(sql);
		},
	};
}
