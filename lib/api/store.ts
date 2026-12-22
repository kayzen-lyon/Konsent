import type { ApiKeyRecord } from "./keys";
import type { Scope } from "./registry";
import { KONSENT_PRO } from "../billing/plans";
import { GRACE_DAYS, ensureLinkTable } from "../pro";
import { dbConfigured, getSql, iso, isoOrNull, type Sql } from "../db";

/**
 * Persistance des clés, de leur consommation et du journal d'appels.
 *
 * Optionnelle, comme le reste de la couche de stockage : sans configuration,
 * les clés sont inertes et l'application se comporte exactement comme
 * aujourd'hui. Le produit le dit plutôt que d'échouer en silence.
 */

export interface UsageWindow {
  /** Appels comptés sur les 30 derniers jours. */
  used: number;
  quota: number;
  remaining: number;
}

export interface CallRecord {
  keyId: string | null;
  orgId: string | null;
  path: string;
  method: string;
  status: number;
  /** Motif de refus, le cas échéant. Le journal doit dire pourquoi, pas seulement quoi. */
  refusal: string | null;
  at: string;
}

export interface ApiKeyStore {
  readonly available: true;
  findByFingerprint(fingerprint: string): Promise<ApiKeyRecord | null>;
  create(input: {
    orgId: string;
    label: string;
    hint: string;
    fingerprint: string;
    scopes: readonly Scope[];
    monthlyQuota: number;
  }): Promise<ApiKeyRecord>;
  revoke(id: string): Promise<void>;
  /** Consommation glissante sur 30 jours. */
  usage(record: ApiKeyRecord): Promise<UsageWindow>;
  /**
   * Journal d'appels, en ajout seul (§14.3 : `audit_log`).
   *
   * Il porte l'identifiant de la clé, jamais son secret ni son empreinte :
   * un journal qui contiendrait de quoi rejouer un appel serait un second
   * coffre à protéger.
   */
  record(call: CallRecord): Promise<void>;
  touch(id: string, at: string): Promise<void>;
  /** Clés d'une organisation, révoquées comprises, des plus récentes aux plus anciennes. */
  listForOrg(orgId: string): Promise<readonly ApiKeyRecord[]>;
  /**
   * Révoque une clé SI elle appartient à l'organisation. Renvoie `false`
   * sinon : un identifiant deviné ne révoque pas la clé d'un autre compte.
   */
  revokeOwned(id: string, orgId: string): Promise<boolean>;
}

export interface ApiKeyStoreUnavailable {
  readonly available: false;
  readonly reason: string;
}


/**
 * Tables des clés, créées par l'application elle-même au premier accès, une fois par instance, avec
 * sa propre connexion. Copie exacte des « create table / index if not exists » de `db/schema.sql`
 * (contrôlé par `scripts/test-api.mjs`) : jamais d'alter ni de drop. Le déclencheur d'immuabilité
 * de `api_calls` reste du ressort du schéma complet. Un échec n'est pas mémorisé : nouvel essai au
 * prochain appel, et l'erreur d'origine remonte comme avant.
 */
export const KEY_TABLES_DDL: readonly string[] = [
  "create table if not exists api_keys (\n  id            uuid primary key default gen_random_uuid(),\n  org_id        uuid not null references accounts (id) on delete cascade,\n  label         text not null,\n  hint          text not null,\n  fingerprint   text not null unique,\n  scopes        text[] not null default '{}',\n  monthly_quota integer not null default 1000 check (monthly_quota >= 0),\n  created_at    timestamptz not null default now(),\n  last_used_at  timestamptz,\n  revoked_at    timestamptz\n)",
  "create index if not exists api_keys_org_idx on api_keys (org_id)",
  "create index if not exists api_keys_active_idx on api_keys (revoked_at) where revoked_at is null",
  "create table if not exists api_calls (\n  id       bigserial primary key,\n  key_id   uuid references api_keys (id) on delete set null,\n  org_id   uuid references accounts (id) on delete set null,\n  path     text not null,\n  method   text not null,\n  status   integer not null,\n  refusal  text,\n  at       timestamptz not null default now()\n)",
  "create index if not exists api_calls_key_at_idx on api_calls (key_id, at desc)",
  "create index if not exists api_calls_at_idx on api_calls (at)",
];

let ensured: Promise<void> | null = null;

export function ensureKeyTables(sql: Sql): Promise<void> {
  ensured ??= (async () => {
    for (const statement of KEY_TABLES_DDL) await sql.query(statement);
    await ensureLinkTable(sql);
  })().catch((error: unknown) => {
    ensured = null;
    console.error("Tables des clés d'API non créées.", error);
  });
  return ensured;
}

/** Le quota écrit à la création est un plancher : Konsent Pro le relève tant que le droit court. */
export function effectiveQuota(stored: number, pro: boolean): number {
  return pro ? Math.max(stored, KONSENT_PRO.apiQuota) : stored;
}

function toRecord(row: Record<string, unknown>): ApiKeyRecord {
  return {
    id: String(row["id"]),
    orgId: String(row["org_id"]),
    label: String(row["label"] ?? ""),
    hint: String(row["hint"] ?? ""),
    fingerprint: String(row["fingerprint"]),
    scopes: (row["scopes"] as Scope[] | null) ?? [],
    monthlyQuota: effectiveQuota(Number(row["monthly_quota"] ?? 0), row["pro"] === true),
    createdAt: iso(row["created_at"]),
    lastUsedAt: isoOrNull(row["last_used_at"]),
    revokedAt: isoOrNull(row["revoked_at"]),
  };
}

class PostgresApiKeyStore implements ApiKeyStore {
  readonly available = true as const;

  constructor(private readonly sql: Sql) {}

  async findByFingerprint(fingerprint: string): Promise<ApiKeyRecord | null> {
    await ensureKeyTables(this.sql);
    const rows = await this.sql`
      select k.*, l.pro_until > now() - make_interval(days => ${GRACE_DAYS}::int) as pro
      from api_keys k left join kayzen_links l on l.account_id = k.org_id
      where k.fingerprint = ${fingerprint} limit 1`;
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async create(input: {
    orgId: string;
    label: string;
    hint: string;
    fingerprint: string;
    scopes: readonly Scope[];
    monthlyQuota: number;
  }): Promise<ApiKeyRecord> {
    await ensureKeyTables(this.sql);
    await this.sql`
      insert into api_keys (org_id, label, hint, fingerprint, scopes, monthly_quota)
      values (${input.orgId}, ${input.label}, ${input.hint}, ${input.fingerprint},
              ${[...input.scopes]}::text[], ${input.monthlyQuota})`;
    // Relue plutôt que renvoyée telle quelle : le quota affiché est le quota appliqué.
    return (await this.findByFingerprint(input.fingerprint))!;
  }

  async revoke(id: string): Promise<void> {
    await ensureKeyTables(this.sql);
    await this.sql`update api_keys set revoked_at = now() where id = ${id}`;
  }

  async usage(record: ApiKeyRecord): Promise<UsageWindow> {
    await ensureKeyTables(this.sql);
    const rows = await this.sql`
      select count(*)::int as used from api_calls
      where key_id = ${record.id} and at >= now() - interval '30 days'`;
    const used = Number(rows[0]?.["used"] ?? 0);
    return {
      used,
      quota: record.monthlyQuota,
      remaining: Math.max(0, record.monthlyQuota - used),
    };
  }

  async record(call: CallRecord): Promise<void> {
    await ensureKeyTables(this.sql);
    await this.sql`
      insert into api_calls (key_id, org_id, path, method, status, refusal, at)
      values (${call.keyId}, ${call.orgId}, ${call.path}, ${call.method}, ${call.status},
              ${call.refusal}, ${call.at})`;
  }

  async touch(id: string, at: string): Promise<void> {
    await ensureKeyTables(this.sql);
    await this.sql`update api_keys set last_used_at = ${at} where id = ${id}`;
  }

  async listForOrg(orgId: string): Promise<readonly ApiKeyRecord[]> {
    await ensureKeyTables(this.sql);
    const rows = await this.sql`
      select k.*, l.pro_until > now() - make_interval(days => ${GRACE_DAYS}::int) as pro
      from api_keys k left join kayzen_links l on l.account_id = k.org_id
      where k.org_id = ${orgId} order by k.created_at desc limit 100`;
    return rows.map(toRecord);
  }

  async revokeOwned(id: string, orgId: string): Promise<boolean> {
    await ensureKeyTables(this.sql);
    // L'identifiant est un uuid : une valeur mal formée ferait échouer la
    // requête au lieu de ne rien trouver.
    if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
    const rows = await this.sql`
      update api_keys set revoked_at = now()
      where id = ${id} and org_id = ${orgId} and revoked_at is null
      returning id`;
    return rows.length > 0;
  }
}

export function getApiKeyStore(): ApiKeyStore | ApiKeyStoreUnavailable {
  if (!dbConfigured()) {
    return {
      available: false,
      reason:
        "Les clés d'API supposent une base : définissez DATABASE_URL. " +
        "Sans elle, les routes restent ouvertes et aucune clé n'est reconnue.",
    };
  }
  return new PostgresApiKeyStore(getSql());
}

/**
 * Implémentation en mémoire, pour les contrôles.
 *
 * Elle n'existe pas pour faire passer les tests plus vite : elle existe pour
 * que la logique d'authentification soit éprouvée sans base, donc à chaque
 * `npm run check`, y compris sur un poste qui n'a aucune configuration.
 */
export function inMemoryApiKeyStore(seed: readonly ApiKeyRecord[] = []): ApiKeyStore & {
  calls: CallRecord[];
} {
  const keys = new Map(seed.map((k) => [k.fingerprint, { ...k }]));
  const calls: CallRecord[] = [];
  let counter = 0;

  return {
    available: true,
    calls,
    async findByFingerprint(fingerprint) {
      return keys.get(fingerprint) ?? null;
    },
    async create(input) {
      counter += 1;
      const record: ApiKeyRecord = {
        id: `mem-${counter}`,
        orgId: input.orgId,
        label: input.label,
        hint: input.hint,
        fingerprint: input.fingerprint,
        scopes: input.scopes,
        monthlyQuota: input.monthlyQuota,
        createdAt: new Date(0).toISOString(),
        lastUsedAt: null,
        revokedAt: null,
      };
      keys.set(record.fingerprint, record);
      return record;
    },
    async revoke(id) {
      for (const record of keys.values()) {
        if (record.id === id) record.revokedAt = new Date(0).toISOString();
      }
    },
    async usage(record) {
      const used = calls.filter((c) => c.keyId === record.id && c.refusal === null).length;
      return {
        used,
        quota: record.monthlyQuota,
        remaining: Math.max(0, record.monthlyQuota - used),
      };
    },
    async record(call) {
      calls.push(call);
    },
    async touch(id, at) {
      for (const record of keys.values()) {
        if (record.id === id) record.lastUsedAt = at;
      }
    },
    async listForOrg(orgId) {
      return [...keys.values()].filter((k) => k.orgId === orgId).reverse();
    },
    async revokeOwned(id, orgId) {
      for (const record of keys.values()) {
        if (record.id === id && record.orgId === orgId && !record.revokedAt) {
          record.revokedAt = new Date(0).toISOString();
          return true;
        }
      }
      return false;
    },
  };
}
