export type Stage = 'dev' | 'prod';

/** No default: guessing the stage could put prod trust into the dev account. */
export function parseStage(value: unknown): Stage {
  if (value === 'dev' || value === 'prod') return value;
  throw new Error('Pass the target stage: -c stage=dev or -c stage=prod');
}
