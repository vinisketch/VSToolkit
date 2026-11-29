/*
  COPYRIGHT NOTICE
  Copyright (C) 2009-2012. David Thevenin, ViniSketch SARL (c), and
  contributors. All rights reserved

  This program is free software: you can redistribute it and/or modify
  it under the terms of the GNU Lesser General Public License as published
  by the Free Software Foundation, either version 3 of the License, or
  (at your option) any later version.

  This program is distributed in the hope that it will be useful,
  but WITHOUT ANY WARRANTY; without even the implied warranty of
  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
  GNU Lesser General Public License for more details.

  You should have received a copy of the GNU Lesser General Public License
  along with this program. If not, see <http://www.gnu.org/licenses/>.
*/

/**
 * Template tags: ${name} or ${name.sub.path}
 */
const TEMPLATE_TAG = /\$\{([\w-]+(?:\.[\w-]+)*)\}/g;

/**
 * The values of a template, by tag name
 */
type TemplateValues = Record<string, unknown>;

/**
 * Returns the property of a value. The getters of its class are read, but not
 * the members any object has (constructor, toString...), unless they are its own.
 */
function getProperty(value: unknown, key: string): unknown {
  if (value === undefined || value === null) return undefined;
  if (key in Object.prototype && !Object.prototype.hasOwnProperty.call(value, key)) {
    return undefined;
  }
  return (value as TemplateValues)[key];
}

/**
 * Replaces the tags of a text with the values
 */
function expand(text: string, values: TemplateValues): string {
  return text.replace(TEMPLATE_TAG, (_tag, path: string) => {
    const value = path.split('.').reduce<unknown>(getProperty, values);
    return value === undefined || value === null ? '' : String(value);
  });
}

/**
 * Replaces the tags of the texts and the attributes of a node and its
 * descendants with the values
 */
function fill(node: Node, values: TemplateValues): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node as Text;
    const data = expand(text.data, values);
    if (data !== text.data) text.data = data;
    return;
  }

  if (node.nodeType === Node.ELEMENT_NODE) {
    for (const attribute of Array.from((node as Element).attributes)) {
      const value = expand(attribute.value, values);
      if (value !== attribute.value) attribute.value = value;
    }
    // the children of a <template> element are in its content
    if (node instanceof HTMLTemplateElement) fill(node.content, values);
  }

  for (const child of Array.from(node.childNodes)) fill(child, values);
}

/**
 *  @class
 *  An HTML template: an HTML text fragment, possibly containing ${name}
 *  tags.
 *  <ul>
 *    <li>apply(values) expands the tags with values, into an HTML string;
 *    <li>node(values) parses the template into a DOM node, filled with values.
 *  </ul>
 *
 *  @example
 *  const template = new Template('<span style="${style}">${name.last}, ${name.first}</span>');
 *  template.apply({ style: 'color:blue', name: { last: 'Doe', first: 'John' } });
 *  // -> '<span style="color:blue">Doe, John</span>'
 *  template.node({ style: 'color:blue', name: { last: 'Doe', first: 'John' } });
 *  // -> the span element
 *
 *  new Template('<div class="box"><p x-hag-hole="children"></p></div>').node();
 *  // -> the div element
 *
 * @name vs.ui.Template
 */
export default class Template {
  constructor(private readonly html: string) {}

  /**
   * The HTML string of the template
   */
  toString(): string {
    return this.html;
  }

  /**
   *  Returns the HTML string of the template, with its tags replaced by the
   *  values ('' for a missing value). The values are not escaped: use
   *  node(values) for untrusted ones.
   *
   * @param {Object} values the values, by tag name
   * @return {String} the HTML string
   */
  apply(values?: TemplateValues): string {
    if (!values) return this.html;

    return expand(this.html, values);
  }

  /**
   *  Parses the template into a new DOM node (see parseHTML), with the tags of
   *  its texts and attributes replaced by the values ('' for a missing value).
   *  Without values, the tags are kept.
   *  <br/>
   *  The HTML is parsed before the replacement: a value is never interpreted
   *  as HTML. The URL and event handler attributes (href, onclick...) still
   *  need trusted values.
   *
   * @param {Object} values the values, by tag name [optional]
   * @return {HTMLElement} the node, undefined if the template has no element
   */
  node(values?: TemplateValues): HTMLElement | undefined {
    if (!values) return Template.parseHTML(this.html);

    // an inert document, in order to not load the resources of the tags not
    // replaced yet (<img src="${url}">)
    const inert = document.implementation.createHTMLDocument('');
    const node = Template.parseHTML(this.html, inert);
    if (!node) return undefined;

    fill(node, values);
    return document.adoptNode(node);
  }

  /**
   *  Parses an HTML string into a DOM node: its first element, detached.
   *
   * @param {String} html the HTML string
   * @param {Document} doc the document of the node [optional]
   * @return {HTMLElement} the node, undefined if the HTML has no element
   */
  static parseHTML(html: string, doc: Document = document): HTMLElement | undefined {
    const div = doc.createElement('div');
    div.innerHTML = html.trim();

    const node = div.firstElementChild as HTMLElement | null;
    node?.remove();
    return node ?? undefined;
  }
}
