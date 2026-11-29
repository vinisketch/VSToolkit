import assert from 'assert';

import '../../dom';

import { InOut, Model, connect } from 'vs_toolkit/vs_core';
import Template from '../../../src/ui/Template';
import { View } from '../../../src/ui/View/View';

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

  describe('lists (data-iterate)', function () {
    it('should repeat the element, in place, for each item', function () {
      const template = new Template(
        '<ul><li>first</li><li data-iterate="a.items" class="${c}">${@}</li><li>last</li></ul>',
      );
      assert.strictEqual(
        template.node({ a: { items: ['x', '<b>'] } })!.innerHTML,
        '<li>first</li><li class="">x</li><li class="">&lt;b&gt;</li><li>last</li>',
      );
      assert.strictEqual(template.node({})!.innerHTML, '<li>first</li><li>last</li>');
    });

    it('should keep ${@} outside a list', function () {
      assert.strictEqual(new Template('${@}').apply({ a: 1 }), '${@}');
      assert.strictEqual(new Template('<p>${@}</p>').node({ a: 1 })!.textContent, '${@}');
    });
  });

  describe('compileToView', function () {
    const views: View<any>[] = [];

    function compile(html: string | Template, options = {}) {
      const view = Template.compileToView(html, options);
      views.push(view);
      return view;
    }

    afterEach(function () {
      views.splice(0).forEach(view => view.destroy());
    });

    it('should create an initialized view with the properties of the template', function () {
      const view = compile('<span style="${style}" class="huhu">name:${lastname},${firstname}</span>');
      assert.ok(view instanceof View);
      assert.ok(view.isInitialized());
      assert.strictEqual(view.view!.ownerDocument, document);
      assert.strictEqual(view.view!.textContent, 'name:,');
      for (const name of ['style', 'lastname', 'firstname']) {
        assert.ok(view.modelProperties.includes(name));
      }

      view.lastname = 'Doe';
      view.firstname = 'John';
      view.style = 'color:blue';
      assert.strictEqual(view.lastname, 'Doe');
      assert.strictEqual(view.view!.innerHTML, 'name:Doe,John');
      assert.strictEqual(view.view!.getAttribute('style'), 'color:blue');
      assert.strictEqual(view.view!.className, 'huhu');
    });

    it('should accept a Template, and initial values', function () {
      const view = compile(new Template('<p>${a} ${b}</p>'), { a: 1, b: 2 });
      assert.strictEqual(view.view!.textContent, '1 2');
    });

    it('should create independent views', function () {
      const template = new Template('<p>${a}</p>');
      const first = compile(template, { a: 1 });
      const second = compile(template, { a: 2 });
      first.a = 3;
      assert.strictEqual(first.view!.textContent, '3');
      assert.strictEqual(second.view!.textContent, '2');
    });

    it('should update all the nodes of a property', function () {
      const view = compile('<div><i title="${a}px;${a}px">${a}</i><b title="${c}-${a}"></b></div>');
      view.a = 45;
      view.c = 48;
      assert.strictEqual(
        view.view!.innerHTML,
        '<i title="45px;45px">45</i><b title="48-45"></b>',
      );
    });

    it('should not interpret the values as HTML', function () {
      const view = compile('<p>${a}</p>', { a: '<b>x</b>' });
      assert.strictEqual(view.view!.children.length, 0);
      assert.strictEqual(view.view!.textContent, '<b>x</b>');
    });

    it('should define one property for a path', function () {
      const view = Template.compileToView<{ name: { last: string; first: string } }>(
        '<p>${name.last}, ${name.first}</p>',
        { name: { last: 'Doe', first: 'John' } },
      );
      views.push(view);
      assert.strictEqual(view.view!.textContent, 'Doe, John');

      view.name.first = 'Jo';
      view.propertyChange('name');
      assert.strictEqual(view.view!.textContent, 'Doe, Jo');
    });

    it('should update the value of an edited input', function () {
      const view = compile('<div><input value="${a}"></div>', { a: 'x' });
      const input = view.view!.querySelector('input')!;
      input.value = 'edited';
      view.a = 'y';
      assert.strictEqual(input.value, 'y');
    });

    it('should notify the changes', function () {
      const view = compile('<p>${a}</p>', { a: 1 });
      const changes: string[][] = [];
      view.on('change', (_view: unknown, properties: string[]) => changes.push(properties));
      view.a = 1;
      assert.deepStrictEqual(changes, []);
      view.a = 2;
      assert.deepStrictEqual(changes, [['a']]);
    });

    it('should connect the properties in the dataflow', function () {
      class Contact extends Model {
        @InOut accessor firstname = '';
      }
      const contact = new Contact();
      const view = Template.compileToView<{ name: string }>('<p>${name}</p>');
      const other = Template.compileToView<{ copy: string }>('<p>${copy}</p>');
      views.push(view, other);
      const pipe = connect(contact.$.firstname).to(view.$.name).to(other.$.copy);

      contact.firstname = 'John';
      assert.strictEqual(view.view!.textContent, 'John');
      assert.strictEqual(other.view!.textContent, 'John');
      pipe.disconnect();
      contact.destroy();
    });

    it('should repeat lists, nested', function () {
      const view = compile(`<div>
        <div class="name">\${firstname} \${lastname}</div>
        <div class="address"><div data-iterate="addresses">\${address}
          <div class="tel"><div data-iterate="tels">\${tel}</div></div>
        </div></div>
      </div>`, {
        firstname: 'John',
        lastname: 'Doe',
        addresses: [
          { address: 'Toulouse', tels: [{ tel: '1' }, { tel: '2' }] },
          { address: 'Paris', tels: [{ tel: '3' }, { tel: '4' }, { tel: '5' }] },
        ],
      });
      const texts = (selector: string) =>
        Array.from(view.view!.querySelectorAll(selector), node => node.textContent!.trim());

      assert.deepStrictEqual(texts('.name'), ['John Doe']);
      assert.strictEqual(view.view!.querySelectorAll('.address > div').length, 2);
      assert.deepStrictEqual(texts('.tel > div'), ['1', '2', '3', '4', '5']);
      // the properties of the items are not properties of the view
      assert.ok(!view.modelProperties.includes('tel'));
      assert.ok(!view.modelProperties.includes('tels'));

      view.addresses = [{ address: 'Tokyo', tels: [{ tel: '6' }] }];
      assert.deepStrictEqual(texts('.tel > div'), ['6']);
      view.addresses = [];
      assert.strictEqual(view.view!.querySelector('.address')!.children.length, 0);
    });

    it('should clone the view, with its own properties', function () {
      const view = compile('<div title="${a}">${b}</div>', { a: 1, b: 2 });
      const copy = view.clone();
      views.push(copy);
      assert.strictEqual(copy.view!.title, '1');
      copy.b = 3;
      assert.strictEqual(copy.view!.textContent, '3');
      assert.strictEqual(view.view!.textContent, '2');
    });

    it('should use the class', function () {
      class Title extends View {
        @InOut accessor title = 'none';
      }
      const view = Template.compileToView('<h1>${sub}</h1>', { sub: 'x', title: 'a' }, Title);
      views.push(view);
      assert.ok(view instanceof Title);
      assert.strictEqual(view.title, 'a');
      assert.strictEqual(view.view!.textContent, 'x');
    });

    it('should throw for the name of a member of the view', function () {
      class Title extends View {
        @InOut accessor title = 'none';
        field = 1;
      }
      for (const name of ['size', 'opacity', 'innerHTML', 'id', 'show', 'constructor', 'title', 'field']) {
        const view = new Title({ template: `<p>\${ok} \${${name}}</p>` });
        views.push(view);
        assert.throws(() => view.init(), new RegExp(`collision.*"${name}"`));
        // no property was defined
        assert.ok(!view.modelProperties.includes('ok'));
      }
      assert.throws(() => Template.compileToView('<ul><li data-iterate="size">${@}</li></ul>'), /collision.*"size"/);
    });

    it('should free the id of a view which can not be created', function () {
      assert.throws(() => compile('<p>${size}</p>', { id: 'template_collision' }), /collision/);
      assert.strictEqual(compile('<p>${a}</p>', { id: 'template_collision' }).id, 'template_collision');
    });

    it('should not throw for the properties of the items of a list', function () {
      const view = compile('<ul><li data-iterate="items">${size}</li></ul>', { items: [{ size: 1 }] });
      assert.strictEqual(view.view!.textContent, '1');
    });

    it('should accept to init again after a failure', function () {
      let fail = true;
      class Failing extends View {
        protected override initComponent(): void {
          super.initComponent();
          if (fail) throw new Error('failure');
        }
      }
      const view = new Failing({ template: '<p>${a}</p>', a: 1 });
      views.push(view);
      assert.throws(() => view.init(), /failure/);
      fail = false;
      view.init();
      assert.strictEqual(view.view!.textContent, '1');
    });
  });

  describe('View template option', function () {
    it('should give the properties of the template to the view', function () {
      for (const template of ['<p>${a}</p>', new Template('<p>${a}</p>')]) {
        const view = new View({ template, a: 1 }).init();
        assert.strictEqual(view.view!.textContent, '1');
        view.assign({ a: 2 });
        assert.strictEqual(view.view!.textContent, '2');
        view.destroy();
      }
    });

    it('should add children to the holes', function () {
      const view = new View({ template: '<div><p>${a}</p><div x-hag-hole="children"></div></div>', a: 1 }).init();
      const child = new View({ template: '<b>${a}</b>', a: 2 }).init();
      view.add(child);
      view.assign({ a: 3 });
      assert.strictEqual(view.view!.textContent, '32');
      view.destroy();
    });
  });
});
