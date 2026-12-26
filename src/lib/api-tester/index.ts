/** Sends a request to the running app from inside its sandbox, so no address outside it can be reached. */
import { msg } from "@/lib/i18n";
import type { Sandboxes } from "@/sandbox";

import type { Method } from "./rules";

export class ApiError extends Error {}

const SEND = `const q=JSON.parse(process.argv[1]);const start=Date.now();
fetch("http://127.0.0.1:"+q.port+q.path,{method:q.method,headers:q.headers,body:q.body||undefined,redirect:"manual",signal:AbortSignal.timeout(20000)})
.then(async r=>{let body="";const d=new TextDecoder();if(r.body)for await(const c of r.body){body+=d.decode(c,{stream:true});if(body.length>50000){body=body.slice(0,50000)+"…";break}}
process.stdout.write(JSON.stringify({status:r.status,ms:Date.now()-start,type:r.headers.get("content-type")||"",body}),()=>process.exit(0))})
.catch(e=>{process.stderr.write(String(e.cause?.message||e.message));process.exit(1)})`;

export type Answer = { status: number; ms: number; type: string; body: string };
export type Request = { method: Method; path: string; headers: Record<string, string>; body: string };

export async function send(sandbox: Pick<Sandboxes, "exec">, workspace: string, port: number, request: Request) {
  const { method, path, headers, body } = request;
  const bare = method === "GET" ? "" : body;
  const result = await sandbox.exec(workspace, ["node", "-e", SEND, JSON.stringify({ port, method, path, headers, body: bare })], {
    timeoutSeconds: 30,
  });
  if (result.exitCode !== 0) throw new ApiError(result.stderr.toString().slice(0, 500) || msg("The app did not answer. Is it running in the preview?"));
  return JSON.parse(result.stdout.toString()) as Answer;
}
