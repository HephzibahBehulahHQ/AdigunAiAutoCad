import { pathToFileURL } from 'node:url';

const repository = 'HephzibahBehulahHQ/AdigunAiAutoCad';
const workflow = '.github/workflows/cad-engine-tests.yml';
export function inspectCandidate(context, mainSha, runs) {
  if (context.repository !== repository || context.ref !== 'refs/heads/main' || !/^[a-f0-9]{40}$/.test(context.sha || '')) throw new Error('Production requires the canonical repository main commit.');
  if (mainSha !== context.sha) throw new Error('Stale production candidate: main has advanced.');
  const matching = runs.filter(run => run.head_sha === context.sha && run.head_branch === 'main' && run.event === 'push' && run.path === workflow && run.head_repository?.full_name === repository);
  if (!matching.length) return false;
  const latest = matching.sort((a,b) => b.id-a.id)[0];
  if (latest.status !== 'completed') return false;
  if (latest.conclusion !== 'success') throw new Error('The exact main commit failed required native verification.');
  return true;
}

export async function verifyProductionCandidate(env = process.env, {fetchImpl = fetch, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), attempts = 60} = {}) {
  if (!env.GITHUB_TOKEN) throw new Error('Read-only GitHub token is required.');
  const context = {repository:env.GITHUB_REPOSITORY, ref:env.GITHUB_REF, sha:env.GITHUB_SHA};
  // Validate context before constructing any API request or disclosing a token.
  inspectCandidate(context, context.sha, []);
  const read = async route => {
    const response = await fetchImpl('https://api.github.com/repos/'+repository+route,{headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error('Required GitHub verification API failed: '+response.status);
    return response.json();
  };
  for(let n=0;n<attempts;n++) {
    const main = await read('/git/ref/heads/main');
    const result = await read('/actions/workflows/cad-engine-tests.yml/runs?branch=main&event=push&head_sha='+context.sha+'&per_page=100');
    if (inspectCandidate(context, main.object?.sha, result.workflow_runs || [])) {
      // Final recheck closes the wait window before the publisher starts.
      const finalMain = await read('/git/ref/heads/main');
      if(finalMain.object?.sha !== context.sha) throw new Error('Main advanced during native verification.');
      return;
    }
    if(n+1<attempts) await pause(30000);
  }
  throw new Error('No successful required native verification for this exact main commit; production remains blocked.');
}
if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  verifyProductionCandidate().then(()=>console.log('Exact main commit has successful canonical native verification.')).catch(error=>{console.error(error.message);process.exitCode=1;});
}
