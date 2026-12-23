// Where the tests find the built program, installer and Store package: the
// trial builds that verify makes right before them (electron-builder.yml).
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..");
export const BUILD = join(ROOT, "release-trial");
export const STORE_BUILD = join(BUILD, "store");
