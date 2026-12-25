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

test("a deeply nested icon doesn't stop the check", () => {
  const deep = svg("<g>".repeat(20_000) + "</g>".repeat(20_000));
  expect(checkIcon(deep)).toEqual([]);
});

test("the check of an app includes its icon", () => {
  const app = { folder: "a", files: ["icon.svg"], app: {}, compose: {} };
  expect(check({ ...app, icon: svg("<script/>") }).join()).toContain(
    'icon.svg: the element "script"',
  );
  expect(check({ ...app, icon: undefined }).join()).toContain("icon.svg: is not a file");
});
