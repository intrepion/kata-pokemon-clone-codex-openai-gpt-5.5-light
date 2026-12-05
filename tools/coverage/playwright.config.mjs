import base from "../../playwright.config.ts";
export default {...base,testDir:"../../tests/browser",workers:1,
  webServer:{...base.webServer,cwd:process.cwd(),reuseExistingServer:false,
    command:"npm run dev -- --config tools/coverage/vite.config.mjs --port 4173 --strictPort"}};
