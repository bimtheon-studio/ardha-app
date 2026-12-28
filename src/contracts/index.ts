export * from './auth.ts';
export * from './feasibility.ts';
export * from './report.ts';
export * from './geo.ts';
export * from './market.ts';
export * from './zoning.ts';
export * from './openapi.ts';
export * from './risks.ts';
export * from './routes.ts';
export * from './studies.ts';
export * from './system.ts';

import { authRoutes } from './auth.ts';
import { feasibilityRoutes } from './feasibility.ts';
import { reportRoutes } from './report.ts';
import { geoRoutes } from './geo.ts';
import { marketRoutes } from './market.ts';
import { zoningRoutes } from './zoning.ts';
import { riskRoutes } from './risks.ts';
import { studyRoutes } from './studies.ts';
import { systemRoutes } from './system.ts';

/** Toutes les routes de l'API. */
export const routes = { ...authRoutes, ...geoRoutes, ...studyRoutes, ...riskRoutes, ...marketRoutes, ...zoningRoutes, ...feasibilityRoutes, ...reportRoutes, ...systemRoutes };
