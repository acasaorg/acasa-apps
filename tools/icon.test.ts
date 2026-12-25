import { expect, test } from "bun:test";

import { check } from "./check.ts";
import { checkIcon } from "./icon.ts";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const XLINK = 'xmlns:xlink="http://www.w3.org/1999/xlink"';
const svg = (inside: string, attributes = "") => `<svg ${NS} ${attributes}>${inside}</svg>`;

/** Each icon has one thing wrong, and the message has to be about that. */
function refuses(cases: Record<string, [icon: string, message: string]>) {
  for (const [name, [icon, message]] of Object.entries(cases)) {
    test(`refuses ${name}`, () => {
      expect(checkIcon(icon).join("\n")).toContain(message);
    });
  }
}

// The first six passed when the check only searched the text.
refuses({
  "a script with a namespace prefix": [
    svg("<s:script>alert(1)</s:script>", 'xmlns:s="http://www.w3.org/2000/svg"'),
    '"s:script" is not allowed',
  ],
  "a javascript: link written with a character reference": [
    svg('<a href="java&#115;cript:alert(1)"><path d="M0 0"/></a>'),
    '"href" of "a" may only link inside the file',
  ],
  "an event attribute without a space before it": ["<svg/onload=alert(1)>", "not well-formed"],
  "a script inside a DOCTYPE entity": [
    `<!DOCTYPE svg [<!ENTITY x "<script>alert(1)</script>">]>${svg("&x;")}`,
    "not well-formed",
  ],
  "a foreignObject with an iframe": [
    svg('<foreignObject><iframe src="https://example.com/"/></foreignObject>'),
    '"foreignObject" is not allowed',
  ],
  "a file that only mentions svg in a comment": [
    "<!-- <svg > --><html/>",
    "the outermost element must be svg",
  ],
});

refuses({
  "a DOCTYPE that is never used": [`<!DOCTYPE svg>${svg("")}`, "a DOCTYPE is not allowed"],
  "a stylesheet instruction": [
    `<?xml-stylesheet href="https://example.com/a.css"?>${svg("")}`,
    '"xml-stylesheet" is not allowed',
  ],
  "another encoding": [`<?xml version="1.0" encoding="UTF-7"?>${svg("")}`, "UTF-8"],
  "an svg without its namespace": ["<svg/>", "the outermost element must be svg"],
  "an svg in another namespace": ['<svg xmlns="urn:x"/>', "the outermost element must be svg"],
  "an event attribute": [svg("", 'onload="alert(1)"'), '"onload" of "svg" is not allowed'],
  "an attribute without quotes": [svg("", "id=a"), "not well-formed"],
  "a script": [svg("<script>alert(1)</script>"), '"script" is not allowed'],
  "an animation that changes a link": [
    svg('<use href="#a"><set attributeName="href" to="https://example.com/"/></use>'),
    '"set" is not allowed',
  ],
  "a picture from the internet": [
    svg('<image href="https://example.com/t.png"/>'),
    '"image" is not allowed',
  ],
  "a drawing from another file": [
    svg('<use xlink:href="https://example.com/a.svg#b"/>', XLINK),
    '"xlink:href" of "use" may only link inside the file',
  ],
  "a link hidden behind the namespace of a drawing program": [
    svg(
      '<use xlink:href="https://example.com/a.svg#b"/>',
      'xmlns:xlink="http://www.inkscape.org/namespaces/inkscape"',
    ),
    '"xlink:href" of "use" is not allowed',
  ],
  "another base for links": [
    svg('<use href="#a"/>', 'xml:base="https://example.com/a.svg"'),
    '"xml:base" of "svg" is not allowed',
  ],
  "a fill from another file": [
    svg('<path fill="url(https://example.com/a.svg#b)"/>'),
    '"fill" of "path" has a value',
  ],
  "a loading function in capital letters": [
    svg('<path fill="URL(//example.com)"/>'),
    '"fill" of "path" has a value',
  ],
  "a style element": [svg("<style>@import url(//example.com)</style>"), '"style" is not allowed'],
  "a style that loads something": [
    svg('<path style="fill:url(//example.com/a)"/>'),
    '"fill" has a value',
  ],
  "a style with an escaped function": [
    svg('<path style="fill:u\\72l(//example.com/a)"/>'),
    '"fill" has a value',
  ],
  "another loading function": [
    svg("<path style=\"mask:image-set('//example.com/a' 1x)\"/>"),
    '"mask" has a value',
  ],
  "a style property that isn't on the list": [
    svg('<path style="fill:red;background:url(//example.com)"/>'),
    '"background:url(//example.com)" is not allowed',
  ],
  "a comment that ends earlier in HTML": [
    svg("<!--><img src=x onerror=alert(1)>-->"),
    "a comment may not contain",
  ],
  "a CDATA section": [svg("<![CDATA[<script>]]>"), "is not allowed"],
  "a file cut off in the middle": [`<svg ${NS}><g>`, "not well-formed"],
  "an empty file": ["", "not well-formed"],
});

test("accepts what drawing programs write", () => {
  const icon = `<?xml version="1.0" encoding="utf-8" standalone="no"?>
<!-- Generator: some program -->
<svg version="1.1" id="a" x="0px" viewBox="0 0 64 64" xml:space="preserve" ${NS} ${XLINK}
  xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
  xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" inkscape:version="1.2 (9c6d, custom)"
  xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:cc="http://creativecommons.org/ns#">
  <sodipodi:namedview id="view" pagecolor="#ffffff" inkscape:zoom="3.3"/>
  <title>An app</title>
  <defs>
    <linearGradient id="paint" gradientTransform="matrix(1 0 0 1 -3.5 2)">
      <stop offset="0" style="stop-color:#0882C8"/><stop offset="1" stop-color="rgb(1, 2, 3)"/>
    </linearGradient>
    <clipPath id="clip"><rect width="64" height="64"/></clipPath>
  </defs>
  <g clip-path="url(#clip)" transform="translate(0, 0) rotate(-11.25)">
    <path id="dot" style="fill: url(#paint); fill-rule: nonzero; opacity: 1;" d="M0 0h1z"/>
    <use xlink:href="#dot"/><use href="#dot" fill="url('#paint')"/>
  </g>
  <metadata><rdf:RDF><cc:Work rdf:about=""><dc:title>An app</dc:title></cc:Work></rdf:RDF></metadata>
</svg>
`;
  expect(checkIcon(icon)).toEqual([]);
});

/** Levels of groups, where each draws the one before ten times. */
function levels(count: number, draw: (id: string) => string, { wrap = "g", times = 10 } = {}) {
  let inside = '<path id="l0" d="M0 0h1"/>';
  for (let i = 1; i <= count; i++) {
    inside += `<${wrap} id="l${i}">${draw(`l${i - 1}`).repeat(times)}</${wrap}>`;
  }
  return svg(inside);
}

const multiplied = "draws more than 2000 elements";
const inUse = 'what a "use" points to may only refer to gradients';
const inMask = "what a mask or clip path points to may only refer to gradients";
refuses({
  // fill is inherited: each path in the group draws the pattern before it again.
  "patterns that multiply through an inherited fill": [
    levels(12, (id) => `<g fill="url(#${id})">${'<path d="M0 0h64v64h-64z"/>'.repeat(10)}</g>`, {
      wrap: "pattern",
      times: 1,
    }),
    'the element "pattern" is not allowed',
  ],
  "a use that points to another use": [
    svg('<path id="a"/><use id="b" href="#a"/><use href="#b"/>'),
    inUse,
  ],
  "a use that points to a group with a use": [
    svg('<path id="a"/><g id="b"><use href="#a"/></g><use href="#b"/>'),
    inUse,
  ],
  "a use inside its own target": [svg('<g id="a"><use href="#a"/></g>'), inUse],
  "use elements that multiply": [levels(6, (id) => `<use href="#${id}"/>`), inUse],
  "a use that points to a group with a mask": [
    svg('<mask id="m"/><g id="a" mask="url(#m)"/><use href="#a"/>'),
    inUse,
  ],
  "masks that multiply": [
    levels(6, (id) => `<path mask="url(#${id})"/>`, { wrap: "mask" }),
    inMask,
  ],
  "clip paths that multiply in a style": [
    levels(6, (id) => `<path style="clip-path:url('#${id}')"/>`, { wrap: "clipPath" }),
    inMask,
  ],
  "a clip path that is itself clipped": [
    svg('<clipPath id="a"/><clipPath id="b" clip-path="url(#a)"/><g clip-path="url(#b)"/>'),
    inMask,
  ],
  "a mask that uses itself": [svg('<mask id="a"><g mask="url(#a)"/></mask>'), inMask],
  "a use in a mask that has a mask too": [
    svg(
      '<path id="p"/><mask id="a"/><mask id="b"><use href="#p" mask="url(#a)"/></mask><g mask="url(#b)"/>',
    ),
    inMask,
  ],
  "a use with two links": [
    svg('<path id="p"/><g id="b"><use href="#p"/></g><use href="#p" xlink:href="#b"/>', XLINK),
    inUse,
  ],
  "masks, use elements and groups that multiply": [
    svg(
      `<g id="a">${"<path/>".repeat(20)}</g><mask id="m">${'<use href="#a"/>'.repeat(20)}</mask>${'<g mask="url(#m)"/>'.repeat(20)}`,
    ),
    multiplied,
  ],
  "one element with thousands of masks": [
    svg(`<mask id="a"/><g mask="${"url(#a)".repeat(8000)}"/>`),
    multiplied,
  ],
  "a few use elements of a large group": [
    svg(`<g id="a">${"<path/>".repeat(300)}</g>${'<use href="#a"/>'.repeat(10)}`),
    multiplied,
  ],
  // The reviewer's drawing: the group around each mask has the mask before it.
  "masks that multiply through inherit": [
    svg(
      `<mask id="l0"/><g mask="url(#l0)"><mask id="l1" mask="inherit">${'<path mask="inherit"/>'.repeat(10)}</mask></g>`,
    ),
    '"mask" of "path" has a value',
  ],
  "clip paths that multiply through inherit in a style": [
    svg('<g clip-path="url(#a)"><path style="clip-path: INHERIT"/></g>'),
    '"clip-path" has a value',
  ],
  "a long path that is repeated": [
    svg(`<path id="a" d="${"M0 0 ".repeat(8000)}"/>${'<use href="#a"/>'.repeat(10)}`),
    "draws too much",
  ],
  dashes: [svg('<path stroke-dasharray=".01"/>'), '"stroke-dasharray" of "path" has a value'],
  "dashes in a style": [
    svg('<path style="stroke-dasharray:1 2"/>'),
    '"stroke-dasharray" has a value',
  ],
  "a file that is too large": [svg(`<path d="${"M0 0 ".repeat(20_000)}"/>`), "larger than 64 KB"],
  "a NUL character": [svg("<title>a\0b</title>"), "control character"],
  "another control character": [svg("<title>a\u001Bb</title>"), "control character"],
  "a control character as a reference in an attribute": [
    svg("", 'id="a&#1;"'),
    "control character",
  ],
  "a control character as a reference in a text": [svg("<title>&#0;</title>"), "control character"],
});

for (const word of ["inherit", "initial", "unset", "revert", "var(--a)", "url(#a) url(#b)"]) {
  test(`refuses ${word} for masks and clip paths`, () => {
    for (const name of ["mask", "clip-path"]) {
      for (const attribute of [`${name}="${word}"`, `style="${name}:${word}"`]) {
        expect(checkIcon(svg(`<path ${attribute}/>`)).join()).toContain(
          "a value that is not allowed",
        );
      }
    }
  });
}

test("accepts none, or one mask and clip path", () => {
  for (const name of ["mask", "clip-path"]) {
    for (const value of ["none", "url(#a)", " url('#a') "]) {
      expect(checkIcon(svg(`<path ${name}="${value}" style="${name}:${value}"/>`))).toEqual([]);
    }
  }
});

test("accepts gradients in everything that is drawn again", () => {
  const paint = '<linearGradient id="base"/><linearGradient id="paint" href="#base"/>';
  const path = '<path fill="url(#paint)"/>';
  const icon = svg(
    `${paint}<g id="a">${path}</g><use href="#a"/><mask id="m">${path}</mask><g mask="url(#m)"/>`,
  );
  expect(checkIcon(icon)).toEqual([]);
});

test("accepts a shape that is used many times, also in a mask", () => {
  const uses = '<use href="#a"/>'.repeat(30);
  const icon = svg(
    `<path id="a" d="M0 0h1"/><g mask="url(#m)">${uses}</g><mask id="m">${uses}</mask>`,
  );
  expect(checkIcon(icon)).toEqual([]);
});

test("long values and deep nesting don't slow the check down", () => {
  const start = performance.now();
  const long = 60_000;
  for (const value of ["a".repeat(long), " ".repeat(long), "a ".repeat(long / 2)]) {
    expect(checkIcon(svg(`<path d="${value}"/>`))).toEqual([]);
    expect(checkIcon(svg(`<path d="${value}("/>`)).join()).toContain("a value that is not allowed");
  }
  expect(checkIcon(svg("<g>".repeat(1000) + "</g>".repeat(1000)))).toEqual([]);
  expect(checkIcon(svg("<g>".repeat(9000) + "</g>".repeat(9000))).join()).toContain(multiplied);
  // It takes a fraction of this. The search that this replaces took more than two seconds for one.
  expect(performance.now() - start).toBeLessThan(2000);
});

test("the check of an app includes its icon", () => {
  const app = { folder: "a", files: ["icon.svg"], app: {}, compose: {} };
  expect(check({ ...app, icon: svg("<script/>") }).join()).toContain(
    'icon.svg: the element "script"',
  );
  expect(check({ ...app, icon: undefined }).join()).toContain("icon.svg: is not a file");
});
