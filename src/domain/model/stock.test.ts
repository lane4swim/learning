// TC-130 (unit half): stock collection content of spec §8.7 with the defaults of Appendix F.2.1
// and F.2.3, and the creation time crt (BR-010, spec v0.11).
import { describe, expect, it } from 'vitest';
import { creationTime, DEFAULT_CSS, stockCollection } from './stock';

const NOW = 1_734_264_000_000; // 2024-12-15T12:00:00Z
const IDS = [NOW, NOW + 1, NOW + 2, NOW + 3, NOW + 4];

function build() {
  return stockCollection({ nowMs: NOW, timezoneOffset: -60, notetypeIds: IDS });
}

/** §8.7, transcribed. */
const BASIC_FRONT = '{{Front}}';
const BASIC_BACK = '{{FrontSide}}<hr id=answer>{{Back}}';
const REVERSE_BACK = '{{FrontSide}}<hr id=answer>{{Front}}';
const EXPECTED = [
  {
    name: 'Basic',
    type: 0,
    fields: ['Front', 'Back'],
    templates: [['Card 1', BASIC_FRONT, BASIC_BACK]],
  },
  {
    name: 'Basic (and reversed card)',
    type: 0,
    fields: ['Front', 'Back'],
    templates: [
      ['Card 1', BASIC_FRONT, BASIC_BACK],
      ['Card 2', '{{Back}}', REVERSE_BACK],
    ],
  },
  {
    name: 'Basic (optional reversed card)',
    type: 0,
    fields: ['Front', 'Back', 'Add Reverse'],
    templates: [
      ['Card 1', BASIC_FRONT, BASIC_BACK],
      ['Card 2', '{{#Add Reverse}}{{Back}}{{/Add Reverse}}', REVERSE_BACK],
    ],
  },
  {
    name: 'Basic (type in the answer)',
    type: 0,
    fields: ['Front', 'Back'],
    templates: [['Card 1', '{{Front}}<br>{{type:Back}}', '{{Front}}<hr id=answer>{{type:Back}}']],
  },
  {
    name: 'Cloze',
    type: 1,
    fields: ['Text', 'Back Extra'],
    templates: [['Cloze', '{{cloze:Text}}', '{{cloze:Text}}<br>{{Back Extra}}']],
  },
];

describe('stock note types (§8.7)', () => {
  it('creates the five stock note types in order with the given ids', () => {
    const { notetypes } = build();
    expect(notetypes.map((n) => n.name)).toEqual(EXPECTED.map((e) => e.name));
    expect(notetypes.map((n) => n.id)).toEqual(IDS);
  });

  it.each(EXPECTED)('$name: kind, fields and templates', (expected) => {
    const nt = build().notetypes.find((n) => n.name === expected.name);
    expect(nt).toBeDefined();
    if (!nt) return;
    expect(nt.type).toBe(expected.type);
    expect(nt.sortf).toBe(0);
    expect(nt.mod).toBe(NOW / 1000);
    expect(nt.flds.map((f) => [f.name, f.ord])).toEqual(expected.fields.map((name, ord) => [name, ord]));
    for (const f of nt.flds) expect(f).toMatchObject({ font: 'Arial', size: 20, sticky: false, rtl: false });
    expect(nt.tmpls.map((t) => [t.name, t.qfmt, t.afmt])).toEqual(expected.templates);
    nt.tmpls.forEach((t, ord) => {
      expect(t).toMatchObject({ ord, bqfmt: '', bafmt: '', did: null });
    });
  });

  it('uses the default CSS, plus the cloze rules for Cloze', () => {
    expect(DEFAULT_CSS).toBe(
      '.card { font-family: arial; font-size: 20px; text-align: center; color: black; background-color: white; }',
    );
    const { notetypes } = build();
    for (const nt of notetypes.slice(0, 4)) expect(nt.css).toBe(DEFAULT_CSS);
    const cloze = notetypes[4];
    expect(cloze?.css).toContain(DEFAULT_CSS);
    expect(cloze?.css).toContain('.cloze { font-weight: bold; color: blue; }');
    expect(cloze?.css).toContain('.nightMode .cloze { color: lightblue; }');
  });

  it('needs exactly five ids', () => {
    expect(() => stockCollection({ nowMs: NOW, timezoneOffset: 0, notetypeIds: [1, 2] })).toThrow(RangeError);
  });
});

describe('Default deck and preset (FR-002, F.2.2, F.2.3)', () => {
  it('creates deck 1 "Default" on preset 1', () => {
    const { decks } = build();
    expect(decks).toHaveLength(1);
    expect(decks[0]).toMatchObject({ id: 1, name: 'Default', nameKey: 'default', dyn: 0, conf: 1, mod: NOW / 1000 });
  });

  it('creates preset 1 "Default" with the F.2.3 defaults and no v3 enum keys', () => {
    const { presets } = build();
    expect(presets).toHaveLength(1);
    const preset = presets[0];
    expect(preset).toMatchObject({
      id: 1,
      name: 'Default',
      mod: NOW / 1000,
      new: { delays: [1, 10], ints: [1, 4, 0], initialFactor: 2500, perDay: 20, order: 1, bury: false },
      rev: { perDay: 200, ease4: 1.3, ivlFct: 1, maxIvl: 36500, hardFactor: 1.2, bury: false },
      lapse: { delays: [10], mult: 0, minInt: 1, leechFails: 8, leechAction: 1 },
      maxTaken: 60,
      timer: 0,
      autoplay: true,
      replayq: true,
      buryInterdayLearning: false,
      desiredRetention: 0.9,
    });
    for (const key of ['newMix', 'interdayLearningMix', 'newSortOrder', 'newGatherPriority', 'reviewOrder']) {
      expect(preset).not.toHaveProperty(key);
    }
    for (const key of ['fsrsParams6', 'fsrsParams5', 'fsrsWeights']) expect(preset).not.toHaveProperty(key);
  });
});

describe('collection config (F.2.1) and settings', () => {
  it('has every F.2.1 default, Basic as curModel and the device offset', () => {
    const { config, settings } = build();
    expect(config).toEqual({
      crt: creationTime(NOW, -60, 4),
      curDeck: 1,
      activeDecks: [1],
      curModel: IDS[0],
      nextPos: 1,
      sortType: 'noteFld',
      sortBackwards: false,
      schedVer: 2,
      sched2021: true,
      rollover: 4,
      collapseTime: 1200,
      timeLim: 0,
      estTimes: true,
      dueCounts: true,
      addToCur: true,
      dayLearnFirst: false,
      newSpread: 0,
      fsrs: false,
      creationOffset: -60,
      localOffset: -60,
    });
    expect(settings).toEqual({});
  });
});

describe('creation time crt (BR-010)', () => {
  it('is the rollover hour of the creation day in local time', () => {
    // 2024-12-15 12:00Z in UTC+1 (offset -60) is 13:00 local → 04:00 local = 03:00Z.
    expect(creationTime(1_734_264_000_000, -60, 4)).toBe(1_734_231_600);
  });

  it('before the rollover hour it is the previous day', () => {
    // 2024-12-15 01:00Z in UTC+1 is 02:00 local → 2024-12-14 04:00 local = 03:00Z.
    expect(creationTime(1_734_224_400_000, -60, 4)).toBe(1_734_145_200);
  });

  it('works west of UTC across a date line change', () => {
    // 2024-07-01 02:00Z in UTC-5 (offset 300) is 2024-06-30 21:00 local → 04:00 local = 09:00Z.
    expect(creationTime(1_719_799_200_000, 300, 4)).toBe(1_719_738_000);
  });

  it('exactly at the rollover hour belongs to the new day', () => {
    expect(creationTime(1_734_231_600_000, -60, 4)).toBe(1_734_231_600);
  });
});
