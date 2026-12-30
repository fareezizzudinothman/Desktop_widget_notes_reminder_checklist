'use strict';
// Ready-made icons as 24x24 line drawings. Loaded by both pages, and by the main process for the names.
const ICONS = {
  note: { label: 'Note', path: 'M6 8h12M6 12h12M6 16h7' },
  pencil: { label: 'Pencil', path: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3' },
  check: { label: 'Tick', path: 'M5 12.5l4.5 4.5L19 7.5' },
  bell: { label: 'Bell', path: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4' },
  star: { label: 'Star', path: 'M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7L12 17l-5.1 2.7 1-5.7-4.1-4 5.7-.8z' },
  heart: { label: 'Heart', path: 'M12 19.5C5 15 4 11.5 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 2.5-1 6-8 10.5z' },
  coffee: { label: 'Coffee', path: 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M12 3v3' },
  smile: { label: 'Smile', path: 'M7.5 14a5.5 5.5 0 0 0 9 0M8.5 9h.01M15.5 9h.01' },
};

if (typeof module !== 'undefined') module.exports = { ICONS };
