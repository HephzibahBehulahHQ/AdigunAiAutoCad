import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectCandidate,verifyProductionCandidate} from '../scripts/verify-production-candidate.mjs';
const sha='a'.repeat(40), context={repository:'HephzibahBehulahHQ/AdigunAiAutoCad',ref:'refs/heads/main',sha};
const run={id:42,head_sha:sha,head_branch:'main',event:'push',path:'.github/workflows/cad-engine-tests.yml',head_repository:{full_name:context.repository},status:'completed',conclusion:'success'};
test('requires exact current main and trusted successful native push run',()=>{
 assert.equal(inspectCandidate(context,sha,[run]),true);
 assert.throws(()=>inspectCandidate(context,'b'.repeat(40),[run]),/Stale/);
 assert.throws(()=>inspectCandidate({...context,ref:'refs/pull/1/merge'},sha,[run]),/canonical/);
 for(const change of [{head_sha:'b'.repeat(40)},{event:'pull_request'},{path:'fake.yml'},{head_repository:{full_name:'other/repo'}},{head_branch:'other'}]) assert.equal(inspectCandidate(context,sha,[{...run,...change}]),false);
 assert.equal(inspectCandidate(context,sha,[{...run,status:'in_progress',conclusion:null}]),false);
 assert.throws(()=>inspectCandidate(context,sha,[{...run,conclusion:'failure'}]),/failed/);
 assert.throws(()=>inspectCandidate(context,sha,[run,{...run,id:43,conclusion:'cancelled'}]),/failed/);
});
test('API errors, missing evidence and main advancement fail closed; pending can complete',async()=>{
 const env={GITHUB_TOKEN:'synthetic-fixture-token',GITHUB_REPOSITORY:context.repository,GITHUB_REF:context.ref,GITHUB_SHA:sha};
 const good=async url=>({ok:true,json:async()=>url.includes('/git/ref/')?{object:{sha}}:{workflow_runs:[run]}});
 await verifyProductionCandidate(env,{fetchImpl:good,attempts:1});
 await assert.rejects(verifyProductionCandidate(env,{fetchImpl:async()=>({ok:false,status:403}),attempts:1}),/API failed/);
 await assert.rejects(verifyProductionCandidate(env,{fetchImpl:async url=>({ok:true,json:async()=>url.includes('/git/ref/')?{object:{sha}}:{workflow_runs:[]}}),attempts:1}),/remains blocked/);
 let refs=0; await assert.rejects(verifyProductionCandidate(env,{fetchImpl:async url=>({ok:true,json:async()=>url.includes('/git/ref/')?{object:{sha:++refs===1?sha:'b'.repeat(40)}}:{workflow_runs:[run]}}),attempts:1}),/advanced/);
 let calls=0,pauses=0; await verifyProductionCandidate(env,{fetchImpl:async url=>url.includes('/git/ref/')?good(url):{ok:true,json:async()=>({workflow_runs:++calls===1?[]:[run]})},pause:async()=>{pauses++;},attempts:2}); assert.equal(pauses,1);
});

test('every automatic production path also triggers main native verification',()=>{
 const deployment=readFileSync(new URL('../.github/workflows/cloudflare-worker.yml',import.meta.url),'utf8').split('  workflow_dispatch:')[0];
 const verification=readFileSync(new URL('../.github/workflows/cad-engine-tests.yml',import.meta.url),'utf8').split('  push:')[1].split('permissions:')[0];
 const paths=text=>[...text.matchAll(/^      - "([^"\n]+)"/gm)].map(match=>match[1]);
 for(const path of paths(deployment)) assert.ok(paths(verification).includes(path),'Missing main verification trigger: '+path);
});
