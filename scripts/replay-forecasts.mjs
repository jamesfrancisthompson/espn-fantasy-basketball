import { DatabaseSync } from "node:sqlite";
import { simulateMatchup } from "../dist/matchup-simulation.js";
import { replay } from "./league-backtest.mjs";

if (process.argv.length !== 3)
  throw Error("Pass the path of a private history.sqlite archive.");
const db = new DatabaseSync(process.argv[2], { readOnly: true });
try {
  console.log(JSON.stringify(replay(db, simulateMatchup), null, 2));
} finally {
  db.close();
}
