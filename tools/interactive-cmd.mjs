// "infra-diagrams.mjs interactive <model.json> [--out <file>.html] [--audience intern|extern] [--language en|de] [--details on|off|masked]
// [--appendix csv|md|csv,md] [--title "…"] [--arrangements …] [--visio on|off] [--visio-images auto|on|off]" of the skill bundle (tools/build-skill.mjs): the interactive export of
// tools/interactive.mjs (one offline HTML page with all views, side panel and the device details of the model's
// *.details.json at the chosen level; leak check on every build).
import { interactiveCli } from './interactive.mjs';

process.exitCode = interactiveCli(process.argv.slice(2));
