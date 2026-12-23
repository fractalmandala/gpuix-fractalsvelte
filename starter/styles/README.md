The layers of [fractalstyler](https://www.npmjs.com/package/@fractaldesign/fractalstyler),
copied here so the values can be edited in place — `rem` to `px`, a different type scale, a
colour of your own. `index.css` imports them in the order the cascade needs.

They are local copies, not a dependency's files: `npm view @fractaldesign/fractalstyler` tells
you what changed upstream, and re-copying a layer is a diff. The package is still in
`package.json` for its type declarations and `registry.json`.

What GPUI cannot take is skipped with one line per kind, printed on startup: `@media` and
`@supports` blocks, descendant and attribute selectors, and properties GPUI has no field for
(`box-shadow`, `transform`, `transition`, `z-index`, `letter-spacing`, `text-transform`).

`modular.css` and `custom.css` are not imported by `index.css`: `modular.css` is the optional
module layer, and `custom.css` is a scratch layer for your own classes — import them where you
need them, after `index.css`.
