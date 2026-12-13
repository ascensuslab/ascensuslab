// A stylesheet a component imports (`import "./x.css"`) reads as nothing under tsx, so a golden can import that
// component's module graph (Next bundles the CSS; node cannot parse it). Used with `tsx --require`.
require.extensions[".css"] = (m) => {
  m.exports = {};
};
