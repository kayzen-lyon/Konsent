import { KONSENT_PRO } from "../billing/plans";
import { binding } from "../cloudflare";
import { dbConfigured, getSql, isoOrNull, type Sql } from "../db";

/**
 * Konsent Pro : le lien entre un compte Konsent et un compte KAYZEN.
 *
 * L'abonnement se paie et se résilie sur compte.kayzen-lyon.com ; Konsent n'encaisse rien et n'appelle
 * jamais Stripe. Il retient seulement QUEL compte KAYZEN est relié, et jusqu'à quand le droit court.
 *
 * Le droit est lu de Worker à Worker (liaison `COMPTE`, entrée `Droits`) : ni adresse publique, ni jeton.
 * Compte injoignable : le dernier droit connu tient encore `GRACE_DAYS` jours après son terme. Le compte
 * répond « aucun droit » : l'effet est immédiat.
 */
export const GRACE_DAYS = 3;

/** Copie exacte de `db/schema.sql` (contrôlé par `scripts/test-pro.mjs`), créée au premier accès. */
export const LINK_TABLE_DDL =
  "create table if not exists kayzen_links (\n  account_id uuid primary key references accounts (id) on delete cascade,\n  compte_id  text not null unique,\n  pro_until  timestamptz,\n  pro_offre  text,\n  checked_at timestamptz,\n  created_at timestamptz not null default now()\n)";

let ensured: Promise<void> | null = null;

export function ensureLinkTable(sql: Sql): Promise<void> {
  ensured ??= sql.query(LINK_TABLE_DDL).then(
    () => undefined,
    (error: unknown) => {
      ensured = null;
      console.error("Table kayzen_links non créée.", error);
    },
  );
  return ensured;
}

export interface Droit {
  connu: boolean;
  droit: boolean;
  fin: string | null;
  par_offre: string | null;
}

interface CompteBinding {
  droit(compte: string, offre: string): Promise<Droit>;
}

export interface ProStatus {
  linked: boolean;
  active: boolean;
  until: string | null;
  offre: string | null;
}

const NONE: ProStatus = { linked: false, active: false, until: null, offre: null };

/** `null` : le compte n'a pas répondu, on ne conclut rien. */
async function askDroit(compteId: string): Promise<Droit | null> {
  const compte = binding<CompteBinding>("COMPTE");
  if (!compte) return null;
  try {
    const d = await compte.droit(compteId, KONSENT_PRO.offre);
    return typeof d?.droit === "boolean" ? d : null;
  } catch (error) {
    console.error("Droit Konsent Pro non lu.", error);
    return null;
  }
}

/** Date de fin à enregistrer. Un droit sans terme reçoit une date lointaine. */
export function untilOf(d: Droit): string | null {
  return d.droit ? (d.fin ?? "2999-12-31T00:00:00.000Z") : null;
}

export function isActive(until: string | null, now: number = Date.now()): boolean {
  if (!until) return false;
  const end = Date.parse(until);
  return Number.isFinite(end) && end + GRACE_DAYS * 86_400_000 > now;
}

/** Faut-il redemander le droit ? Souvent sans droit (achat en cours), rarement avec. */
export function isStale(checkedAt: string | null, active: boolean, now: number = Date.now()): boolean {
  if (!checkedAt) return true;
  return now - Date.parse(checkedAt) > (active ? 60 * 60_000 : 30_000);
}

async function refresh(sql: Sql, accountId: string, compteId: string): Promise<Droit | null> {
  const d = await askDroit(compteId);
  if (!d) return null;
  await sql`
    update kayzen_links
    set pro_until = ${untilOf(d)}, pro_offre = ${d.par_offre}, checked_at = now()
    where account_id = ${accountId}`;
  return d;
}

export async function proStatus(accountId: string, options: { force?: boolean } = {}): Promise<ProStatus> {
  if (!dbConfigured()) return NONE;
  try {
    const sql = getSql();
    await ensureLinkTable(sql);
    const rows = await sql`select * from kayzen_links where account_id = ${accountId} limit 1`;
    const row = rows[0];
    if (!row) return NONE;
    let until = isoOrNull(row["pro_until"]);
    let offre = (row["pro_offre"] as string | null) ?? null;
    if (options.force || isStale(isoOrNull(row["checked_at"]), isActive(until))) {
      const d = await refresh(sql, accountId, String(row["compte_id"]));
      if (d) {
        until = untilOf(d);
        offre = d.par_offre;
      }
    }
    return { linked: true, active: isActive(until), until, offre };
  } catch (error) {
    // Une panne ici ne doit jamais fermer l'espace gratuit.
    console.error("État Konsent Pro non lu.", error);
    return NONE;
  }
}

/** Relie un compte KAYZEN à un compte Konsent. Un compte KAYZEN n'en sert qu'un : le lien se déplace. */
export async function linkCompte(accountId: string, compteId: string): Promise<ProStatus> {
  const sql = getSql();
  await ensureLinkTable(sql);
  await sql.transaction([
    sql`delete from kayzen_links where compte_id = ${compteId} and account_id <> ${accountId}`,
    sql`
      insert into kayzen_links (account_id, compte_id) values (${accountId}, ${compteId})
      on conflict (account_id) do update
      set compte_id = excluded.compte_id,
          pro_until = case when kayzen_links.compte_id = excluded.compte_id then kayzen_links.pro_until end,
          pro_offre = case when kayzen_links.compte_id = excluded.compte_id then kayzen_links.pro_offre end`,
  ]);
  return proStatus(accountId, { force: true });
}

/**
 * Relecture des droits en cours, à chaque passage du cron : un abonné qui n'ouvre jamais son espace
 * garde ses volumes au renouvellement, et les perd à la résiliation.
 */
export async function refreshProLinks(limit = 40): Promise<number> {
  if (!dbConfigured() || !binding("COMPTE")) return 0;
  const sql = getSql();
  await ensureLinkTable(sql);
  const rows = await sql`
    select account_id, compte_id from kayzen_links
    where pro_until is not null
      and (checked_at < now() - interval '12 hours'
           or (pro_until < now() + interval '1 hour' and checked_at < now() - interval '30 minutes'))
    order by checked_at asc limit ${limit}`;
  let done = 0;
  for (const row of rows) {
    if (await refresh(sql, String(row["account_id"]), String(row["compte_id"]))) done += 1;
  }
  return done;
}
