// Schema v1: the initial store layout of spec §8.4.1.
import type { Migration } from './runner';

export const v1: Migration = {
  version: 1,
  upgrade(db) {
    db.createObjectStore('meta', { keyPath: 'key' });

    db.createObjectStore('decks', { keyPath: 'id' }).createIndex('nameKey', 'nameKey', { unique: true });

    db.createObjectStore('presets', { keyPath: 'id' });

    db.createObjectStore('notetypes', { keyPath: 'id' }).createIndex('name', 'name');

    const notes = db.createObjectStore('notes', { keyPath: 'id' });
    notes.createIndex('guid', 'guid', { unique: true });
    notes.createIndex('mid', 'mid');
    notes.createIndex('tags', 'tags', { multiEntry: true });
    notes.createIndex('dup', ['mid', 'csum']);
    notes.createIndex('mod', 'mod');

    const cards = db.createObjectStore('cards', { keyPath: 'id' });
    cards.createIndex('nid', 'nid');
    cards.createIndex('sched', ['did', 'queue', 'due']);
    cards.createIndex('queueDue', ['queue', 'due']);
    cards.createIndex('flags', 'flags');
    cards.createIndex('mod', 'mod');

    db.createObjectStore('revlog', { keyPath: 'id' }).createIndex('cid', 'cid');

    db.createObjectStore('dailyStats', { keyPath: ['day', 'did'] }).createIndex('day', 'day');

    db.createObjectStore('media', { keyPath: 'name' }).createIndex('sha1', 'sha1');

    db.createObjectStore('undo', { keyPath: 'seq', autoIncrement: true });
  },
};
