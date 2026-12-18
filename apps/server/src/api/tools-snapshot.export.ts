import { writeFile } from "node:fs/promises";
import { createContext, exportSnapshot } from "@pureportal/conformance";
import { it } from "vitest";
import { northstarTarget } from "../testing/conformance-target.js";

const SNAPSHOT = new URL("../../../../openapi/northstar.tools.json", import.meta.url);

it("exports the tool snapshot", async () => {
  const { target, close } = await northstarTarget({ email: false });
  try {
    const token = await target.personalAccessToken();
    const snapshot = await exportSnapshot({ ...createContext(target), writeToken: async () => token });
    await writeFile(SNAPSHOT, `${JSON.stringify(snapshot, null, 2)}\n`);
  } finally {
    await close();
  }
});
