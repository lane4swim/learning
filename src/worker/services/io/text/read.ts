// Reading a text file (WF-07 steps 1–3): encoding, # headers and separator from the first 64 kB,
// then the whole file as a stream of rows. Nothing here touches the database.
import { DETECT_BYTES, detectEncoding, detectSeparator, type EncodingInfo } from '../../../../domain/csv/detect';
import { readHeaderBlock, type HeaderBlock } from '../../../../domain/csv/headers';
import { createRowParser, parseRows, type Separator, type TextRow } from '../../../../domain/csv/parse';
import type { MethodContext } from '../../../rpc/types';

export const READ_PHASE = 'import.read';

export interface TextPrefix extends EncodingInfo {
  /** The decoded first 64 kB (BOM removed). */
  text: string;
  /** True if the file is longer than the window. */
  truncated: boolean;
  block: HeaderBlock;
  separator: Separator;
}

export async function readPrefix(file: Blob, separator?: Separator): Promise<TextPrefix> {
  const bytes = new Uint8Array(await file.slice(0, DETECT_BYTES).arrayBuffer());
  const encoding = detectEncoding(bytes);
  // `stream: true` keeps a multi-byte character cut off at the end of the window out of the text.
  const text = new TextDecoder(encoding.encoding).decode(bytes, { stream: true });
  const block = readHeaderBlock(text);
  return {
    ...encoding,
    text,
    truncated: file.size > DETECT_BYTES,
    block,
    separator: separator ?? block.headers.separator ?? detectSeparator(text),
  };
}

/** The complete rows inside the window (a last row cut off by the window is left out). */
export function prefixRows(prefix: TextPrefix): TextRow[] {
  const rows = parseRows(prefix.text, prefix.separator, { skipHashLines: true });
  return prefix.truncated ? rows.slice(0, -1) : rows;
}

/** WF-07 step 3: parses the whole file as a stream; progress and cancel between chunks. */
export async function readAllRows(
  file: Blob,
  prefix: Pick<TextPrefix, 'encoding' | 'separator'>,
  ctx: MethodContext,
): Promise<TextRow[]> {
  const decoder = new TextDecoder(prefix.encoding);
  const parser = createRowParser(prefix.separator, { skipHashLines: true });
  const rows: TextRow[] = [];
  const reader = file.stream().getReader();
  let done = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      done += chunk.value.byteLength;
      for (const row of parser.push(decoder.decode(chunk.value, { stream: true }))) rows.push(row);
      ctx.progress({ phase: READ_PHASE, done, total: file.size });
      ctx.throwIfCancelled();
    }
  } finally {
    reader.releaseLock();
  }
  for (const row of parser.push(decoder.decode())) rows.push(row);
  for (const row of parser.end()) rows.push(row);
  return rows;
}
