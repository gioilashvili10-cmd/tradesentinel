import type { ScriptDef } from "./types";
import { killzonesScript } from "./killzones";
import { smtQtScript } from "./smtqt";
import { trueOpensScript } from "./trueopens";

export type ScriptKind = "killzones" | "smtqt" | "trueopens";
export const SCRIPTS: Record<ScriptKind, ScriptDef> = { killzones: killzonesScript, smtqt: smtQtScript, trueopens: trueOpensScript };
export const SCRIPT_KINDS = Object.keys(SCRIPTS) as ScriptKind[];
export const isScriptKind = (k: string): k is ScriptKind => k in SCRIPTS;
