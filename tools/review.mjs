// node tools/review.mjs [name ...]  ->  review/round-NN.png with every staged variant side by side
// a demo with "audiences": ["intern", "extern"] gets one row per audience, "cellHeight": px for portrait demos.
// "scenes": [ {scene}, ... ] renders one row per scene (e.g. 2D, iso, rack), each with "title"/"cellHeight" of its own.
// A variant with "kind": "design" is applied as the design of every scene. A scene with "cells": [{ "label", "note",
// ...scene keys }] is a comparison row of its own (e.g. a colour scheme before/after), independent of the variants.
import fs from 'node:fs';
import path from 'node:path';
import { build, merge, readJSON, ROOT, theme } from '../engine/scene.mjs';
import { board } from './board.mjs';

// background of a rendered scene (letterbox colour of its board cell, so light designs get no dark bars)
const bg = (scene, candidate) => {
  const b = scene.background ?? '$bg';
  return typeof b === 'string' && b.startsWith('$') ? theme(scene, { candidate }).tokens.color[b.slice(1)] : b ?? '#ffffff';
};

const STAGING = path.join(ROOT, 'staging');
const names = process.argv.slice(2).length ? process.argv.slice(2)
  : fs.readdirSync(STAGING).filter(n => !n.startsWith('_') && fs.statSync(path.join(STAGING, n)).isDirectory());
if (!names.length) { console.error('nothing staged'); process.exit(1); }

const rows = names.flatMap(name => {
  const dir = path.join(STAGING, name);
  const demo = readJSON(path.join(dir, 'demo.json'));
  const variants = fs.readdirSync(dir).filter(f => /^[A-Z]\.json$/.test(f)).sort();
  return (demo.scenes ?? [demo]).flatMap(({ title: sub, cells, cellHeight, ...scene }) =>
    (scene.audiences ?? demo.audiences ?? [undefined]).map(audience => ({
      title: [name, sub, audience && `(${audience})`].filter(Boolean).join(' '),
      height: cellHeight ?? demo.cellHeight,   // taller cells for portrait demos (e.g. racks)
      cells: cells ? cells.map(({ label, note, ...own }) => { const sc = merge(scene, own); return { label, note, svg: build(sc, { audience }).svg, bg: bg(sc) }; })
        : variants.map(f => {
          const candidate = readJSON(path.join(dir, f));
          return { label: f[0], note: candidate.note, svg: build(scene, { candidate, audience }).svg, bg: bg(scene, candidate) };
        }),
    })));
});

const dir = path.join(ROOT, 'review');
fs.mkdirSync(dir, { recursive: true });
const n = fs.readdirSync(dir).filter(f => /^round-\d+\.png$/.test(f)).length + 1;
const out = path.join(dir, `round-${String(n).padStart(2, '0')}.png`);
board(rows, out, { title: `Review Runde ${n}: ${names.join(', ')}` });
console.log(out);
