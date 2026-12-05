import base from "../../vite.config.ts";
import {instrumentAuthored} from "./instrument.mjs";
export default {...base,plugins:[instrumentAuthored()]};
