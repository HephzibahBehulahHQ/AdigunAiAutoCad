import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

test("account Worker cold import and disabled capability do not initialize the native catalogue", () => {
  const entry = new URL("../cloudflare/index.mjs", import.meta.url).href;
  const program = `import assert from 'node:assert/strict'; const worker=(await import(${JSON.stringify(entry)})).default;assert.equal(globalThis.AdigunCADEngine,undefined);const response=await worker.fetch(new Request('https://fixture.invalid/api/account',{method:'POST',headers:{Origin:'https://fixture.invalid','Content-Type':'application/json'},body:JSON.stringify({step:'capabilities'})}),{SUPABASE_URL:'https://provider.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture',ACCOUNT_SECRET:'fixture',ACCOUNT_RPC_PROOF:'fixture',ACCOUNT_LIMITER:{limit:async()=>({success:true})}});assert.equal(response.status,200);assert.equal(globalThis.AdigunCADEngine,undefined);`;
  assert.doesNotThrow(() =>
    execFileSync(process.execPath, ["--input-type=module", "-e", program], {
      stdio: "pipe",
    }),
  );
});
