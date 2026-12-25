// Checks icon.svg: a drawing, and nothing that runs code or loads anything.
// The file is parsed as XML, and whatever isn't on a list here is refused. Searching for bad text
// would always miss a form of it.
import { DOMParser, type Element, type Node, onWarningStopParsing } from "@xmldom/xmldom";

const SVG = "http://www.w3.org/2000/svg";
const XML = "http://www.w3.org/XML/1998/namespace";
const XMLNS = "http://www.w3.org/2000/xmlns/";
const XLINK = "http://www.w3.org/1999/xlink";
const INKSCAPE = "http://www.inkscape.org/namespaces/inkscape";
const SODIPODI = "http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd";
const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";

const words = (text: string) => new Set(text.trim().split(/\s+/));

/** The elements by namespace. Those outside SVG are notes of drawing programs, which draw nothing. */
const ELEMENTS = new Map([
  [
    SVG,
    words(`circle clipPath defs desc ellipse g line linearGradient mask metadata path polygon
      polyline radialGradient rect stop svg symbol title use`),
  ],
  [SODIPODI, words("namedview")],
  [RDF, words("RDF")],
  ["http://creativecommons.org/ns#", words("Agent Work")],
  ["http://purl.org/dc/elements/1.1/", words("creator date format relation title type")],
]);

/** How a shape looks. They may be attributes, or properties in `style`. */
const LOOKS = words(`clip-path clip-rule color color-interpolation display enable-background fill
  fill-opacity fill-rule mask mix-blend-mode opacity overflow paint-order shape-rendering stop-color
  stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin
  stroke-miterlimit stroke-opacity stroke-width transform vector-effect visibility`);

/** Where a shape is. */
const PLACES = words(`clipPathUnits cx cy d fx fy gradientTransform gradientUnits height
  maskContentUnits maskUnits offset pathLength
  points preserveAspectRatio r rx ry spreadMethod viewBox width x x1 x2 y y1 y2`);

/** Plain text that nothing interprets. The second line is written by Inkscape. */
const NOTES = words(`aria-hidden aria-label aria-labelledby baseProfile id role version
  bordercolor borderopacity pagecolor showgrid`);

/** Functions in a value. `url` is not one of them, because it has a rule of its own. */
const FUNCTIONS = words("hsl hsla matrix rgb rgba rotate scale skewX skewY translate");

/** The first line of an XML file, without `<?xml`. */
const DECLARATION =
  /^version\s*=\s*["']1\.0["'](\s+encoding\s*=\s*["']utf-8["'])?(\s+standalone\s*=\s*["'](yes|no)["'])?\s*$/i;

/** Characters that XML doesn't allow, or that nobody can see. */
const CONTROL = /[^\P{Cc}\t\n\r]|[\uFFFE\uFFFF]/u;

/** A reference to another element, in a value. */
const REFERENCE = /\burl\((["']?)#([\w.-]+)\1\)/g;

const GRADIENTS = words("linearGradient radialGradient");

/** `mask` and `clip-path` take no other word: `inherit` would make one reference count many times. */
const ONE_REFERENCE = /^\s*(none|url\((["']?)#[\w.-]+\2\))\s*$/;

const MAX_BYTES = 64 * 1024;
/** How many elements a browser may have to draw, when it follows every reference. */
const MAX_DRAWN = 2000;
/** How long the attributes of all these elements may be together. A long path is slow each time. */
const MAX_DRAWN_LENGTH = 256 * 1024;

/** What is wrong with an icon. The list is empty when it is fine. */
export function checkIcon(text: string): string[] {
  if (Buffer.byteLength(text) > MAX_BYTES) return [`is larger than ${MAX_BYTES / 1024} KB`];
  if (CONTROL.test(text)) return ["contains a control character"];
  let document;
  try {
    // Not as image/svg+xml, which would take a file without a namespace for an SVG.
    const parser = new DOMParser({ onError: onWarningStopParsing });
    document = parser.parseFromString(text, "application/xml");
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);
    return [`is not well-formed XML: ${reason}`];
  }

  const problems = new Set<string>();
  const say = (problem: string) => void problems.add(problem);
  const root = document.documentElement;
  if (root?.namespaceURI !== SVG || root.localName !== "svg") {
    say(`the outermost element must be svg, with xmlns="${SVG}"`);
  }

  // A list instead of recursion, so that a deeply nested file can't exhaust the stack.
  const waiting: Node[] = [...document.childNodes];
  for (let node = waiting.pop(); node !== undefined; node = waiting.pop()) {
    const value = node.nodeValue ?? "";
    if (CONTROL.test(value)) say("contains a control character");
    if (isElement(node)) {
      checkElement(node, say);
      for (const child of node.childNodes) waiting.push(child);
    } else if (node.nodeType === node.DOCUMENT_TYPE_NODE) {
      say("a DOCTYPE is not allowed");
    } else if (node.nodeType === node.PROCESSING_INSTRUCTION_NODE) {
      // The parser gives the XML declaration as one of these, and refuses it after the first line.
      if (node.nodeName !== "xml") {
        say(`the processing instruction "${node.nodeName}" is not allowed`);
      } else if (!DECLARATION.test(value)) {
        say("the XML declaration must say version 1.0, and UTF-8 if it names an encoding");
      }
    } else if (node.nodeType === node.COMMENT_NODE) {
      // HTML ends some comments earlier than XML, and would read the rest as elements.
      if (/[<>]/.test(value)) say('a comment may not contain "<" or ">"');
    } else if (node.nodeType !== node.TEXT_NODE) {
      say(`${node.nodeName} is not allowed`);
    }
  }
  if (root) checkReferences(root, say);
  return [...problems];
}

/**
 * A `use` draws its target again, and so do masks and clip paths. If targets could refer to further
 * ones, they would multiply, and a file of 2 KB could keep a browser busy for minutes. So the longest
 * way is a mask, a `use` in it, and what that one draws. Gradients draw nothing by themselves.
 *
 * Patterns aren't on the list of elements at all: `fill` and `stroke` are inherited, so one reference
 * to a pattern can count for many shapes.
 */
function checkReferences(root: Element, say: (problem: string) => void) {
  const elements = [root, ...root.getElementsByTagName("*")];
  const byId = new Map<string, Element>();
  for (const element of elements) {
    const id = element.getAttribute("id");
    if (id !== null && !byId.has(id)) byId.set(id, element);
  }

  const drawing = new Map<Element, string[]>();
  const usedTargets = new Set<Element | undefined>();
  const otherTargets = new Set<Element | undefined>();
  for (const element of elements) {
    const ids = referencesOf(element).filter((id) => !GRADIENTS.has(byId.get(id)?.localName ?? ""));
    if (ids.length === 0) continue;
    drawing.set(element, ids);
    const links = linksOfUse(element);
    for (const id of ids) (links.includes(id) ? usedTargets : otherTargets).add(byId.get(id));
  }
  for (const [element, ids] of drawing) {
    const links = linksOfUse(element);
    const onlyUse = ids.every((id) => links.includes(id));
    for (let at: Node | null = element; at !== null; at = at.parentNode) {
      if (!isElement(at)) continue;
      if (usedTargets.has(at)) say('what a "use" points to may only refer to gradients');
      if (otherTargets.has(at) && !onlyUse) {
        say('what a mask or clip path points to may only refer to gradients, or contain a "use"');
      }
    }
  }

  // Three levels can still multiply. This goes the way a browser does, and gives up at the limit.
  const waiting = [root];
  let drawn = 1;
  let length = 0;
  for (let element = waiting.pop(); element !== undefined; element = waiting.pop()) {
    const next = [...element.childNodes].filter(isElement);
    for (const id of drawing.get(element) ?? []) {
      const target = byId.get(id);
      if (target) next.push(target);
    }
    drawn += next.length;
    for (const { value } of element.attributes) length += value.length;
    if (drawn > MAX_DRAWN) {
      say(`draws more than ${MAX_DRAWN} elements, counting each repeated one`);
      return;
    }
    if (length > MAX_DRAWN_LENGTH) {
      say("draws too much, counting each repeated shape");
      return;
    }
    for (const following of next) waiting.push(following);
  }
}

/** What a `use` draws. It can have two links, `href` and `xlink:href`, and both count. */
function linksOfUse(element: Element): string[] {
  if (element.localName !== "use") return [];
  return [...element.attributes]
    .filter(({ localName }) => localName === "href")
    .map(({ value }) => value.replace(/^#/, ""));
}

/** The ids of all elements that the attributes of this one refer to. */
function referencesOf(element: Element): string[] {
  const ids: string[] = [];
  for (const { localName, value } of element.attributes) {
    if (localName === "href") ids.push(value.replace(/^#/, ""));
    else for (const [, , id = ""] of value.matchAll(REFERENCE)) ids.push(id);
  }
  return ids;
}

function isElement(node: Node): node is Element {
  return node.nodeType === node.ELEMENT_NODE;
}

function checkElement(element: Element, say: (problem: string) => void) {
  if (!ELEMENTS.get(element.namespaceURI ?? "")?.has(element.localName ?? "")) {
    say(`the element "${element.nodeName}" is not allowed`);
  }
  for (const { name, localName, namespaceURI, value } of element.attributes) {
    const where = `"${name}" of "${element.nodeName}"`;
    const plain = namespaceURI === null;
    if (CONTROL.test(value)) say(`${where} contains a control character`);
    if (namespaceURI === XMLNS) continue;
    // First of all, whatever the namespace: HTML goes by the written name alone.
    if (localName === "href" || localName === "src") {
      if (localName === "src" || !(plain || namespaceURI === XLINK)) {
        say(`the attribute ${where} is not allowed`);
      } else if (!/^#[\w.-]+$/.test(value)) {
        say(`${where} may only link inside the file, as #name`);
      }
    } else if (plain && name === "style") {
      checkStyle(value, where, say);
    } else if (plain && (LOOKS.has(name) || PLACES.has(name))) {
      if (!onlyDraws(name, value)) say(`${where} has a value that is not allowed`);
    } else if (
      !(plain && NOTES.has(name)) &&
      !(namespaceURI === XML && localName === "space") &&
      !(namespaceURI === RDF && localName === "about") &&
      namespaceURI !== INKSCAPE &&
      namespaceURI !== SODIPODI
    ) {
      say(`the attribute ${where} is not allowed`);
    }
  }
}

function checkStyle(style: string, where: string, say: (problem: string) => void) {
  for (const part of style.split(";").map((text) => text.trim())) {
    if (part === "") continue;
    const colon = part.indexOf(":");
    const property = part.slice(0, Math.max(colon, 0)).trim();
    if (!LOOKS.has(property)) say(`${where}: "${part}" is not allowed`);
    else if (!onlyDraws(property, part.slice(colon + 1))) {
      say(`${where}: "${property}" has a value that is not allowed`);
    }
  }
}

/** Every function in the value is on the list, and url() stays inside the file. */
function onlyDraws(name: string, value: string): boolean {
  if (name === "mask" || name === "clip-path") return ONE_REFERENCE.test(value);
  // Tiny dashes on a few hundred shapes keep a browser busy for more than 25 seconds.
  if (name === "stroke-dasharray") return value.trim() === "none";
  // Escapes and comments could hide the name of a function.
  if (/\\|\/\*|@/.test(value)) return false;
  // Words and signs one by one. A search for a word before a bracket takes seconds on a long value.
  const tokens = value.replaceAll(REFERENCE, ",").match(/[\w-]+|[^\w\s-]/g) ?? [];
  return tokens.every((token, i) => token !== "(" || FUNCTIONS.has(tokens[i - 1] ?? ""));
}
