import pool from "../../src/database.js";

const [userId, category] = process.argv.slice(2);

const validCategories = new Set(["plumbing", "electrical", "furniture", "other"]);
const RUNS = 10;
const userTiers = [
  ["10 tickets", "ff25e139-86de-4166-8810-f05f3475200b"],
  ["100 tickets", "a7c1297c-90a4-4a81-937e-c5a802f686e4"],
  ["1,000 tickets", "ef25e139-86de-4166-8810-f05f3475200b"],
  ["10,000 tickets", "bf25e139-86de-4166-8810-f05f3475200b"],
];

function containsNode(node, nodeType) {
  if (!node) return false;
  if (node["Node Type"] === nodeType) return true;

  return (node["Plans"] ?? []).some((child) => containsNode(child, nodeType));
}

function sumNodeMetric(node, metric) {
  if (!node) return 0;

  return (node[metric] ?? 0) +
    (node["Plans"] ?? []).reduce(
      (total, child) => total + sumNodeMetric(child, metric),
      0,
    );
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

async function runLookup(userId, category) {
  const sql = `
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT *
    FROM tickets
    WHERE user_id = $1
      AND category = $2
    ORDER BY created_at DESC
    LIMIT 20
  `;

  const warmUp = await pool.query(sql, [userId, category]);
  const warmUpPlan = warmUp.rows[0]["QUERY PLAN"][0];
  const executionTimes = [];

  for (let run = 1; run <= RUNS; run += 1) {
    const result = await pool.query(sql, [userId, category]);
    const plan = result.rows[0]["QUERY PLAN"][0];
    executionTimes.push(plan["Execution Time"]);
  }

  return {
    warmUpPlan,
    executionTimes,
    median: median(executionTimes),
  };
}

function printLookupResult(label, userId, category, result) {
  const plan = result.warmUpPlan;

  console.log(`\n${label}`);
  console.log(`User: ${userId}`);
  console.log(`Category: ${category}`);
  console.log(
    `Execution times: ${result.executionTimes
      .map((time) => time.toFixed(3))
      .join(", ")} ms`,
  );
  console.log(`Median execution time: ${result.median.toFixed(3)} ms`);
  console.log(`Shared hit blocks: ${plan.Plan["Shared Hit Blocks"] ?? 0}`);
  console.log(`Shared read blocks: ${plan.Plan["Shared Read Blocks"] ?? 0}`);
  console.log(`Rows removed by filter: ${sumNodeMetric(plan.Plan, "Rows Removed by Filter")}`);
  console.log(`Sort node: ${containsNode(plan.Plan, "Sort") ? "yes" : "no"}`);
  console.log(`Rows returned: ${plan.Plan["Actual Rows"]}`);
  console.log(`Plan type: ${plan.Plan["Node Type"]}`);
}

const singleLookup = Boolean(userId || category);

if (singleLookup && (!userId || !category)) {
  console.error(
    "Usage: npm run experiment:lookup -- <user_id> <category>",
  );
  process.exit(1);
}

if (singleLookup && !validCategories.has(category)) {
  console.error(
    `Invalid category "${category}". Use: plumbing, electrical, furniture, or other`,
  );
  process.exit(1);
}

try {
  if (singleLookup) {
    const result = await runLookup(userId, category);
    printLookupResult("Lookup", userId, category, result);
  } else {
    for (const [label, tierUserId] of userTiers) {
      const result = await runLookup(tierUserId, "plumbing");
      printLookupResult(label, tierUserId, "plumbing", result);
    }
  }
} catch (error) {
  console.error(`Lookup failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
