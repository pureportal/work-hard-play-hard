import { writeFile } from "node:fs/promises";
import { northstarDocument } from "./contract/index.js";

const target = process.argv[2];
if (!target) throw new Error("Usage: generate-openapi.ts <output file>");
await writeFile(target, `${JSON.stringify(await northstarDocument(), null, 2)}\n`);
