import type { Track } from './types';

type Range = NonNullable<Track['selection']>;

/** A/B lanes share times in seconds, even if their durations differ. */
export function setSelection(track: Track, range: Range | null): void {
  if (range && track.loaded) {
    const end = Math.min(range.end, track.duration);
    range = range.start < end ? { start: range.start, end } : null;
  }
  track.selection = range;
  drawSelection(track);
}

/** All channels inherit the same overlay, independent of canvas resolution. */
export function drawSelection(track: Track, range = track.selection): void {
  const wrapper = track.chViews[0]?.wrapper ?? track.wrapper;
  const body = wrapper?.closest<HTMLElement>('.track-body');
  if (!body) return;
  const span = track.viewEnd - track.viewStart;
  if (!range || span <= 0 || range.end <= track.viewStart || range.start >= track.viewEnd) {
    body.classList.remove('has-selection');
    return;
  }
  // Let the wrappers clip offscreen edges so panning never draws a false boundary.
  body.style.setProperty('--selection-left', (range.start - track.viewStart) / span * 100 + '%');
  body.style.setProperty('--selection-width', (range.end - range.start) / span * 100 + '%');
  body.classList.add('has-selection');
}

/** A single pointer gesture is either a seek, an audition or a zoom. */
export function bindTimeGesture(
  lane: HTMLElement,
  track: Track,
  onSeek: (time: number) => void,
  onPreview: (range: Range) => void,
  onZoom: (range: Range) => void,
): void {
  lane.addEventListener('pointerdown', down => {
    if (!down.isPrimary || down.button !== 0 || !track.loaded) return;
    const rect = lane.getBoundingClientRect();
    const span = track.viewEnd - track.viewStart;
    if (!rect.width || span <= 0) return;
    const origin = track.viewStart;
    const toTime = (x: number) => origin + span * Math.max(0, Math.min(1, (x - rect.left) / rect.width));
    const anchor = toTime(down.clientX);
    const rangeAt = (x: number) => {
      const time = toTime(x);
      return { start: Math.min(anchor, time), end: Math.max(anchor, time) };
    };

    const zoomBox = down.shiftKey ? document.createElement('div') : null;
    if (zoomBox) {
      zoomBox.className = 'zoom-selection';
      lane.appendChild(zoomBox);
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      const range = rangeAt(e.clientX);
      if (zoomBox) {
        zoomBox.style.left = (range.start - origin) / span * 100 + '%';
        zoomBox.style.width = (range.end - range.start) / span * 100 + '%';
      } else {
        drawSelection(track, range);
      }
    };
    const cancel = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && lane.hasPointerCapture(down.pointerId)) {
        lane.releasePointerCapture(down.pointerId);
      }
    };
    const finish = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      document.removeEventListener('keydown', cancel);
      lane.removeEventListener('pointermove', move);
      lane.removeEventListener('pointerup', finish);
      lane.removeEventListener('lostpointercapture', finish);
      zoomBox?.remove();
      drawSelection(track);
      if (e.type !== 'pointerup' || !lane.isConnected) return;
      const range = rangeAt(e.clientX);
      if ((range.end - range.start) / span * rect.width < 4) onSeek(anchor);
      else if (zoomBox) onZoom(range);
      else onPreview(range);
    };
    lane.setPointerCapture(down.pointerId);
    document.addEventListener('keydown', cancel);
    lane.addEventListener('pointermove', move);
    lane.addEventListener('pointerup', finish);
    lane.addEventListener('lostpointercapture', finish);
  });
}
