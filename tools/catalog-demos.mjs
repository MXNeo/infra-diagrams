// Demo scenes of the catalogue (docs/catalog.md) for kinds that have no component of their own: generic components
// (iso "shape", 2D look "generic", rack item "generic") and annotations ("mark", rack "marks"). tools/catalog.mjs
// --renders writes docs/catalog/<name>.png from them (audience extern); tools/check-public.mjs compares those
// pictures with fresh renders like the component demos.
const SHAPE_ROW = ['box', 'slab', 'tower', 'cylinder', 'pill', 'chip'];
const SHAPE_COL = ['#8A94A3', '#8A94A3', '#8A94A3', '#F29A3A', '#8E6CF0', '#49C3F0'], SHAPE_ICON = ['app', 'box', 'user', 'database', 'service', 'vm'];
export const KIND_DEMOS = {
  'kind-shape': { nodes: [
    ...SHAPE_ROW.map((sh, i) => ({ kind: 'shape', id: `s${i}`, shape: sh, at: [i * 10.5, 0, 0], color: SHAPE_COL[i], icon: SHAPE_ICON[i] })),
    ...SHAPE_ROW.map((sh, i) => ({ use: 'tag', for: `s${i}`, title: sh, size: 0.5 })),
  ] },
  'kind-mark': { legend: { title: 'LEGEND', position: 'bottom-left', items: [{ swatch: 'badge', n: '1', colors: ['$accentDeep', '$accentBright'], text: 'Numbered marker' }, { swatch: 'icon', icon: 'lock', color: '$accent', text: 'Icon' }] }, nodes: [
    { use: 'server-2u', id: 'a', at: [0, 0, 0] }, { use: 'storage-2u', id: 'b', at: [16, 0, 0] },
    { kind: 'line', path: [[9, 3.5], [16, 3.5]], stroke: '$accent', width: 3 },
    { kind: 'mark', style: 'marker', n: '1', link: 2 }, { kind: 'mark', style: 'chip', for: 'a', text: 'PROD', color: '#3CC98A' },
    { kind: 'mark', style: 'plate', for: 'b', text: 'Name plate', sub: 'second line' }, { kind: 'mark', style: 'icon', icon: 'lock', for: 'b', anchor: 'right' },
    { kind: 'mark', style: 'callout', for: 'a', text: 'Callout' },
  ] },
  'look-generic-2d': { view: '2d', nodes: [
    ...SHAPE_ROW.map((sh, i) => ({ kind: 'group', id: `g${i}`, at: [1 + i * 11, 1], size: [10], title: sh, color: SHAPE_COL[i],
      devices: [{ id: `d${i}`, look: 'generic', shape: sh, color: SHAPE_COL[i], icon: SHAPE_ICON[i], label: `item-${i + 1}` }] })),
    { kind: 'mark', style: 'marker', n: '1', for: 'g3' },
  ] },
  'rack-generic': { view: 'rack', racks: [{ title: 'Rack with a generic item', units: 12, items: [
    { id: 'sw', u: 12, use: 'switch-1u', label: 'sw-1' }, { id: 'lb', u: 10, use: 'generic', height: 1, color: '#8E6CF0', icon: 'service', label: 'LB-01', sub: 'Load balancer' },
    { id: 'srv', u: 7, use: 'server-2u', label: 'hv-1', sub: 'Hypervisor · 3 VMs' }] }],
    marks: [{ for: 'srv', style: 'marker', n: '1' }, { for: 'lb', style: 'chip', text: 'PROD', color: '#3CC98A' }],
    legend: { items: [{ swatch: 'badge', n: '1', colors: ['$accentDeep', '$accentBright'], text: 'Patch window Sunday' }] } },
};
