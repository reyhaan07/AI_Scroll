// Scrolls and zooms whatever app is under the mouse pointer.
// Each platform file exports { scroll(px), zoom(logFactor), note? }.
module.exports = function loadInput() {
  const file = { win32: './win32', darwin: './darwin', linux: './linux' }[process.platform];
  if (!file) throw new Error(`AI Scroll cannot control other apps on ${process.platform}.`);
  return require(file)();
};
