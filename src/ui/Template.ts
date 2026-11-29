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

import { View, type ViewOptions } from './View/View';

/**
 * Template tags: ${name} or ${name.sub.path}, or ${@} (the item of a list)
 */
const TEMPLATE_TAG = /\$\{(@|[\w-]+(?:\.[\w-]+)*)\}/g;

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
 * The value at a path of keys
 */
function getPath(values: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>(getProperty, values);
}

/**
 * Replaces the tags of a text with the values. In a list, the values are the
 * ones of an item; elsewhere, ${@} is kept.
 */
function expand(text: string, values: unknown, isItem = false): string {
  return text.replace(TEMPLATE_TAG, (tag, path: string) => {
    if (path === '@' && !isItem) return tag;
    const value = path === '@' ? values : getPath(values, path);
    return value === undefined || value === null ? '' : String(value);
  });
}

/**
 * A part of a template node depending on values: a text, an attribute, or a
 * list of items
 */
export interface TemplateBinding {
  /** the names of the values it depends on */
  readonly names: string[];
  /** updates the DOM */
  render(values: unknown): void;
}

/**
 * The names of the values of a text: the first keys of its tags
 */
function namesOf(text: string): string[] {
  const names = Array.from(text.matchAll(TEMPLATE_TAG), ([, path]) => path.split('.')[0]);
  return [...new Set(names)].filter(name => name !== '@');
}

function hasTag(text: string): boolean {
  return text.search(TEMPLATE_TAG) !== -1;
}

function bindText(text: Text, isItem: boolean): TemplateBinding {
  const source = text.data;
  return {
    names: namesOf(source),
    render(values) {
      const data = expand(source, values, isItem);
      if (data !== text.data) text.data = data;
    },
  };
}

function bindAttribute(element: Element, attribute: Attr, isItem: boolean): TemplateBinding {
  const { name, value: source } = attribute;
  return {
    names: namesOf(source),
    render(values) {
      const value = expand(source, values, isItem);
      if (value !== attribute.value) attribute.value = value;
      // once edited, the value of an input does not follow its attribute
      if (name === 'value' && element instanceof HTMLInputElement && element.value !== value) {
        element.value = value;
      }
    },
  };
}

/**
 * Binds a list: the element (data-iterate attribute) is repeated for each
 * item of an array
 */
function bindList(element: Element, path: string): TemplateBinding {
  // the items are inserted before an empty text, in place of the element
  const end = element.ownerDocument.createTextNode('');
  element.replaceWith(end);
  element.removeAttribute('data-iterate');

  let nodes: Element[] = [];
  return {
    names: [path.split('.')[0]],
    render(values) {
      const items = getPath(values, path);
      nodes.forEach(node => node.remove());
      nodes = (Array.isArray(items) ? items : []).map((item: unknown) => {
        const node = element.cloneNode(true) as Element;
        bindNode(node, true).forEach(binding => binding.render(item));
        return node;
      });
      end.before(...nodes);
    },
  };
}

/**
 * Returns the bindings of a node and its descendants
 */
function bindNode(node: Node, isItem = false): TemplateBinding[] {
  if (node.nodeType === Node.TEXT_NODE) {
    return hasTag((node as Text).data) ? [bindText(node as Text, isItem)] : [];
  }

  const bindings: TemplateBinding[] = [];
  if (node.nodeType === Node.ELEMENT_NODE) {
    const element = node as Element;
    const path = element.getAttribute('data-iterate');
    if (path && element.parentNode) return [bindList(element, path)];

    for (const attribute of Array.from(element.attributes)) {
      if (hasTag(attribute.value)) bindings.push(bindAttribute(element, attribute, isItem));
    }
    // the children of a <template> element are in its content
    if (element instanceof HTMLTemplateElement) bindings.push(...bindNode(element.content, isItem));
  }

  for (const child of Array.from(node.childNodes)) bindings.push(...bindNode(child, isItem));
  return bindings;
}

/**
 *  @class
 *  An HTML template: an HTML text fragment, possibly containing ${name}
 *  tags.
 *  <ul>
 *    <li>apply(values) expands the tags with values, into an HTML string;
 *    <li>node(values) parses the template into a DOM node, filled with values;
 *    <li>Template.compileToView(html) creates a view, with a property for
 *      each tag.
 *  </ul>
 *  In a node or a view, an element with the attribute data-iterate="name" is
 *  repeated for each item of the array name: its tags are the properties of
 *  the item, and ${@} is the item itself.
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

    return this.compile(values)?.node;
  }

  /**
   *  Parses the template into a new DOM node filled with values, with its
   *  bindings to update it.
   *
   * @private used by node and View
   */
  compile(values: TemplateValues = {}): { node: HTMLElement; bindings: TemplateBinding[] } | undefined {
    // an inert document, in order to not load the resources of the tags not
    // replaced yet (<img src="${url}">)
    const inert = document.implementation.createHTMLDocument('');
    const node = Template.parseHTML(this.html, inert);
    if (!node) return undefined;

    const bindings = bindNode(node);
    bindings.forEach(binding => binding.render(values));
    return { node: document.adoptNode(node), bindings };
  }

  /**
   *  Creates a view from a template, and initializes it. The view has a
   *  model property for each tag of the template: changing it updates the DOM.
   *  It is the same as new Class({ ...options, template }).init().
   *  <br/>
   *  A path (${name.first}) gives one property (name). Throws if a tag has the
   *  name of an existing member of the view (e.g. size, opacity, id).
   *
   *  @example
   *  const view = Template.compileToView('<p>${last}, ${first}</p>', { last: 'Doe' });
   *  view.first = 'John';
   *  // typed properties, dataflow
   *  const typed = Template.compileToView<{ first: string }>('<p>${first}</p>');
   *  connect(contact.$.firstname).to(typed.$.first);
   *
   * @param {String|Template} template the template
   * @param {ViewOptions} options the options of the view, with the initial
   *        values of its properties [optional]
   * @param {Function} Class the class of the view, View by default
   * @return {View} the view
   */
  static compileToView<P extends object = Record<string, unknown>, V extends View<any> = View>(
    template: string | Template,
    options: ViewOptions = {},
    Class: new (options?: ViewOptions) => V = View as unknown as new (options?: ViewOptions) => V,
  ): V & P {
    const view = new Class({ ...options, template });
    try {
      return view.init() as V & P;
    } catch (e) {
      // never returned: free its id
      view.destroy();
      throw e;
    }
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
