// "infra-diagrams.mjs vsdx export <scene.json> [...] [--out file.vsdx] [--audience intern|extern] [--images auto|on|off]
// [--json]" and "vsdx check <file.vsdx>" of the skill bundle (tools/build-skill.mjs): the Visio export of tools/vsdx.mjs
// (one document, one page per scene; 2D and rack as native shapes with glued connectors, iso as polygons).
import { vsdxCli } from './vsdx.mjs';

process.exitCode = await vsdxCli(process.argv.slice(2));
