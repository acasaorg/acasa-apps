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
    words(`circle clipPath defs desc ellipse g line linearGradient mask metadata path pattern polygon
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
  maskContentUnits maskUnits offset pathLength patternContentUnits patternTransform patternUnits
  points preserveAspectRatio r rx ry spreadMethod viewBox width x x1 x2 y y1 y2`);

/** Plain text that nothing interprets. The second line is written by Inkscape. */
const NOTES = words(`aria-hidden aria-label aria-labelledby baseProfile id role version
  bordercolor borderopacity pagecolor showgrid`);

/** Functions in a value. `url` is not one of them, because it has a rule of its own. */
const FUNCTIONS = words("hsl hsla matrix rgb rgba rotate scale skewX skewY translate");

/** The first line of an XML file, without `<?xml`. */
const DECLARATION =
  /^version\s*=\s*["']1\.0["'](\s+encoding\s*=\s*["']utf-8["'])?(\s+standalone\s*=\s*["'](yes|no)["'])?\s*$/i;

/** What is wrong with an icon. The list is empty when it is fine. */
export function checkIcon(text: string): string[] {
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
  return [...problems];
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
      if (!onlyDraws(value)) say(`${where} has a value that is not allowed`);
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
    else if (!onlyDraws(part.slice(colon + 1))) {
      say(`${where}: "${property}" has a value that is not allowed`);
    }
  }
}

/** Every function in the value is on the list, and url() stays inside the file. */
function onlyDraws(value: string): boolean {
  // Escapes and comments could hide the name of a function.
  if (/\\|\/\*|@/.test(value)) return false;
  const rest = value.replaceAll(/\burl\((["']?)#[\w.-]+\1\)/g, "");
  return [...rest.matchAll(/([\w-]*)\s*\(/g)].every(([, name = ""]) => FUNCTIONS.has(name));
}
