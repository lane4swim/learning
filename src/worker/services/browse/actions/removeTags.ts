// browse.bulk removeTags {tags} (FR-099, FR-051): removes tags from the notes of the selection,
// in any letter case.
import { sameTag } from '../../../../domain/model/tags';
import { changeNotes, tagsArg, type BulkRun } from '../commands';

export const name = 'removeTags';

export function validate(args: unknown): string[] {
  return tagsArg(args);
}

export function run(bulk: BulkRun, tags: string[]): Promise<number> {
  return changeNotes(bulk, (note) => {
    const kept = note.tags.filter((own) => !tags.some((tag) => sameTag(own, tag)));
    return kept.length === note.tags.length ? null : { ...note, tags: kept };
  });
}
