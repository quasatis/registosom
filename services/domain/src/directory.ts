import bcrypt from "bcryptjs";
import { asJson, newId, query, type SqlRow } from "./db.js";
import { listOrganisations } from "./strapi.js";

const LAB_THRESHOLDS = {
  minPeaks: 6,
  minVotes: 8,
  uniquenessRatio: 1.5,
  minAlignmentConcentration: 0.35,
};

const USERS = [
  { email: "gestor@registosom.local", name: "Gestor piloto", passwordEnv: "SEED_GESTOR_PASSWORD", fallback: "GestorPiloto!2026", org: "Organização piloto", role: "gestor_repertorio" },
  { email: "auditor@registosom.local", name: "Auditor piloto", passwordEnv: "SEED_AUDITOR_PASSWORD", fallback: "AuditorPiloto!2026", org: "Organização piloto", role: "auditor" },
  { email: "admin.portal@registosom.local", name: "Administrador do portal", passwordEnv: "SEED_PORTAL_ADMIN_PASSWORD", fallback: "AdminPortal!2026", org: "Organização piloto", role: "administrador" },
  { email: "externo@registosom.local", name: "Gestor externo", passwordEnv: "SEED_EXTERNO_PASSWORD", fallback: "ExternoPiloto!2026", org: "Organização externa", role: "gestor_repertorio" },
];

export async function syncDirectory(): Promise<void> {
  const organisations = await listOrganisations();
  for (const organisation of organisations) {
    const existing = await query<SqlRow>("SELECT id FROM organisation_ref WHERE document_id = ?", [organisation.documentId]);
    if (existing.length === 0) {
      await query("INSERT INTO organisation_ref (id, document_id, display_name, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))", [
        newId(),
        organisation.documentId,
        organisation.name,
      ]);
    } else {
      await query("UPDATE organisation_ref SET display_name = ? WHERE document_id = ?", [organisation.name, organisation.documentId]);
    }
  }
  for (const user of USERS) {
    const password = process.env[user.passwordEnv] || user.fallback;
    const existing = await query<SqlRow>("SELECT id FROM portal_user WHERE email = ?", [user.email]);
    let userId = existing[0]?.id as string | undefined;
    if (!userId) {
      userId = newId();
      const hash = await bcrypt.hash(password, 10);
      await query(
        "INSERT INTO portal_user (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))",
        [userId, user.email, hash, user.name],
      );
    }
    const org = await query<SqlRow>("SELECT id FROM organisation_ref WHERE display_name = ?", [user.org]);
    if (org.length === 0) continue;
    const membership = await query<SqlRow>("SELECT id FROM membership WHERE user_id = ? AND organisation_id = ?", [userId, org[0].id]);
    if (membership.length === 0) {
      await query(
        "INSERT INTO membership (id, user_id, organisation_id, role, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))",
        [newId(), userId, org[0].id, user.role],
      );
    }
    const scenario = await query<SqlRow>("SELECT id FROM recognition_scenario WHERE organisation_id = ? AND name = ?", [org[0].id, "laboratorio"]);
    if (scenario.length === 0) {
      await query(
        `INSERT INTO recognition_scenario
          (id, organisation_id, name, version, thresholds_json, provisional, active, created_at)
         VALUES (?, ?, 'laboratorio', 1, ?, 1, 1, UTC_TIMESTAMP(3))`,
        [newId(), org[0].id, asJson(LAB_THRESHOLDS)],
      );
    }
  }
}
