import base from "./vite.config.mjs";
export default {...base,test:{...base.test,setupFiles:["./tools/coverage/unit-snapshot.mjs"]}};
