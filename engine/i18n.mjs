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
  // device types: role and the title of a device group of them (the keys as in PLURALS)
  'Patch panel': 'Patchpanel', 'Hypervisor host': 'Hypervisor-Host', 'Backup server': 'Backup-Server', 'Tape library': 'Bandbibliothek',
  'UPS': 'USV', 'Component': 'Komponente', 'Virtual machine': 'Virtuelle Maschine',
  'Firewalls': 'Firewalls', 'Routers': 'Router', 'Switches': 'Switches', 'Servers': 'Server', 'Hypervisor hosts': 'Hypervisor-Hosts',
  'Storage systems': 'Storage-Systeme', 'Backup servers': 'Backup-Server', 'Tape libraries': 'Bandbibliotheken', 'Components': 'Komponenten',
  'Patch panels': 'Patchpanels', 'UPS units': 'USV-Anlagen', 'Virtual machines': 'Virtuelle Maschinen',
  // suggested names of a device group (GROUP_NAMES)
  'Switch stack': 'Switch-Stack', 'Switch pair (MLAG)': 'Switch-Paar (MLAG)', 'Router pair (VRRP)': 'Router-Paar (VRRP)', 'Router group (VRRP)': 'Router-Gruppe (VRRP)',
  'Firewall HA cluster': 'Firewall-HA-Cluster', 'Firewall HA pair': 'Firewall-HA-Paar', 'Hypervisor cluster': 'Hypervisor-Cluster', 'Server cluster': 'Server-Cluster',
  'Storage cluster': 'Storage-Cluster', 'Mirrored storage systems': 'Gespiegelte Storage-Systeme', 'Parallel UPS units': 'Parallele USV-Anlagen',
  // pods, levels, titles
  'NETWORK': 'NETZWERK', 'COMPUTE': 'COMPUTE', 'STORAGE': 'STORAGE', 'SERVERS': 'SERVER', 'LEVEL {0}': 'EBENE {0}', 'Environment': 'Umgebung',
  '+ {0} more': '+ {0} weitere', 'Virtual machines · {0}': 'Virtuelle Maschinen · {0}',
  // rack units
  'U': 'HE',
  // racks from the rear (engine/rear.mjs), ports in the interactive page and in Visio
  'Rear': 'Rückseite', 'Front': 'Vorderseite', 'rear': 'Rückseite', 'front + rear': 'Vorder- und Rückseite', 'assumed': 'angenommen', '(assumed)': '(angenommen)',
  'in: {0}': 'Eingang: {0}', 'max {0}': 'max. {0}', 'Inlet': 'Eingang', 'Maximum load': 'Maximallast',
  'INPUT': 'EINGANG', 'BATTERY': 'BATTERIE', 'Feed A': 'Einspeisung A', 'Feed B': 'Einspeisung B', 'Side': 'Seite', 'Feed': 'Einspeisung', 'PDU': 'PDU', 'PDUs': 'PDUs',
  // power and connections of devices and racks (engine/power.mjs): the box in the pictures, the pages, the inventory
  'typ {0}': 'typ. {0}', '{0} max': '{0} max.', '{0} typical': '{0} typisch', 'limit {0}': 'Grenze {0}', 'plug not given': 'Stecker nicht angegeben', 'speed not given': 'Geschwindigkeit nicht angegeben',
  'Power connections': 'Stromanschlüsse', 'LAN ports': 'LAN-Anschlüsse', 'SAN ports': 'SAN-Anschlüsse', 'SAS ports': 'SAS-Anschlüsse', 'Management ports': 'Management-Anschlüsse',
  'Loss of feed A or B: {0} on the other': 'Ausfall Einspeisung A oder B: {0} auf der anderen', 'Loss of feed {0}: {1} on {2}': 'Ausfall Einspeisung {0}: {1} auf {2}', 'Loss of feed {0}': 'Ausfall Einspeisung {0}', 'then without power: {0}': 'dabei ohne Strom: {0}', 'by hand': 'von Hand',
  '{0} of {1} devices without power data': '{0} von {1} Geräten ohne Leistungsangabe', '{0} of {1} devices without port data': '{0} von {1} Geräten ohne Anschlussangabe',
  '{0} of {1} devices without a maximum': '{0} von {1} Geräten ohne Maximalwert', '{0} of {1} devices without a typical value': '{0} von {1} Geräten ohne typischen Wert', '{0} devices': '{0} Geräte',
  '"{0}": its maximum of {1} is above all its supplies together ({2})': '„{0}“: Der Maximalwert von {1} liegt über allen Netzteilen zusammen ({2})',
  '"{0}": with redundancy {1} its supplies carry {2}, its maximum is {3}': '„{0}“: Bei Redundanz {1} tragen die Netzteile {2}, der Maximalwert ist {3}',
  '{0}: when feed {1} is lost, feed {2} has to carry {3}, the limit of its PDUs is {4}': '{0}: Fällt Einspeisung {1} aus, muss Einspeisung {2} {3} tragen, die Grenze ihrer PDUs ist {4}',
  '{0}: the maximum of {1} is above the limit of "{2}" ({3})': '{0}: Der Maximalwert von {1} liegt über der Grenze von „{2}“ ({3})',
  '{0}: {1} needed, its PDUs have {2}': '{0}: {1} benötigt, die PDUs haben {2}',
  'Site': 'Standort', 'Device group': 'Gerätegruppe', 'ID': 'ID', 'LAN': 'LAN', 'SAN': 'SAN', 'SAS': 'SAS', 'Supplies': 'Netzteile', 'Redundancy': 'Redundanz', 'Typical W': 'Typ. W', 'Maximum W': 'Max. W', 'Source': 'Quelle', 'missing': 'fehlt', 'no rack': 'kein Rack', 'Sum': 'Summe',
  'Typical power': 'Typische Leistung', 'Maximum power': 'Maximale Leistung', 'Power supplies': 'Netzteile', 'Power of a supply': 'Leistung je Netzteil', 'Power and ports': 'Leistung und Anschlüsse',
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
// all of them, both languages, as one text (what a leak check must not mistake for a value of the user's)
export const fixedTexts = () => Object.entries(DE).flat().join('\n');
// the texts of a language: tr("de")("LEGEND") -> "LEGENDE", tr("de")("+ {0} more", 3)
export const tr = lang => (lang === 'de' ? german : same);
// the title of a device group without a name is the plural of its type: the irregular ones of the device types; any other
// role (one of the user's) by the rules of English, in German it stays as it is
const PLURALS = { 'Switch': 'Switches', 'Storage': 'Storage systems', 'Tape library': 'Tape libraries', 'UPS': 'UPS units' };
const englishPlural = s => (/(?:[^s]s|[^a-z])$/i.test(s) ? s : /[^aeiou\W]y$/i.test(s) ? `${s.slice(0, -1)}ies` : /(?:s|x|z|ch|sh)$/i.test(s) ? `${s}es` : `${s}s`);
export function pluralOf(lang, role) {
  const p = Object.hasOwn(PLURALS, role) ? PLURALS[role] : null, key = p ?? role + 's';
  return lang === 'de' ? (Object.hasOwn(DE, key) ? DE[key] : role) : p ?? englishPlural(role);
}
// names to offer for a device group of n devices of a type: [name, from, to?]. Suggestions only: they say how the devices
// work together, which nobody can see from the type and the number, so nothing ever sets one by itself
const GROUP_NAMES = {
  switch: [['Switch stack', 2], ['Switch pair (MLAG)', 2, 2]],
  router: [['Router pair (VRRP)', 2, 2], ['Router group (VRRP)', 3]],
  firewall: [['Firewall HA cluster', 2], ['Firewall HA pair', 2, 2]],
  hypervisor: [['Hypervisor cluster', 2]],
  server: [['Server cluster', 2]],
  storage: [['Storage cluster', 2], ['Mirrored storage systems', 2, 2]],
  ups: [['Parallel UPS units', 2]],
};
export const groupNames = (type, n, lang) => (Object.hasOwn(GROUP_NAMES, type) ? GROUP_NAMES[type] : []).filter(([, a, b]) => n >= a && n <= (b ?? n)).map(([s]) => tr(lang)(s));
// errors of the model a page shows (tools/model.mjs; the other ones: tools/i18n-whiteboard.mjs ENGINE_DE)
export const ENGINE_TEXTS_DE = {
  'model: link {0} -> {1}: unknown device{2} (a device, a device group or a group member)': 'Modell: Verbindung {0} -> {1}: unbekanntes Gerät{2} (ein Gerät, eine Gerätegruppe oder ein Gruppenmitglied)',
  '{0}: a relation inside one device group is not drawn; use a link between the two members': '{0}: Eine Beziehung innerhalb einer Gerätegruppe wird nicht gezeichnet; verwenden Sie eine Verbindung zwischen den beiden Mitgliedern',
  '{0}: both ends are {1}; name two of its members ({2}{3})': '{0}: Beide Enden sind {1}; nennen Sie zwei Mitglieder der Gruppe ({2}{3})', 'the same member': 'dasselbe Mitglied', 'in the same device group': 'in derselben Gerätegruppe',
  'model: VM "{0}": "on": "{1}" is no device, device group or group member': 'Modell: VM „{0}“: „{1}“ ist kein Gerät, keine Gerätegruppe und kein Gruppenmitglied',
};
// a link table ({ type: { legend, … } }) with its legends in the language
export const linkTexts = (links, lang) => (lang === 'de' ? Object.fromEntries(Object.entries(links).map(([k, v]) => [k, v && typeof v === 'object' && typeof v.legend === 'string' ? { ...v, legend: german(v.legend) } : v])) : links);
