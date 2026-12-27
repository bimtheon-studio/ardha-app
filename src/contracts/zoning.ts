// Contrat de l'analyse d'urbanisme d'une étude (F-03, première tranche) : la zone de chaque parcelle,
// le document qui s'applique et le lien vers son règlement officiel, les prescriptions et servitudes.
// Les données sont celles du Géoportail de l'urbanisme (GPU), citées avec leur document et leur date
// d'approbation ; les règles lues dans le règlement par un modèle le sont avec leur citation.
import { z } from 'zod';

import { RULE_THEMES } from '../domain/index.ts';
import { route } from './routes.ts';
import { AnalysisStep, known } from './risks.ts';

/** Version du schéma du résultat : un changement incompatible l'augmente, et l'analyse se refait. */
export const ZONING_VERSION = 1;

export const ZoneFamily = z.enum(['U', 'AU', 'A', 'N']);
export type ZoneFamily = z.infer<typeof ZoneFamily>;

export const ZoningZone = z.object({
  /** Document et libellé : deux documents peuvent nommer une zone « UA ». */
  key: z.string(),
  label: z.string(),
  longLabel: z.string().nullable(),
  family: ZoneFamily.nullable(),
  /** `typezone` du standard CNIG, tel que publié (`AUc`, `Nh`…). */
  typeCode: z.string().nullable(),
  documentId: z.string().nullable(),
  /** « AAAAMMJJ » tel que publié. */
  approvedAt: z.string().nullable(),
  /** Règlement écrit, quand le GPU donne son adresse ; jamais reconstruite depuis un nom de fichier. */
  regulationUrl: z.string().nullable(),
  /** Nom du fichier du règlement écrit, et page du document qui le publie, quand il n'a pas de lien propre. */
  regulationFile: z.string().nullable(),
  /** Page du PDF où commence le chapitre de la zone ; absent des analyses d'avant ce repérage. */
  regulationChapter: z.object({ url: z.string(), page: z.number().int().positive() }).nullable().optional(),
  documentPageUrl: z.string().nullable(),
  /**
   * Règles lues par un modèle de langage dans le chapitre de la zone, chacune vérifiée par sa citation ;
   * absentes sans modèle configuré.
   */
  rules: z
    .object({
      model: z.string(),
      url: z.string(),
      /** Propositions écartées : citation introuvable dans le règlement. */
      rejected: z.number().int().min(0),
      items: z.array(z.object({ theme: z.enum(RULE_THEMES), value: z.number().nullable(), unit: z.string().nullable(), quote: z.string(), page: z.number().int().positive() })),
    })
    .nullable()
    .optional(),
  areaM2: z.number(),
});
export type ZoningZone = z.infer<typeof ZoningZone>;

export const ZoningParcel = z.object({
  id: z.string(),
  label: z.string(),
  communeCode: z.string(),
  areaM2: z.number(),
  /** Zones qui couvrent la parcelle, la plus grande part d'abord ; `share` entre 0 et 1. */
  zones: known(z.array(z.object({ key: z.string(), share: z.number() }))),
});

export const ZoningDocument = z.object({
  gpuDocId: z.string(),
  type: z.string().nullable(),
  title: z.string().nullable(),
  partition: z.string().nullable(),
  url: z.string(),
});

export const ZoningConstraint = z.object({
  key: z.string(),
  label: z.string(),
  text: z.string().nullable(),
  /** Code du standard CNIG (type de prescription) ou catégorie de servitude (`ac1`, `pm1`…). */
  code: z.string().nullable(),
  url: z.string().nullable(),
  parcelIds: z.array(z.string()),
});
export type ZoningConstraint = z.infer<typeof ZoningConstraint>;

export const ZoningResult = z.object({
  version: z.literal(ZONING_VERSION),
  communes: z.array(z.object({ code: z.string(), name: z.string().nullable(), rnu: known(z.boolean()) })),
  parcels: z.array(ZoningParcel),
  /** Zones de l'étude, la plus grande surface d'abord. */
  zones: z.array(ZoningZone),
  documents: known(z.array(ZoningDocument)),
  prescriptions: known(z.array(ZoningConstraint)),
  servitudes: known(z.array(ZoningConstraint)),
});
export type ZoningResult = z.infer<typeof ZoningResult>;

export const StudyZoning = z.object({
  status: z.enum(['none', 'queued', 'running', 'ready', 'failed']),
  stale: z.boolean(),
  requestedAt: z.iso.datetime().nullable(),
  computedAt: z.iso.datetime().nullable(),
  error: z.string().nullable(),
  result: ZoningResult.nullable(),
  progress: z.array(AnalysisStep),
  sources: z.array(z.object({ key: z.string(), label: z.string(), url: z.string(), licence: z.string() })),
});
export type StudyZoning = z.infer<typeof StudyZoning>;

const byId = z.object({ id: z.uuid() });

export const zoningRoutes = {
  studyZoning: route({
    method: 'GET',
    path: '/api/studies/:id/zoning',
    summary: 'Urbanisme de l’étude : zones, documents, prescriptions et servitudes',
    body: undefined,
    params: byId,
    response: StudyZoning,
    status: 200,
    authenticated: true,
  }),
  studyZoningRequest: route({
    method: 'POST',
    path: '/api/studies/:id/zoning',
    summary: 'Demande l’analyse d’urbanisme (sans effet si elle est à jour ou en cours, sauf `force`)',
    body: z.object({ force: z.boolean().default(false) }),
    params: byId,
    response: StudyZoning,
    status: 202,
    authenticated: true,
  }),
};
