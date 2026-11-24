// Run with the esbuild dependency already installed by the B2C lockfile.
const assert = require("node:assert/strict");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const fromVite = createRequire(require.resolve("vite/package.json"));
const esbuild = fromVite("esbuild");
const root = path.resolve(__dirname, "../../apps/web-b2c");
async function check(override, allowed) {
  const env = { VITE_API_URL:"https://shared.example.invalid" };
  if (override !== undefined) env.VITE_ACCESS_CHECKOUT_API_ORIGIN = override;
  const source = 'export {createAccessBancardSingleBuy} from "./src/lib/accessPayments";export {getApiBase} from "./src/lib/api";';
  const build = esbuild.buildSync({ stdin:{contents:source,resolveDir:root},write:false,bundle:true,platform:"node",
    format:"cjs",alias:{"@":path.join(root,"src")},define:{"import.meta.env":JSON.stringify(env)} });
  const calls=[];
  const context={module:{exports:{}},URL,console,fetch:async (url,opts)=>{
    calls.push([url,opts.method]);return {ok:false,status:409,json:async()=>({ok:false,error:{code:"sold_out",message:"Fixture"}})};
  }};
  vm.runInNewContext(build.outputFiles[0].text,context);
  assert.equal(context.module.exports.getApiBase(),"https://shared.example.invalid");
  await assert.rejects(context.module.exports.createAccessBancardSingleBuy({source_type:"event"}));
  assert.deepEqual(calls,allowed?[[allowed+"/payments/access/bancard/single-buy","POST"]]:[]);
}
(async()=>{
  await check(undefined,"https://shared.example.invalid");
  await check("https://checkout.example.invalid","https://checkout.example.invalid");
  await check("https://checkout.example.invalid/","https://checkout.example.invalid");
  for (const bad of ["","http://checkout.example.invalid","https://checkout.example.invalid/wrong",
    "https://user@checkout.example.invalid","https://checkout.example.invalid/?keep", "https://checkout.example.invalid/#secret"]) {
    await check(bad,null);
  }
  console.log("9 scoped checkout-origin cases passed; shared API origin preserved; external requests 0");
})().catch(e=>{console.error(e.message);process.exitCode=1});
