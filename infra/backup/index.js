// Nightly database backup: pg_dump to a file, then upload it to S3.
// Plain CommonJS so it can use the AWS SDK that ships in the Lambda image.
'use strict';

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const { promisify } = require('node:util');

// The app's data, and the Supabase Auth users it belongs to.
const SCHEMAS = ['public', 'auth'];
const DUMP_FILE = '/tmp/backup.dump';
const CA_FILE = '/tmp/database-ca.crt';

/**
 * Turns a postgresql:// URL into libpq variables, so the password never appears
 * in a command line. Error messages never include the URL.
 */
function connectionEnv(connectionString) {
  let url;
  try {
    url = new URL(connectionString.trim());
  } catch {
    throw new Error('The database URL parameter is not a valid URL');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('The database URL must start with postgresql://');
  }
  if (!url.hostname || !url.username || !url.password) {
    throw new Error('The database URL needs a user, a password and a host');
  }
  return {
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)) || 'postgres',
  };
}

function objectKey(now) {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  return `database/${stamp.slice(0, 4)}/${stamp.slice(5, 7)}/cts-${stamp}.dump`;
}

function dumpArgs(file) {
  return [
    '--format=custom',
    '--no-password',
    ...SCHEMAS.map((schema) => `--schema=${schema}`),
    `--file=${file}`,
  ];
}

/** CloudWatch Embedded Metric Format: this log line becomes the alarm's metric. */
function successMetric(stage, bytes, now) {
  return JSON.stringify({
    _aws: {
      Timestamp: now.getTime(),
      CloudWatchMetrics: [
        {
          Namespace: 'CTS/Backup',
          Dimensions: [['Stage']],
          Metrics: [{ Name: 'Success', Unit: 'Count' }],
        },
      ],
    },
    Stage: stage,
    Success: 1,
    bytes,
  });
}

async function runBackup({ env, getParameter, dump, fileSize, upload, now, log }) {
  const [connectionString, caCertificate] = await Promise.all([
    getParameter(env.DATABASE_URL_PARAMETER),
    getParameter(env.CA_CERT_PARAMETER),
  ]);

  await dump({ connection: connectionEnv(connectionString), caCertificate });

  const bytes = fileSize(DUMP_FILE);
  if (!bytes) throw new Error('pg_dump produced an empty file');

  const key = objectKey(now);
  await upload({ bucket: env.BACKUP_BUCKET, key, file: DUMP_FILE, bytes });

  // Only reached if the upload worked, so the alarm covers every step.
  log(successMetric(env.STAGE, bytes, now));
  return { key, bytes };
}

async function pgDump({ connection, caCertificate }) {
  fs.writeFileSync(CA_FILE, caCertificate, { mode: 0o600 });
  await promisify(execFile)('pg_dump', dumpArgs(DUMP_FILE), {
    // Only what pg_dump needs: no AWS credentials in the child process.
    env: {
      PATH: process.env.PATH,
      ...connection,
      PGSSLMODE: 'verify-full',
      PGSSLROOTCERT: CA_FILE,
    },
  });
}

async function handler() {
  const { SSMClient, GetParameterCommand } = require('@aws-sdk/client-ssm');
  const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
  const ssm = new SSMClient({});
  const s3 = new S3Client({});

  try {
    return await runBackup({
      env: process.env,
      getParameter: async (name) => {
        const result = await ssm.send(
          new GetParameterCommand({ Name: name, WithDecryption: true }),
        );
        return result.Parameter.Value;
      },
      dump: pgDump,
      fileSize: (file) => fs.statSync(file).size,
      upload: ({ bucket, key, file, bytes }) =>
        s3.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: fs.createReadStream(file),
            ContentLength: bytes,
          }),
        ),
      now: new Date(),
      log: console.log,
    });
  } finally {
    // A warm Lambda keeps /tmp, so remove the copy of the database.
    fs.rmSync(DUMP_FILE, { force: true });
    fs.rmSync(CA_FILE, { force: true });
  }
}

module.exports = { handler, runBackup, connectionEnv, objectKey, dumpArgs };
