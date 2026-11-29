import assert from 'assert';

import '../../dom';

import Template from '../../../src/ui/Template';

describe('Template', function () {
  describe('apply', function () {
    it('should replace the tags with the values', function () {
      const template = new Template('<span style="${style}">${last}, ${first}</span>');
      assert.strictEqual(
        template.apply({ style: 'color:blue', last: 'Doe', first: 'John' }),
        '<span style="color:blue">Doe, John</span>',
      );
    });

    it('should follow a path of keys', function () {
      const template = new Template('${name.last} ${name.first}');
      assert.strictEqual(template.apply({ name: { last: 'Doe', first: 'John' } }), 'Doe John');
    });

    it('should replace a missing value with an empty string', function () {
      const template = new Template('[${a}][${b.c}]');
      assert.strictEqual(template.apply({ b: {} }), '[][]');
    });

    it('should expand a path in an attribute and in texts', function () {
      const template = new Template('<span style="${style}">${name.last}, ${name.first}</span>');
      assert.strictEqual(
        template.apply({ style: 'color:blue', name: { last: 'Doe', first: 'John' } }),
        '<span style="color:blue">Doe, John</span>',
      );
    });

    it('should accept hyphens in all the keys of a path', function () {
      const template = new Template('${a-b} ${c.d-e.f-g}');
      assert.strictEqual(template.apply({ 'a-b': 1, c: { 'd-e': { 'f-g': 2 } } }), '1 2');
    });

    it('should not read the members of Object.prototype', function () {
      const template = new Template('[${constructor}][${a.toString}][${__proto__}]');
      class Data { }
      assert.strictEqual(template.apply({ a: {} }), '[][][]');
      assert.strictEqual(template.apply({ a: new Data() }), '[][][]');
      assert.strictEqual(template.apply({ constructor: 'own', a: {} }), '[own][][]');
    });

    it('should read the getters of a class', function () {
      class Person { get name() { return 'John'; } }
      assert.strictEqual(new Template('${p.name}').apply({ p: new Person() }), 'John');
    });

    it('should return the template without values', function () {
      const template = new Template('<p>${a}</p>');
      assert.strictEqual(template.apply(), '<p>${a}</p>');
      assert.strictEqual(String(template), '<p>${a}</p>');
    });
  });

  describe('parseHTML', function () {
    it('should return the first element, detached', function () {
      const node = Template.parseHTML('  <div class="box"><p>text</p></div>  ');
      assert.ok(node instanceof HTMLElement);
      assert.strictEqual(node!.className, 'box');
      assert.strictEqual(node!.parentElement, null);
      assert.strictEqual(node!.querySelector('p')!.textContent, 'text');
    });

    it('should return undefined without element', function () {
      assert.strictEqual(Template.parseHTML('only text'), undefined);
      assert.strictEqual(Template.parseHTML(''), undefined);
    });
  });

  describe('node', function () {
    it('should create a new node at each call', function () {
      const template = new Template('<div><p x-hag-hole="children"></p></div>');
      const first = template.node()!;
      const second = template.node()!;
      assert.notStrictEqual(first, second);
      assert.ok(first.querySelector('[x-hag-hole="children"]'));
    });

    it('should fill the texts and the attributes with the values', function () {
      const template = new Template('<span style="${style}">${name.last}, ${name.first}</span>');
      const node = template.node({ style: 'color:blue', name: { last: 'Doe', first: 'John' } })!;
      assert.ok(node instanceof HTMLElement);
      assert.strictEqual(node.ownerDocument, document);
      assert.strictEqual(node.parentElement, null);
      assert.strictEqual(node.outerHTML, '<span style="color:blue">Doe, John</span>');
      assert.strictEqual(node.style.color, 'blue');
    });

    it('should fill the descendants, and several tags by attribute', function () {
      const template = new Template(
        '<div><p class="a ${b} ${c}"><i>${d}</i></p><template><b>${d}</b></template></div>',
      );
      assert.strictEqual(
        template.node({ b: 1, c: 2, d: 3 })!.outerHTML,
        '<div><p class="a 1 2"><i>3</i></p><template><b>3</b></template></div>',
      );
    });

    it('should not interpret the values as HTML', function () {
      const node = new Template('<p title="${a}">${a}</p>').node({ a: '"><img src="x">' })!;
      assert.strictEqual(node.children.length, 0);
      assert.strictEqual(node.attributes.length, 1);
      assert.strictEqual(node.title, '"><img src="x">');
      assert.strictEqual(node.textContent, '"><img src="x">');
    });

    it('should create independent nodes', function () {
      const template = new Template('<p>${a}</p>');
      const first = template.node({ a: 1 })!;
      const second = template.node({ a: 2 })!;
      assert.strictEqual(first.textContent, '1');
      assert.strictEqual(second.textContent, '2');
    });

    it('should empty the missing values, and keep the tags without values', function () {
      const template = new Template('<p>[${a.b}]</p>');
      assert.strictEqual(template.node({})!.textContent, '[]');
      assert.strictEqual(template.node()!.textContent, '[${a.b}]');
    });

    it('should return undefined without element', function () {
      assert.strictEqual(new Template('${a}').node({ a: 1 }), undefined);
    });
  });
});
