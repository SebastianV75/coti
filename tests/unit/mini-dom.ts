/**
 * The part of the DOM that React needs to render and to hear taps, for tests that use a whole screen without a browser.
 * It has no layout or styles: what depends on them is tested in e2e.
 */

type Listener = { type: string; fn: (event: unknown) => void; capture: boolean };

export class MiniNode {
  parentNode: MiniNode | null = null;
  childNodes: MiniNode[] = [];
  private listeners: Listener[] = [];
  constructor(
    readonly nodeType: number,
    readonly nodeName: string,
    readonly ownerDocument: MiniDocument | null,
    public nodeValue: string | null = null
  ) {}

  get firstChild(): MiniNode | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): MiniNode | null {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling(): MiniNode | null {
    const around = this.parentNode?.childNodes ?? [];
    return around[around.indexOf(this) + 1] ?? null;
  }
  get textContent(): string {
    return this.nodeType === 3 ? (this.nodeValue ?? "") : this.childNodes.map((n) => n.textContent).join("");
  }
  set textContent(text: string) {
    if (this.nodeType === 3) {
      this.nodeValue = text;
      return;
    }
    this.childNodes.forEach((n) => (n.parentNode = null));
    this.childNodes = [];
    if (text) this.appendChild(this.ownerDocument!.createTextNode(text));
  }
  appendChild(node: MiniNode) {
    return this.insertBefore(node, null);
  }
  insertBefore(node: MiniNode, before: MiniNode | null) {
    node.parentNode?.removeChild(node);
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
    node.parentNode = this;
    return node;
  }
  removeChild(node: MiniNode) {
    this.childNodes = this.childNodes.filter((n) => n !== node);
    node.parentNode = null;
    return node;
  }
  contains(node: MiniNode | null): boolean {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }

  addEventListener(type: string, fn: Listener["fn"], options?: boolean | { capture?: boolean }) {
    this.listeners.push({ type, fn, capture: typeof options === "object" ? Boolean(options.capture) : Boolean(options) });
  }
  removeEventListener(type: string, fn: Listener["fn"]) {
    this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn);
  }
  /** Goes down to this node and back up, like a tap of a person. */
  fire(type: string) {
    const path: MiniNode[] = [this];
    for (let n = this.parentNode; n; n = n.parentNode) path.push(n);
    const event = {
      type,
      target: this,
      bubbles: true,
      cancelable: true,
      defaultPrevented: false,
      timeStamp: Date.now(),
      button: 0,
      preventDefault() {},
      stopPropagation() {},
    };
    for (const node of [...path].reverse()) node.hear(event, true);
    for (const node of path) node.hear(event, false);
  }
  private hear(event: { type: string }, capture: boolean) {
    for (const l of [...this.listeners]) if (l.type === event.type && l.capture === capture) l.fn(event);
  }
}

export class MiniElement extends MiniNode {
  readonly namespaceURI = "http://www.w3.org/1999/xhtml";
  readonly tagName: string;
  readonly style = { setProperty() {} };
  private attributes = new Map<string, string>();
  private text = "";
  files: File[] | null = null;
  constructor(tag: string, document: MiniDocument) {
    super(1, tag.toUpperCase(), document);
    this.tagName = this.nodeName;
  }
  get value() {
    return this.text;
  }
  set value(text: string) {
    this.text = String(text);
  }
  /** In a text area it is the text inside. */
  get defaultValue() {
    return this.textContent;
  }
  set defaultValue(text: string) {
    this.textContent = text;
  }
  get type() {
    return this.getAttribute("type") ?? "";
  }
  set type(type: string) {
    this.setAttribute("type", type);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name: string) {
    return this.attributes.has(name);
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  focus() {
    this.ownerDocument!.activeElement = this;
  }
  scrollIntoView() {}

  /** Every element inside, in the order of the page. */
  all(): MiniElement[] {
    return this.childNodes.flatMap((n) => (n instanceof MiniElement ? [n, ...n.all()] : []));
  }
  /** What is read on it, without what is hidden from the reader. */
  read(): string {
    return this.childNodes
      .map((n) => (n instanceof MiniElement ? (n.getAttribute("aria-hidden") === "true" ? "" : n.read()) : n.textContent))
      .join("");
  }
}

export class MiniDocument extends MiniNode {
  readonly documentElement: MiniElement;
  readonly body: MiniElement;
  activeElement: MiniElement;
  hidden = false;
  visibilityState = "visible";
  defaultView: unknown = null;
  /** React looks for it to know that this browser tells when someone types. */
  oninput = null;
  constructor() {
    super(9, "#document", null);
    this.documentElement = new MiniElement("html", this);
    this.body = new MiniElement("body", this);
    this.activeElement = this.body;
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.body);
  }
  createElement(tag: string) {
    return new MiniElement(tag, this);
  }
  createElementNS(_: string, tag: string) {
    return new MiniElement(tag, this);
  }
  createTextNode(text: string) {
    return new MiniNode(3, "#text", this, String(text));
  }
  createComment(text: string) {
    return new MiniNode(8, "#comment", this, text);
  }
}
