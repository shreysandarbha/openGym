import pg from 'pg';

// One process owns the account snapshot. Reject stale writes during a redeploy.
export async function connectStore(connectionString) {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10000 });
  const fail = () => {
    console.error('Storage unavailable or stale. Restarting to recover committed data.');
    process.exit(1);
  };
  client.on('error', fail);
  await client.connect();
  const query = (sql, args) => client.query(sql, args).catch(fail);
  await query('CREATE TABLE IF NOT EXISTS gym (k text PRIMARY KEY, value text NOT NULL, revision bigint NOT NULL DEFAULT 0)');
  let revision;
  return {
    async init(key, initial) {
      await query('INSERT INTO gym(k,value) VALUES ($1,$2) ON CONFLICT DO NOTHING', [key, JSON.stringify(initial)]);
      const {rows:[row]} = await query('SELECT value, revision FROM gym WHERE k=$1', [key]);
      if (key === 'accounts') revision = BigInt(row.revision);
      return JSON.parse(row.value);
    },
    async save(db) {
      const result = await query("UPDATE gym SET value=$1, revision=revision+1 WHERE k='accounts' AND revision=$2", [JSON.stringify(db), revision++]);
      if (!result.rowCount) fail();
    },
    async read(uid) {
      const { rows } = await query('SELECT value FROM gym WHERE k=$1', ['state:' + uid]);
      return rows.length ? JSON.parse(rows[0].value) : null;
    },
    async write(uid, state) {
      await query('INSERT INTO gym(k,value) VALUES ($1,$2) ON CONFLICT(k) DO UPDATE SET value=excluded.value', ['state:' + uid, JSON.stringify(state)]);
    }
  };
}
