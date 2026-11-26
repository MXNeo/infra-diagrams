// "infra-diagrams.mjs editor <model.json> [--out <file>.editor.html] [--audience intern|extern]" of the skill bundle
// (tools/build-skill.mjs): the standalone editor file (tools/standalone.mjs) with the browser engine prebuilt in the
// skill data (editor/runtime.js). In the project use node tools/edit.mjs --standalone, which builds the engine itself.
import { editorCli } from './standalone.mjs';

process.exitCode = await editorCli(process.argv.slice(2));
