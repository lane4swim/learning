// browse.bulk addTags {tags} (FR-099, FR-051): adds tags to the notes of the selection; a tag the
// note already has in any letter case is kept as it is.
import { sameTag } from '../../../../domain/model/tags';
import { changeNotes, tagsArg, type BulkRun } from '../commands';

export const name = 'addTags';

export function validate(args: unknown): string[] {
  return tagsArg(args);
}

export function run(bulk: BulkRun, tags: string[]): Promise<number> {
  return changeNotes(bulk, (note) => {
    const missing = tags.filter((tag) => !note.tags.some((own) => sameTag(own, tag)));
    return missing.length === 0 ? null : { ...note, tags: [...note.tags, ...missing] };
  });
}
