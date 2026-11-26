// Whiteboard page builder, project CLI: ONE self-contained HTML page with the whiteboard UI (tools/whiteboard.html),
// the drawing, the model derived from it, the engine for the browser and, for --audience intern, the stencil library
// (Add tab > Stencils: the user opens the stencil folder in the page, nothing is embedded). Options and output:
// tools/whiteboard.mjs. The skill builds the same page with "infra-diagrams.mjs editor <input> --whiteboard".
//   node tools/make-whiteboard.mjs <model.json | whiteboard.json | saved .whiteboard.html>
//        [--out <file>] [--audience intern|extern] [--library <vendor,...|all>] [--embed <vendor,...|all|folder>]
//        [--views front,rear,other] [--budget-mb N] [--no-engine]
import { whiteboardCli } from './whiteboard.mjs';
import { browserRuntime } from './browser-build.mjs';
import { stencilKitSource } from './stencil-kit.mjs';

process.exitCode = whiteboardCli(process.argv.slice(2), { runtime: browserRuntime, kit: stencilKitSource });
