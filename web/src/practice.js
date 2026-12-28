// A page to practise on: the ocean, drawn to scale at one pixel per metre.
const MARKS = [
  [0, 'Sea level', 'Flick up to dive.'],
  [200, 'The twilight zone begins', 'Too little sunlight for plants to grow.'],
  [332, 'Deepest scuba dive', 'Ahmed Gabr, 2014.'],
  [564, 'Emperor penguin', 'The deepest dive recorded for a bird.'],
  [1000, 'The midnight zone begins', 'No sunlight reaches past here.'],
  [2992, "Cuvier's beaked whale", 'The deepest dive recorded for a mammal.'],
  [3800, 'Wreck of the Titanic', 'Found in 1985.'],
  [6000, 'The hadal zone begins', 'Only the ocean trenches go deeper.'],
  [8849, 'Mount Everest, upside down', 'Its summit would reach this far.'],
  [10935, 'Challenger Deep', 'The deepest known point in the ocean.'],
];
const BOTTOM = 11200;

export function createPractice(root, sea, depth) {
  let zoom = 1;
  let y = 0;
  sea.style.height = `${BOTTOM}px`;
  for (const [m, title, text] of MARKS) {
    const el = document.createElement('article');
    el.style.top = `${m + 40}px`;
    if (m > 10000) el.className = 'end';
    el.innerHTML = '<span></span><h2></h2><p></p>';
    el.children[0].textContent = `${m.toLocaleString('en')} m`;
    el.children[1].textContent = title;
    el.children[2].textContent = text;
    sea.append(el);
  }
  const show = () => {
    const metres = Math.round(root.scrollTop / zoom);
    depth.textContent = `${Math.min(metres, 10935).toLocaleString('en')} m`;
  };
  root.addEventListener('scroll', () => {
    if (Math.abs(root.scrollTop - y) > 2) y = root.scrollTop; // moved by wheel or touch
    show();
  });
  return {
    scroll(px) {
      y = Math.max(0, Math.min(root.scrollHeight - root.clientHeight, y + px));
      root.scrollTop = y;
    },
    zoom(k) {
      const next = Math.max(0.35, Math.min(4, zoom * k));
      const mid = root.clientHeight / 2;
      y = ((y + mid) * next) / zoom - mid;
      zoom = next;
      sea.style.zoom = zoom;
      this.scroll(0);
      show();
    },
    get state() {
      return { y, zoom };
    },
  };
}
