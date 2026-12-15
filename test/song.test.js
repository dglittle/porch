// node test/song.test.js
// Lifts the beat and song makers out of index.html and checks that every song
// they can make is a song: the right parts, chords that stay a while and fit the
// key, a band whose notes land inside the bar, and a drummer who plays the
// chorus bigger than the verse and the bridge smaller.
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const src = html.split("// <song>")[1].split("// </song>")[0];
const { STYLES, KEYS, PITCHES, INSTRUMENTS, makeSong, makeChord, makeBeat, drumParts } =
  new Function(src + "; return { STYLES, KEYS, PITCHES, INSTRUMENTS, makeSong, makeChord, makeBeat, drumParts };")();

const pc = m => ((m % 12) + 12) % 12;

// the keys' hands, by name: close together, nothing growling at the bottom,
// and from one chord to the next the shared notes stay where they are
const expect = {
  Gmaj7: [55, 59, 62, 66], Cmaj7: [55, 59, 60, 64], Em7: [55, 59, 62, 64], Am7: [55, 57, 60, 64],
  Dsus4: [55, 57, 62, 67], Amaj7: [57, 61, 64, 68], G: [55, 59, 62, 67], Dm7: [57, 60, 62, 65], D7: [57, 60, 62, 66],
};
for (const [name, notes] of Object.entries(expect)) {
  const [, letter, kind] = name.match(/^([A-G][♯♭]?)(.*)$/);
  const chord = makeChord(PITCHES.indexOf(letter), kind);
  assert.deepStrictEqual(chord.notes, notes, name + " is voiced wrong: " + chord.notes);
}

// the notes a song in a key may use: the major scale, or the minor one with either sixth
const IN_KEY = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 9, 10] };

let songs = 0, shortest = Infinity, longest = 0, most = 0, changesIn = 0, parts = 0;
const seen = new Set();
for (let seed = 1; seed <= 400; seed++) {
  for (const key of KEYS) {
    const song = makeSong(seed * 7919, key.id);
    songs++;
    const where = `seed ${seed} in ${key.id}`;
    assert.strictEqual(song.key.id, key.id);

    // the parts: an intro, at least two verses, two choruses and a bridge, an ending
    const kinds = song.sections.map(s => s.kind);
    assert.strictEqual(kinds[0], "intro", where);
    assert.strictEqual(kinds[kinds.length - 1], "end", where);
    assert(kinds.filter(k => k === "verse").length >= 2, where + ": too few verses");
    assert(kinds.filter(k => k === "chorus").length >= 2, where + ": too few choruses");
    assert.strictEqual(kinds.filter(k => k === "bridge").length, 1, where);
    song.sections.forEach(sec => {
      if (sec.kind !== "intro" && sec.kind !== "end") assert.strictEqual(sec.chords.length, 8, where);
    });
    const part = kind => song.sections.find(s => s.kind === kind);
    const names = kind => part(kind).chords.map(c => c.name).join(" ");
    const opens = ["verse", "chorus", "bridge"].map(kind => part(kind).chords[0].name);
    assert.strictEqual(new Set(opens).size, 3, where + ": two parts open on the same chord: " + opens);

    // chords stay a while: at most three changes in a part, and never a bar each for long
    song.sections.forEach(sec => {
      const changes = sec.chords.filter((c, i) => i && c !== sec.chords[i - 1]).length;
      assert(changes <= 3, where + ": " + sec.label + " changes chord " + changes + " times");
      most = Math.max(most, changes);
      changesIn += changes; parts++;
    });
    seen.add(names("verse") + " | " + names("chorus") + " | " + names("bridge"));

    // the bars line up with the parts
    assert.strictEqual(song.bars.length, song.sections.reduce((n, s) => n + s.chords.length, 0));
    song.sections.forEach((sec, s) => {
      assert.strictEqual(song.bars[sec.at].s, s);
      assert.strictEqual(song.bars[sec.at].i, 0);
    });
    assert.strictEqual(song.loopAt, song.sections[1].at);
    assert.strictEqual(song.endAt, song.bars.length - 3);
    shortest = Math.min(shortest, song.bars.length);
    longest = Math.max(longest, song.bars.length);

    // it starts and ends at home
    const home = song.bars[song.bars.length - 1].chord;
    assert.strictEqual(home.pc, key.tonic, where + ": doesn't end on the key note");
    assert.strictEqual(/^m(?!aj)/.test(home.kind), !!key.minor, where + ": ends on " + home.name);

    // every chord is in the key, and the band has real notes to play for it
    song.bars.forEach(({ chord }) => {
      assert.strictEqual(chord.notes.length, 4, where + ": " + chord.name);
      assert.strictEqual(pc(chord.root), chord.pc, where + ": " + chord.name + " has the wrong note in the bass");
      assert.strictEqual(pc(chord.fifth), (chord.pc + 7) % 12, where + ": " + chord.name);
      assert(song.scale.includes(pc(chord.lead)) && chord.root - chord.lead >= 1 && chord.root - chord.lead <= 3, where + ": a bad step up to " + chord.name);
      [chord.root, chord.fifth, chord.lead].forEach(m => assert(m >= 28 && m <= 45, where + ": " + chord.name + "'s bass is out of range: " + m));
      chord.notes.forEach((m, i) => {
        assert(chord.tones.includes(pc(m)), where + ": " + chord.name + " has a wrong note");
        assert(m >= 55 && m <= 79, where + ": " + chord.name + " is out of the keys' range");
        if (i) assert(m > chord.notes[i - 1], where + ": " + chord.name + " is out of order");
      });
      assert(chord.notes[1] - chord.notes[0] > 1, where + ": " + chord.name + " growls");
      chord.tones.forEach(t => {
        assert(chord.notes.some(m => pc(m) === t), where + ": " + chord.name + " is missing a note");
        assert(IN_KEY[song.mode].includes((t - key.tonic + 12) % 12), where + ": " + chord.name + " isn't in the key");
      });
    });

    // the scale suggested for soloing has the key note and five notes
    assert.strictEqual(song.scale.length, 5);
    assert.strictEqual(song.scale[0], key.tonic);
  }

  // the same seed makes the same song, and another key only moves it
  const a = makeSong(seed, "G"), b = makeSong(seed, "G"), c = makeSong(seed, "D");
  assert.deepStrictEqual(a.bars.map(x => x.chord.name), b.bars.map(x => x.chord.name));
  assert.deepStrictEqual(a.bars.map(x => (x.chord.pc + 5) % 12), c.bars.map(x => (x.chord.pc + 10) % 12));
  assert(KEYS.includes(makeSong(seed).key), "no key chosen");
}
assert(seen.size > 150, "only " + seen.size + " different songs");

// every style's band plays inside its bar, starts on the one, and holds each note a sensible time
for (const style of STYLES) {
  assert.strictEqual(style.plans.length, 3, style.id);
  style.comps.forEach((text, i) => {
    const plan = style.plans[i];
    assert.strictEqual(plan.length, style.steps, style.id);
    text.split(" ").forEach(part => {
      const [at, stroke] = part.split(":");
      assert(+at >= 0 && +at < style.steps, `${style.id}: a note on step ${at} of ${style.steps}`);
      assert(/^([baw]|[Kk1234]>?)$/.test(stroke), `${style.id}: what is "${stroke}"?`);
    });
    assert.strictEqual(plan.flat().length, text.split(" ").length, style.id);
    assert(plan[0].some(s => s.stroke === "b"), style.id + ": no bass on the one");
    assert(plan.flat().some(s => "Kk1234".includes(s.stroke)), style.id + ": no keys");
    plan.flat().forEach(s => assert(s.steps >= 1 && s.steps <= style.steps, style.id + ": a note of " + s.steps + " steps"));
    // the bass never plays two notes at once
    const bass = plan.flat().filter(s => "baw".includes(s.stroke));
    assert.strictEqual(bass.reduce((n, s) => n + s.steps, 0), style.steps, style.id + ": the bass's notes don't fill the bar");
  });
}

// the drummer makes each part of a song out of the beat as written
const hits = cells => Object.values(cells).flat().filter(Boolean).length;
const weight = cells => Object.values(cells).flat().reduce((a, b) => a + b, 0);
let beats = 0;
for (const style of STYLES) {
  for (let seed = 1; seed <= 300; seed++) {
    const beat = makeBeat(style.id, seed * 104729), written = JSON.stringify(beat.cells);
    const where = `${style.id}, seed ${seed}`;
    const parts = drumParts(style, beat.cells, beat.seed);
    beats++;
    assert.deepStrictEqual(Object.keys(parts), ["intro", "verse", "chorus", "bridge", "build", "end"]);
    assert.strictEqual(JSON.stringify(beat.cells), written, where + ": making the parts changed the beat");
    assert.deepStrictEqual(parts, drumParts(style, beat.cells, beat.seed), where + ": the parts aren't the same twice");
    assert.strictEqual(parts.verse, beat.cells, where + ": the verse isn't the beat as written");
    for (const [name, cells] of Object.entries(parts)) {
      assert.deepStrictEqual(Object.keys(cells), INSTRUMENTS.map(i => i.id), where);
      Object.values(cells).forEach(row => {
        assert.strictEqual(row.length, style.steps, `${where}: a ${name} of ${row.length} steps`);
        assert(row.every(v => v === 0 || v === 1 || v === 2), `${where}: a strange hit in the ${name}`);
      });
      assert(cells.kick[0], `${where}: the ${name} has no kick on the one`);
    }
    const { intro, verse, chorus, bridge, build } = parts;
    // the chorus is the verse and more, on the full snare
    assert(hits(chorus) > hits(verse) && weight(chorus) > weight(verse), where + ": the chorus isn't bigger than the verse");
    assert(!hits({ stick: chorus.stick }), where + ": the rim in a chorus");
    INSTRUMENTS.forEach(({ id }) => verse[id].forEach((v, s) => {
      if (v && id !== "stick") assert(chorus[id][s] >= v, `${where}: the chorus drops the ${id} on step ${s}`);
      if (v && id === "stick") assert(chorus.brush[s] >= v, `${where}: the chorus drops the rim on step ${s}`);
    }));
    assert(hits({ t: chorus.tamb }) > hits({ t: verse.tamb }), where + ": no more tambourine in the chorus");
    assert.strictEqual(hits({ k: chorus.kick }), hits({ k: verse.kick }) + 1, where + ": no push from the kick in the chorus");
    // the bridge is less, on the rim
    assert(hits(bridge) < hits(verse) && weight(bridge) < weight(verse), where + ": the bridge isn't smaller than the verse");
    assert(!hits({ b: bridge.brush, t: bridge.tamb }), where + ": a snare or a tambourine in the bridge");
    assert(hits({ s: bridge.stick }) >= 1, where + ": no rim in the bridge");
    assert.strictEqual(hits({ k: bridge.kick }), 1, where + ": the bridge's kick isn't just the one");
    assert(!Object.values(bridge).flat().includes(2) || bridge.kick[0] === 2, where);
    // and it builds on the way out
    assert.strictEqual(hits({ k: build.kick }), style.steps / style.perBeat, where + ": the build isn't a kick on every beat");
    assert.deepStrictEqual({ ...build, kick: 0 }, { ...bridge, kick: 0 }, where + ": the build isn't the bridge");
    // the intro is the verse without the hands
    assert(!hits({ b: intro.brush, s: intro.stick, t: intro.tamb }), where + ": hands in the intro");
    assert.deepStrictEqual([intro.kick, intro.hat, intro.shaker], [verse.kick, verse.hat, verse.shaker], where);
  }
}
// a beat with something taken out of it by hand keeps it out
{
  const beat = makeBeat("boomchick", 5);
  beat.cells.kick.fill(0); beat.cells.brush.fill(0); beat.cells.stick.fill(0);
  const parts = drumParts(beat.style, beat.cells, beat.seed);
  ["chorus", "bridge", "build"].forEach(name => {
    assert(!hits({ k: parts[name].kick, b: parts[name].brush, s: parts[name].stick }), "the " + name + " brings back what was rubbed out");
  });
}

console.log(`ok: ${beats} beats, each with a chorus bigger than its verse and a bridge smaller`);
console.log(`ok: ${songs} songs (${seen.size} different), ${shortest} to ${longest} bars, `
  + `${(changesIn / parts).toFixed(1)} chord changes a part (at most ${most})`);
