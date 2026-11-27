/**
 * @muralink/editor/syntax — the dialect as STRINGS, nothing else.
 *
 * Everything here runs without a DOM, without React and without a stylesheet:
 * a server, a check script, a module's pure engine can read and write the
 * same links and blocks the editor draws. The React surface is `.` (index.ts).
 */

export {
  INSTANCE_SCHEME, INSTANCE_DRAG_MIME, formatInstanceLink, parseInstanceHref,
  matchInstanceLine, readInstanceDrag, isInstanceDrag,
} from './engine/instance.js'
export type { InstanceRef } from './engine/instance.js'
export { readDoneStamp, stripDoneStamp, formatDoneStamp, formatRelative } from './engine/stamp.js'
export { matchTaskLine, isEmptyTaskLine } from './engine/tasks.js'
export type { TaskLine } from './engine/tasks.js'
export { segmentText, defaultIsWidgetLine } from './engine/segments.js'
export type { Segment, TextSegment, SegmentIdAt } from './engine/segments.js'
