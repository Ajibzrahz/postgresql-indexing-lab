import pool from "../../src/database.js";

const MEASURED_REPS = 10;
const INSERT_COUNT = 1000;
const UPDATE_COUNT = 1000;
const TEN_K_USER_ID = "bf25e139-86de-4166-8810-f05f3475200b";
const setup = process.argv[2];

if (!["single", "composite"].includes(setup)) {
  console.error("Usage: npm run experiment2:benchmark -- <single|composite>");
  process.exit(1);
}

const indexName =
  setup === "single" ? "idx_tickets_user_id" : "idx_tickets_user_composite";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

async function relationSize(name) {
  const result = await pool.query(
    "SELECT pg_relation_size(to_regclass($1)) AS bytes",
    [name],
  );
  return Number(result.rows[0].bytes);
}

async function switchIndex() {
  await pool.query("DROP INDEX IF EXISTS idx_tickets_user_id");
  await pool.query("DROP INDEX IF EXISTS idx_tickets_user_composite");
  await pool.query(
    setup === "single"
      ? "CREATE INDEX idx_tickets_user_id ON tickets (user_id)"
      : "CREATE INDEX idx_tickets_user_composite ON tickets (user_id, category, created_at DESC)",
  );
  await pool.query("VACUUM ANALYZE tickets");
}

async function runInsert(status) {
  const sql = `
    INSERT INTO tickets (user_id, category, status, created_at)
    SELECT
      $1::uuid,
      (ARRAY['plumbing', 'electrical', 'furniture', 'other'])
        [1 + floor(random() * 4)::int],
      $2,
      NOW() - (i * interval '1 minute')
    FROM generate_series(1, $3) AS i
  `;

  const started = process.hrtime.bigint();
  const result = await pool.query(sql, [TEN_K_USER_ID, status, INSERT_COUNT]);
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;

  return { elapsedMs, rows: result.rowCount };
}

async function benchmarkInserts() {
  await pool.query("DELETE FROM tickets WHERE status LIKE 'experiment2-%'");

  await runInsert("experiment2-warmup");
  await pool.query("DELETE FROM tickets WHERE status = 'experiment2-warmup'");

  const times = [];
  let indexSizeBefore;
  let indexSizeAfter;

  for (let rep = 0; rep < MEASURED_REPS; rep += 1) {
    await pool.query("DELETE FROM tickets WHERE status = 'experiment2-insert'");
    indexSizeBefore = await relationSize(indexName);
    const result = await runInsert("experiment2-insert");
    indexSizeAfter = await relationSize(indexName);
    times.push(result.elapsedMs);

    console.log(
      `Insert rep ${rep + 1}: ${result.elapsedMs.toFixed(3)} ms, ` +
        `${result.rows} rows, index ${indexSizeBefore} -> ${indexSizeAfter} bytes`,
    );
  }

  const measuredMedian = median(times);
  await pool.query("DELETE FROM tickets WHERE status LIKE 'experiment2-%'");

  return {
    times,
    medianMs: measuredMedian,
    indexSizeBefore,
    indexSizeAfter,
  };
}

function sumPlanMetric(node, metric) {
  if (!node) return 0;
  return (
    (node[metric] ?? 0) +
    (node.Plans ?? []).reduce(
      (total, child) => total + sumPlanMetric(child, metric),
      0,
    )
  );
}

async function getUpdateIds() {
  const result = await pool.query(
    `SELECT id
     FROM tickets
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [TEN_K_USER_ID, UPDATE_COUNT],
  );
  return result.rows.map((row) => row.id);
}

async function resetCategory(client, ids) {
  await client.query(
    "UPDATE tickets SET category = 'plumbing' WHERE id = ANY($1::uuid[])",
    [ids],
  );
  await client.query("SELECT pg_stat_force_next_flush()");
}

async function runCategoryUpdate(client, ids) {
  await client.query("SELECT pg_stat_reset()");

  const result = await client.query(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
     UPDATE tickets
     SET category = 'electrical'
     WHERE id = ANY($1::uuid[])`,
    [ids],
  );

  await client.query("SELECT pg_stat_force_next_flush()");
  await client.query("SELECT pg_stat_clear_snapshot()");
  const stats = await client.query(
    `SELECT n_tup_upd, n_tup_hot_upd
     FROM pg_stat_user_tables
     WHERE relid = 'tickets'::regclass`,
  );
  const plan = result.rows[0]["QUERY PLAN"][0];

  return {
    executionMs: plan["Execution Time"],
    sharedHitBlocks: sumPlanMetric(plan.Plan, "Shared Hit Blocks"),
    sharedReadBlocks: sumPlanMetric(plan.Plan, "Shared Read Blocks"),
    rowsRemovedByIndexRecheck: sumPlanMetric(
      plan.Plan,
      "Rows Removed by Index Recheck",
    ),
    nTupUpd: Number(stats.rows[0]?.n_tup_upd ?? 0),
    nTupHotUpd: Number(stats.rows[0]?.n_tup_hot_upd ?? 0),
  };
}

async function benchmarkUpdates() {
  const ids = await getUpdateIds();
  const client = await pool.connect();

  await resetCategory(client, ids);
  await runCategoryUpdate(client, ids);

  const times = [];
  const hotRates = [];
  const rowsUpdated = [];

  for (let rep = 0; rep < MEASURED_REPS; rep += 1) {
    await resetCategory(client, ids);
    const result = await runCategoryUpdate(client, ids);
    times.push(result.executionMs);
    hotRates.push(result.nTupHotUpd);
    rowsUpdated.push(result.nTupUpd);

    console.log(
      `Update rep ${rep + 1}: ${result.executionMs.toFixed(3)} ms, ` +
        `${result.nTupUpd} updated, ${result.nTupHotUpd} HOT, ` +
        `${result.sharedHitBlocks} shared hits, ` +
        `${result.sharedReadBlocks} shared reads, ` +
        `${result.rowsRemovedByIndexRecheck} index rechecks`,
    );
  }

  await resetCategory(client, ids);
  client.release();

  return {
    medianMs: median(times),
    medianHotUpd: median(hotRates),
    medianRowsUpdated: median(rowsUpdated),
  };
}

try {
  await switchIndex();

  console.log(`\nExperiment 2 setup: ${setup}`);
  console.log(`Index: ${indexName}`);

  const inserts = await benchmarkInserts();
  const updates = await benchmarkUpdates();

  console.log("\nSummary");
  console.log(`Insert median (10 runs): ${inserts.medianMs.toFixed(3)} ms`);
  console.log(
    `Insert index size before/after: ${inserts.indexSizeBefore} -> ` +
      `${inserts.indexSizeAfter} bytes`,
  );
  console.log(`Update median: ${updates.medianMs.toFixed(3)} ms`);
  console.log(`Median updated rows: ${updates.medianRowsUpdated}`);
  console.log(`Median HOT updated rows: ${updates.medianHotUpd}`);
} catch (error) {
  console.error(`Experiment 2 failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
