import fs from 'node:fs';
import type { Core } from '@strapi/strapi';

const TOKEN_NAME = 'domain-service';
const PILOT = 'Organização piloto';
const EXTERNAL = 'Organização externa';

export default {
  register() {},

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await ensureAdmin(strapi);
    const pilot = await ensureOrganisation(strapi, PILOT);
    await ensureOrganisation(strapi, EXTERNAL);
    await ensureSampleRecording(strapi, pilot.documentId);
    await ensureApiToken(strapi);
  },
};

async function ensureAdmin(strapi: Core.Strapi) {
  const email = process.env.SEED_ADMIN_EMAIL || 'admin@registosom.local';
  const password = process.env.SEED_ADMIN_PASSWORD || 'AdminPiloto!2026';
  const existing = await strapi.db.query('admin::user').findOne({ where: { email } });
  if (existing) return;
  const role = await strapi.db.query('admin::role').findOne({ where: { code: 'strapi-super-admin' } });
  await strapi.service('admin::user').create({
    email,
    firstname: 'Admin',
    lastname: 'Piloto',
    password,
    isActive: true,
    roles: role ? [role.id] : [],
  });
}

async function ensureOrganisation(strapi: Core.Strapi, name: string) {
  const found = await strapi.documents('api::organisation.organisation').findMany({
    filters: { name: { $eq: name } },
  });
  if (found[0]) return found[0];
  return strapi.documents('api::organisation.organisation').create({
    data: { name },
  });
}

async function ensureSampleRecording(strapi: Core.Strapi, organisationDocumentId: string) {
  const found = await strapi.documents('api::recording.recording').findMany({
    filters: { title: { $eq: 'Amostra piloto' } },
  });
  if (found[0]) return;
  await strapi.documents('api::recording.recording').create({
    data: {
      title: 'Amostra piloto',
      artist: 'Artista piloto',
      versionLabel: 'estúdio',
      origin: 'laboratório',
      authorizationStatus: 'missing',
      purpose: 'Avaliação experimental do motor ACR.',
      restrictions: 'Não usar fora do laboratório.',
      organisation: { documentId: organisationDocumentId },
    },
  });
}

async function ensureApiToken(strapi: Core.Strapi) {
  const tokenPath = process.env.STRAPI_TOKEN_PATH || '/shared/api-token';
  if (fs.existsSync(tokenPath) && fs.readFileSync(tokenPath, 'utf8').trim()) return;
  const existing = await strapi.db.query('admin::api-token').findMany({ where: { name: TOKEN_NAME } });
  for (const token of existing) {
    await strapi.db.query('admin::api-token').delete({ where: { id: token.id } });
  }
  const created = await strapi.service('admin::api-token').create({
    name: TOKEN_NAME,
    description: 'Serviço de domínio e worker ACR',
    type: 'full-access',
    kind: 'content-api',
    lifespan: null,
  });
  fs.mkdirSync(requireDir(tokenPath), { recursive: true });
  fs.writeFileSync(tokenPath, created.accessKey, { mode: 0o600 });
}

function requireDir(filePath: string) {
  return filePath.split(/[\\/]/).slice(0, -1).join('/') || '/';
}
