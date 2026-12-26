import type { WindowCoordinatorDO } from './coordinator';

export interface Env {
  DB: D1Database;
  ASSETS_BUCKET: R2Bucket;
  COORDINATOR: DurableObjectNamespace<WindowCoordinatorDO>;
  ADMIN_TOKEN?: string;
}
