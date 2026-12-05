import {readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";
import lib from "istanbul-lib-coverage";
import {zero} from "./instrument.mjs";
const files=zero();
const eligible=new Set(files.map(row=>row.path));
const map=lib.createCoverageMap(Object.fromEntries(files.map(row=>[row.path,row])));
const dir=process.env.BRIARBROOK_COVERAGE_DIR;
let snapshots=0;
for(const entry of readdirSync(dir)) {
  for(const data of JSON.parse(readFileSync(join(dir,entry),"utf8"))) {
    const scoped=Object.fromEntries(Object.entries(data).filter(([name])=>eligible.has(name)));
    if(Object.keys(scoped).length) {map.merge(scoped); snapshots++;}
  }
}
if(!snapshots) throw Error("No instrumented app snapshots collected");
console.log("Full authored app runtime from localhost browser and unit tests; unloaded modules counted as uncovered");
for(const path of map.files()) console.log(path,map.fileCoverageFor(path).toSummary().data);
for(const key of ["lines","branches"]){
  const {covered,total}=map.getCoverageSummary()[key];
  console.log(`First-party app ${key}: ${covered}/${total} (${(100*covered/total).toFixed(2)}%)`);
}
