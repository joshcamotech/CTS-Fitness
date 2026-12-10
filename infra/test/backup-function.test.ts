import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';

// The function is plain JavaScript outside the TypeScript build.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const backup = require(path.join(__dirname, '..', '..', 'backup', 'index.js'));

const env = {
  STAGE: 'dev',
  BACKUP_BUCKET: 'bucket',
  DATABASE_URL_PARAMETER: 'url',
  CA_CERT_PARAMETER: 'ca',
};
const parameters: Record<string, string> = {
  url: 'postgresql://backup.ref:p%40ss@pooler.example.com:5432/postgres',
  ca: 'certificate',
};

const run = (overrides: object = {}) => {
  const uploads: unknown[] = [];
  const lines: string[] = [];
  const result = backup.runBackup({
    env,
    getParameter: async (name: string) => parameters[name],
    dump: async () => {},
    fileSize: () => 1024,
    upload: async (upload: unknown) => uploads.push(upload),
    now: new Date('2026-12-10T16:00:00.000Z'),
    log: (line: string) => lines.push(line),
    ...overrides,
  });
  return { result, uploads, lines };
};

test('splits the URL so the password is not a command argument', () => {
  const connection = backup.connectionEnv(parameters.url);
  assert.equal(connection.PGUSER, 'backup.ref');
  assert.equal(connection.PGPASSWORD, 'p@ss');
  assert.equal(connection.PGPORT, '5432');
  assert.ok(!backup.dumpArgs('/tmp/x').join(' ').includes('p@ss'));
});

test('a bad URL is rejected without echoing it', () => {
  for (const bad of ['secret', 'https://u:secret@host', 'postgresql://secret@host']) {
    assert.throws(
      () => backup.connectionEnv(bad),
      (error: Error) => !error.message.includes('secret'),
    );
  }
});

test('dumps both the app data and the auth users', () => {
  const args = backup.dumpArgs('/tmp/x');
  assert.ok(args.includes('--schema=public'));
  assert.ok(args.includes('--schema=auth'));
});

test('uploads under a dated key, then records success', async () => {
  const { result, uploads, lines } = run();
  await result;
  assert.equal(uploads.length, 1);
  assert.equal(
    (uploads[0] as { key: string }).key,
    'database/2026/12/cts-2026-12-10T16-00-00-000Z.dump',
  );
  assert.equal(JSON.parse(lines[0]).Success, 1);
});

test('records no success when the dump is empty or the upload fails', async () => {
  for (const failure of [
    { fileSize: () => 0 },
    {
      upload: async () => {
        throw new Error('denied');
      },
    },
  ]) {
    const { result, lines } = run(failure);
    await assert.rejects(result);
    assert.equal(lines.length, 0);
  }
});
