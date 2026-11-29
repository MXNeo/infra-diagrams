// Language of what is produced: "language" in a model, in a scene or in the workspace defaults, --language on the CLIs.
// "en" (default) or "de". This module holds the German for every fixed text of the pictures and the Visio files (legends,
// roles, statuses, titles); the texts of the pages are in tools/i18n-whiteboard.mjs and tools/i18n-interactive.mjs.
// Texts the user gives (labels, titles, names) are never looked up here, keys and ids never change. The English text is
// the key, so a text without an entry stays English.
export const LANGUAGES = ['en', 'de'];

const DE = {
  // legend and statuses
  'LEGEND': 'LEGENDE', 'Legend': 'Legende', 'Active': 'Aktiv', 'Standby': 'Standby', 'Warning': 'Warnung', 'Fault': 'Störung',
  // link types (tools/model.mjs LINK_TYPES, designs/*.json)
  'SAN / storage': 'SAN / Storage', 'WAN / internet': 'WAN / Internet', 'Site-to-site VPN': 'Site-to-Site-VPN', 'Site-to-Site VPN': 'Site-to-Site-VPN',
  'Replication': 'Replikation', 'Backup copy': 'Backup-Kopie', 'Tape-out': 'Bandauslagerung', 'Out-of-band management': 'Out-of-Band-Management',
  'RJ45 (copper)': 'RJ45 (Kupfer)', 'Fibre optic': 'Glasfaser (LWL)',
  // a relation without a label is named by its type
  'replication': 'Replikation', 'backup': 'Backup', 'copy': 'Backup-Kopie', 'tape': 'Bandauslagerung', 'relation': 'Beziehung',
  // device types: role and the title of a cluster of them
  'Patch panel': 'Patchpanel', 'Hypervisor host': 'Hypervisor-Host', 'Backup server': 'Backup-Server', 'Tape library': 'Bandbibliothek',
  'UPS': 'USV', 'Component': 'Komponente', 'Virtual machine': 'Virtuelle Maschine',
  'Firewalls': 'Firewalls', 'Routers': 'Router', 'Switchs': 'Switches', 'Servers': 'Server', 'Hypervisor hosts': 'Hypervisor-Hosts',
  'Storages': 'Storage-Systeme', 'Backup servers': 'Backup-Server', 'Tape librarys': 'Bandbibliotheken', 'Components': 'Komponenten',
  'Patch panels': 'Patchpanels', 'UPSs': 'USV-Anlagen', 'Virtual machines': 'Virtuelle Maschinen',
  // pods, levels, titles
  'NETWORK': 'NETZWERK', 'COMPUTE': 'COMPUTE', 'STORAGE': 'STORAGE', 'SERVERS': 'SERVER', 'LEVEL {0}': 'EBENE {0}', 'Environment': 'Umgebung',
  '+ {0} more': '+ {0} weitere', 'Virtual machines · {0}': 'Virtuelle Maschinen · {0}',
  // rack units
  'U': 'HE',
  // racks from the rear (engine/rear.mjs), ports in the interactive page and in Visio
  'Rear': 'Rückseite', 'Front': 'Vorderseite', 'rear': 'Rückseite', 'front + rear': 'Vorder- und Rückseite', 'assumed': 'angenommen', '(assumed)': '(angenommen)',
  'INPUT': 'EINGANG', 'BATTERY': 'BATTERIE', 'Feed A': 'Einspeisung A', 'Feed B': 'Einspeisung B', 'Side': 'Seite', 'Feed': 'Einspeisung', 'PDU': 'PDU', 'PDUs': 'PDUs',
  // labels of the shape data in Visio (tools/vsdx.mjs); the row names behind them stay
  'Kind': 'Art', 'Style': 'Stil', 'Number': 'Nummer', 'Shape': 'Form', 'Icon': 'Symbol', 'Type': 'Typ', 'Bond': 'Bündel', 'FromPort': 'Port (von)',
  'ToPort': 'Port (nach)', 'Units': 'Höheneinheiten', 'Height (U)': 'Höhe (HE)', 'Device': 'Gerät', 'Rack': 'Rack', 'Status': 'Status', 'SceneId': 'Szenen-ID',
  'Legend panel': 'Legende (Fläche)',
  // views and arrangements (interactive page, Visio pages)
  'Iso': '3D', 'Racks': 'Racks', 'Rack {0}': 'Rack {0}', 'Automatic ({0})': 'Automatisch ({0})',
  'Flow': 'Flow', 'Hub': 'Hub', 'Pods': 'Pods', 'Pipeline': 'Pipeline', 'Levels': 'Ebenen', 'Compact': 'Kompakt',
  'Tier rows from the back: perimeter, network, servers, storage': 'Reihen von hinten nach vorn: Perimeter, Netzwerk, Server, Storage',
  'One device in the centre (the most linked one, or layout.isoStyle.hub), the rest around it': 'Ein Gerät in der Mitte (das am stärksten vernetzte oder layout.isoStyle.hub), die übrigen darum herum',
  'Network, compute and storage as labelled pods, linked devices aligned': 'Netzwerk, Compute und Storage als beschriftete Pods, verbundene Geräte in einer Flucht',
  'Tiers as columns from the outside in: storage, servers, network, perimeter': 'Ebenen als Spalten von außen nach innen: Storage, Server, Netzwerk, Perimeter',
  'Stacked floors like a rack: storage and perimeter on the floor, servers and switches floating above': 'Gestapelte Ebenen wie im Rack: Storage und Perimeter unten, Server und Switches darüber',
  'Devices side by side in a near-square block, linked devices next to each other': 'Geräte nebeneinander in einem annähernd quadratischen Block, verbundene Geräte beieinander',
};

// "de", "DE", "de-AT", "German", "deutsch" -> "de"; null / undefined -> null; anything else that is not English: an error
export function languageOf(v, where = 'language') {
  if (v == null || v === '') return null;
  const s = String(v).trim().toLowerCase();
  if (/^(en|english|englisch)([-_]|$)/.test(s)) return 'en';
  if (/^(de|german|deutsch)([-_]|$)/.test(s)) return 'de';
  throw new Error(`${where}: unknown language "${v}" (${LANGUAGES.join(', ')})`);
}

const fill = (s, a) => s.replace(/\{(\d)\}/g, (m, i) => a[i] ?? m);
const same = (s, ...a) => fill(s, a);
const german = (s, ...a) => fill(Object.hasOwn(DE, s) ? DE[s] : s, a);
// the texts of a language: tr("de")("LEGEND") -> "LEGENDE", tr("de")("+ {0} more", 3)
export const tr = lang => (lang === 'de' ? german : same);
// the title of a cluster of a device type: German plurals are in the table ("Switches"), a role of the user's stays as it is
export const pluralOf = (lang, role) => (lang === 'de' ? (Object.hasOwn(DE, role + 's') ? DE[role + 's'] : role) : role + 's');
// a link table ({ type: { legend, … } }) with its legends in the language
export const linkTexts = (links, lang) => (lang === 'de' ? Object.fromEntries(Object.entries(links).map(([k, v]) => [k, v && typeof v === 'object' && typeof v.legend === 'string' ? { ...v, legend: german(v.legend) } : v])) : links);
