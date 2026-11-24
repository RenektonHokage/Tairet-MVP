import { fork } from "node:child_process";
import { isPaymentUuid } from "../services/bancardSingleBuy";
import {
  reconcileExistingBancardPayment, runConsumedBancardQuery, validConsumedDispatch,
  type ConsumedQueryDispatch, type QueryResult,
} from "../services/bancardPaymentQuery";

const childMode = "--one-time-parent-handoff";

// A fresh process gets the winning dispatch once, over anonymous IPC, after PostgreSQL has committed its consumption.
// Nothing in the child's command line or environment authorizes a restart of the bank action.
function startSender(grant: ConsumedQueryDispatch): Promise<QueryResult> {
  return new Promise((resolve,reject) => {
    const child = fork(__filename,[childMode],{execArgv:[],stdio:["ignore","ignore","inherit","ipc"]});
    const deadline = setTimeout(() => { child.kill(); reject(Error("sender_timeout")); }, 65000);
    let receipt: QueryResult | undefined;
    child.once("spawn",() => {
      child.send(grant,err => { if (err) { child.kill(); reject(Error("handoff_uncertain")); } });
    });
    child.once("message",message => {
      const r=message as Partial<QueryResult> | null;
      if (r && r.observationId===grant.observation_id && ["recorded","unknown_after_write","observation_unavailable","observation_not_persisted"].includes(String(r.status))) {
        receipt=r as QueryResult;
      }
    });
    child.once("error",() => { clearTimeout(deadline);reject(Error("sender_unavailable")); });
    child.once("exit",code => {
      clearTimeout(deadline);
      if (code===0 && receipt) resolve(receipt);
      else reject(Error("sender_exit_uncertain"));
    });
  });
}

function runChild(): void {
  if (!process.send || !process.connected) { process.exitCode=2;return; }
  const timeout=setTimeout(()=>{if(process.connected)process.disconnect();process.exitCode=2;},5000);
  process.once("disconnect",()=>clearTimeout(timeout));
  process.once("message",async message=>{
    clearTimeout(timeout);
    const grant=message as ConsumedQueryDispatch | null;
    try {
      if (!grant?.target || !validConsumedDispatch(grant,grant.target.order_id,grant.target.payment_attempt_id,grant.observation_id,grant.dispatch_id)) {
        throw Error("invalid_handoff");
      }
      const result=await runConsumedBancardQuery(grant,{
        onClassified: event => process.stderr.write(JSON.stringify({event:"bancard_query_criterion", ...event})+"\n"),
        onTokenDiagnostic:(id,detail)=>{
          process.stderr.write(JSON.stringify({event:"bancard_query_token_diagnostic",observationId:id,tokenDiagnostic:detail})+"\n");
        },
      });
      if (process.connected) await new Promise<void>((resolve,reject)=>{
        process.send!(result,undefined,{},(err:Error|null)=>err?reject(Error("ack_unavailable")):resolve());
      });
    } catch { process.exitCode=1; }
    finally { if(process.connected)process.disconnect(); }
  });
}

if (require.main===module) {
  const args=process.argv.slice(2);
  if (args.length===1 && args[0]===childMode) {
    runChild();
  } else if (![6,8].includes(args.length) || args[0]!=="--order" || args[2]!=="--attempt" ||
      args[4]!=="--observation" || (args.length===8 && args[6]!=="--dispatch") ||
      ![args[1],args[3],args[5],...(args.length===8?[args[7]]:[])].every(isPaymentUuid)) {
    process.stderr.write("Usage: reconcileBancardPayment --order <uuid> --attempt <uuid> --observation <reserved-uuid> [--dispatch <registered-uuid>]\n");
    process.exitCode=2;
  } else {
    reconcileExistingBancardPayment(args[1],args[3],{observationId:args[5],dispatchId:args[7]},startSender).then(result=>{
      process.stdout.write(JSON.stringify(result)+"\n");
      if (result.status!=="recorded" || result.financial==="canonical_error") process.exitCode=1;
    }).catch(()=>{process.stderr.write("Observation readback unavailable\n");process.exitCode=1;});
  }
}
