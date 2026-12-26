/** Reads the text of the checkout's files whose path matches, in one command. Server only. */
import type { Sandboxes } from "@/sandbox";

const SCAN = `const fs=require("fs"),path=require("path");
const [pattern,max,total]=process.argv.slice(1),match=new RegExp(pattern,"i"),out={};let left=+total,count=0;
const skip=/^(node_modules|vendor|dist|build|coverage|target|\\..+)$/;
(function walk(dir){for(const e of fs.readdirSync(dir||".",{withFileTypes:true})){
const file=dir?dir+"/"+e.name:e.name;
if(e.isDirectory()){if(!skip.test(e.name))walk(file)}
else if(e.isFile()&&count<+max&&match.test(file)){const size=fs.statSync(file).size;
if(size<=262144&&size<=left){out[file]=fs.readFileSync(file,"utf8");left-=size;count++}}}})("");
process.stdout.write(JSON.stringify(out))`;

const MAX_BYTES = 3 * 1024 * 1024;

export async function scanFiles(sandbox: Pick<Sandboxes, "exec">, workspace: string, pattern: RegExp, maxFiles = 600) {
  const result = await sandbox.exec(workspace, ["node", "-e", SCAN, pattern.source, String(maxFiles), String(MAX_BYTES)], {
    timeoutSeconds: 30, maxOutputBytes: MAX_BYTES * 2,
  });
  if (result.exitCode !== 0 || result.truncated) throw new Error(result.stderr.toString() || "Could not read the files");
  return JSON.parse(result.stdout.toString()) as Record<string, string>;
}
