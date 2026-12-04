/**
 * Compile literal UI copy, never user content, identifiers, API payloads or enums.
 * Source remains readable English; the extraction command uses this same visitor.
 * Every translated component subscribes explicitly so memoization sees the locale.
 */
module.exports = function mototrackI18n({ types: t }) {
  const ref = node => t.cloneNode(node);
  const copyProps = new Set(['label', 'title', 'description', 'eyebrow', 'backLabel', 'placeholder', 'accessibilityLabel', 'accessibilityHint', 'text', 'hint', 'actionLabel', 'emptyLabel']);
  const formatted = new Map([['fmtNum', 2], ['formatSpeed', 1], ['shortDate', 1], ['longDate', 1], ['eventDate', 1], ['monthLabel', 1], ['monthShort', 1], ['statPeriodLabel', 3], ['when', 1]]);
  function measureValue(value, unit, snapshot, state) {
    if (t.isConditionalExpression(value)) {
      if (!canMeasure(value.consequent) || !canMeasure(value.alternate)) return false;
      const a = measureValue(value.consequent, unit, snapshot, state);
      const b = measureValue(value.alternate, unit, snapshot, state);
      return a || b;
    }
    if (!t.isCallExpression(value) || !t.isIdentifier(value.callee) ||
        !['fmtNum', 'formatSpeed'].includes(value.callee.name) || !value.arguments.length || value._mtMeasured) return false;
    value.arguments[0] = t.callExpression(ref(state.measure), [value.arguments[0], t.stringLiteral(unit), t.memberExpression(ref(snapshot), t.identifier('units'))]);
    value._mtMeasured = true;
    state.used = true;
    return true;
  }
  function canMeasure(value) {
    return (t.isCallExpression(value) && t.isIdentifier(value.callee) &&
      ['fmtNum', 'formatSpeed'].includes(value.callee.name) && value.arguments.length > 0) ||
      (t.isStringLiteral(value) && /^(?:--|—|N\/A)$/.test(value.value)) ||
      (t.isConditionalExpression(value) && canMeasure(value.consequent) && canMeasure(value.alternate));
  }
  const measuredUnit = (unit, snapshot, state) => t.callExpression(ref(state.unit), [t.stringLiteral(unit), t.memberExpression(ref(snapshot), t.identifier('units'))]);
  const clean = value => {
    const lines = value.replace(/\r/g, '').split('\n');
    let last = 0;
    lines.forEach((line, i) => { if (line.trim()) last = i; });
    return lines.map((line, i) => {
      let text = line.replace(/\t/g, ' ');
      if (i) text = text.replace(/^ +/, '');
      if (i < lines.length - 1) text = text.replace(/ +$/, '');
      return text && i < last ? text + ' ' : text;
    }).join('');
  };
  function componentName(path) {
    if (path.node.id?.name) return path.node.id.name;
    let parent = path.parentPath;
    while (parent?.isCallExpression()) {
      const callee = parent.node.callee;
      const name = t.isIdentifier(callee) ? callee.name : t.isMemberExpression(callee) && t.isIdentifier(callee.property) ? callee.property.name : '';
      if (!['memo', 'forwardRef'].includes(name)) return '';
      parent = parent.parentPath;
    }
    return parent?.isVariableDeclarator() && t.isIdentifier(parent.node.id) ? parent.node.id.name : '';
  }
  function owner(path) {
    return path.findParent(p => {
      if (!p.isFunction() || !t.isBlockStatement(p.node.body)) return false;
      return /^[A-Z]/.test(componentName(p));
    });
  }
  function locale(path, state) {
    const component = owner(path);
    if (!component) return null;
    if (!state.components.has(component.node)) {
      const id = component.scope.generateUidIdentifier('mtLocale');
      state.components.set(component.node, { path: component, id });
    }
    return state.components.get(component.node).id;
  }
  function translated(path, state, message, parameters) {
    if (!message.trim() || !/[A-Za-z]/.test(message)) return t.stringLiteral(message);
    state.messages.add(message);
    if (state.opts.extractOnly) return t.stringLiteral(message);
    state.used = true;
    const snapshot = locale(path, state);
    return t.callExpression(ref(state.translate), [
      t.stringLiteral(message),
      parameters ?? t.objectExpression([]),
      snapshot ? t.memberExpression(ref(snapshot), t.identifier('language')) : t.identifier('undefined'),
    ]);
  }
  function expression(path, state, value) {
    // App-owned metadata is not necessarily scalar text. A JSX-producing map
    // (or a filtered/sliced list) must remain React children, never tr(array).
    if (t.isCallExpression(value) && t.isMemberExpression(value.callee) &&
        t.isIdentifier(value.callee.property) && ['map', 'filter', 'slice'].includes(value.callee.property.name)) return value;
    if (t.isStringLiteral(value)) return translated(path, state, value.value);
    if (t.isTemplateLiteral(value) && value.expressions.every(x => t.isExpression(x))) {
      let message = '';
      const parameters = [];
      value.quasis.forEach((q, i) => {
        message += q.value.cooked ?? q.value.raw;
        if (i < value.expressions.length) {
          message += `{p${i}}`;
          parameters.push(t.objectProperty(t.identifier(`p${i}`), value.expressions[i]));
        }
      });
      return translated(path, state, message, t.objectExpression(parameters));
    }
    if (t.isConditionalExpression(value)) return t.conditionalExpression(value.test, expression(path, state, value.consequent), expression(path, state, value.alternate));
    if (t.isLogicalExpression(value)) return t.logicalExpression(value.operator, value.left, expression(path, state, value.right));
    if (t.isBinaryExpression(value, { operator: '+' })) {
      const parts = [];
      const hasText = node => t.isStringLiteral(node) ||
        (t.isBinaryExpression(node, { operator: '+' }) && (hasText(node.left) || hasText(node.right)));
      const flatten = node => {
        if (t.isBinaryExpression(node, { operator: '+' }) && hasText(node)) { flatten(node.left); flatten(node.right); }
        else parts.push(node);
      };
      flatten(value);
      if (parts.some(node => t.isStringLiteral(node) && /[A-Za-z]{2}/.test(node.value))) {
        const parameters = []; let message = '';
        for (const part of parts) {
          if (t.isStringLiteral(part)) message += part.value;
          else {
            const key = 'p' + parameters.length;
            message += '{' + key + '}';
            parameters.push(t.objectProperty(t.identifier(key), part));
          }
        }
        return translated(path, state, message, t.objectExpression(parameters));
      }
    }
    if (ownedCopy(value, path.scope) || (t.isMemberExpression(value) && !value.computed &&
        t.isIdentifier(value.property) && ['ride_type', 'bike_type', 'experience', 'visibility', 'pace', 'weather', 'road_conditions'].includes(value.property.name))) {
      if (state.opts.extractOnly) return value;
      const snapshot = locale(path, state);
      state.used = true;
      return t.callExpression(ref(state.translate), [value, t.objectExpression([]), snapshot ? t.memberExpression(ref(snapshot), t.identifier('language')) : t.identifier('undefined')]);
    }
    return value;
  }
  // Only follow statically app-owned display metadata, never server/user data.
  function ownedCopy(value, scope, seen = new Set()) {
    if (!value || seen.has(value)) return false;
    seen.add(value);
    if (t.isStringLiteral(value)) return /[A-Za-z]/.test(value.value);
    if (t.isMemberExpression(value)) {
      const key = !value.computed && t.isIdentifier(value.property) ? value.property.name :
        t.isStringLiteral(value.property) ? value.property.value : null;
      return key !== null && ownedProperty(value.object, key, scope, seen);
    }
    if (t.isArrayExpression(value)) return value.elements.some(x => ownedCopy(x, scope, seen));
    if (t.isObjectExpression(value)) return value.properties.some(x => t.isObjectProperty(x) &&
      t.isIdentifier(x.key) && ['label', 'title', 'description', 'text', 'body', 'section', 'hint', 'note'].includes(x.key.name) &&
      ownedCopy(x.value, scope, seen));
    if (t.isConditionalExpression(value)) return ownedCopy(value.consequent, scope, seen) && ownedCopy(value.alternate, scope, seen);
    if (t.isCallExpression(value) && t.isMemberExpression(value.callee) &&
        t.isIdentifier(value.callee.property) && ['map', 'find', 'filter', 'slice', 'at'].includes(value.callee.property.name))
      return ownedCopy(value.callee.object, scope, seen);
    if (t.isIdentifier(value)) {
      const binding = scope.getBinding(value.name);
      if (!binding) return false;
      if (binding.path.isVariableDeclarator()) {
        if (!t.isIdentifier(binding.path.node.id)) return ownedProperty(binding.path.node.init, value.name, binding.path.scope, seen);
        return ownedCopy(binding.path.node.init, binding.path.scope, seen);
      }
      if (binding.kind === 'param') {
        const fn = binding.path.findParent(p => p.isFunction());
        const call = fn?.parentPath;
        if (call?.isCallExpression() && t.isMemberExpression(call.node.callee) &&
            t.isIdentifier(call.node.callee.property, { name: 'map' }))
          return ownedCopy(call.node.callee.object, call.scope, seen);
      }
    }
    return false;
  }
  function scalarCopy(value, scope, seen = new Set()) {
    if (!value || seen.has(value)) return false;
    seen.add(value);
    if (t.isStringLiteral(value) || t.isNumericLiteral(value) || t.isTemplateLiteral(value) ||
        (t.isBinaryExpression(value) && ['+', '-', '*', '/', '%', '**', '<<', '>>', '>>>', '&', '|', '^'].includes(value.operator))) return true;
    if (t.isMemberExpression(value) && !value.computed && t.isIdentifier(value.property))
      return ['length', 'title', 'name', 'handle', 'display_name', 'count', 'remaining', 'points', 'year', 'place', 'rank'].includes(value.property.name);
    if (t.isCallExpression(value) && t.isIdentifier(value.callee))
      return formatted.has(value.callee.name) || ['formatRideTime', 'fmtTime', 'fmtDist', 'tr', 'String'].includes(value.callee.name);
    if (t.isConditionalExpression(value)) return scalarCopy(value.consequent, scope, new Set(seen)) && scalarCopy(value.alternate, scope, new Set(seen));
    if (t.isIdentifier(value)) {
      const binding = scope.getBinding(value.name);
      return !!binding?.path.isVariableDeclarator() && scalarCopy(binding.path.node.init, binding.path.scope, seen);
    }
    return false;
  }
  function ownedProperty(object, key, scope, seen) {
    if (!object || seen.has(object)) return false;
    seen.add(object);
    if (t.isObjectExpression(object)) {
      const property = object.properties.find(x => t.isObjectProperty(x) &&
        ((!x.computed && t.isIdentifier(x.key, { name: key })) || t.isStringLiteral(x.key, { value: key })));
      return !!property && ownedCopy(property.value, scope, seen);
    }
    if (t.isArrayExpression(object)) return object.elements.length > 0 &&
      object.elements.every(x => ownedProperty(x, key, scope, new Set(seen)));
    if (t.isIdentifier(object)) {
      const binding = scope.getBinding(object.name);
      if (binding?.path.isVariableDeclarator()) return ownedProperty(binding.path.node.init, key, binding.path.scope, seen);
      if (binding?.kind === 'param') {
        const fn = binding.path.findParent(p => p.isFunction());
        const call = fn?.parentPath;
        if (call?.isCallExpression() && t.isMemberExpression(call.node.callee) &&
            t.isIdentifier(call.node.callee.property, { name: 'map' }))
          return ownedProperty(call.node.callee.object, key, call.scope, seen);
      }
    }
    if (t.isCallExpression(object) && t.isMemberExpression(object.callee) &&
        t.isIdentifier(object.callee.property) && ['find', 'at', 'filter', 'slice'].includes(object.callee.property.name))
      return ownedProperty(object.callee.object, key, scope, seen);
    return false;
  }
  const plugin = {
    name: 'mototrack-literal-ui-copy',
    visitor: {
      Program: {
        enter(path, state) {
          const filename = state.filename.replace(/\\/g, '/');
          const appRoot = require('node:path').resolve(__dirname, '..').replace(/\\/g, '/') + '/';
          const relative = filename.startsWith(appRoot) ? filename.slice(appRoot.length) : '';
          state.enabled = /^(app|components|hooks|lib)\//.test(relative) &&
            !/^lib\/(localization|mototrack-ui|api-client-react|i18n)\//.test(relative) &&
            !/(\.test\.|\/\+html\.)/.test(relative);
          state.messages = new Set();
          state.components = new Map();
          state.translate = path.scope.generateUidIdentifier('mtText');
          state.observe = path.scope.generateUidIdentifier('useMtLocale');
          state.measure = path.scope.generateUidIdentifier('mtMeasure');
          state.unit = path.scope.generateUidIdentifier('mtUnit');
          state.used = false;
        },
        exit(path, state) {
          state.file.metadata.mototrackMessages = [...state.messages].sort();
          if (!state.enabled || state.opts.extractOnly) return;
          // Also subscribe components that only display formatted telemetry.
          for (const { path: component, id } of state.components.values()) {
            component.node.body.body.unshift(t.variableDeclaration('const', [
              t.variableDeclarator(ref(id), t.callExpression(ref(state.observe), [])),
            ]));
          }
          if (state.used || state.components.size) path.unshiftContainer('body',
            t.importDeclaration([
              t.importSpecifier(ref(state.translate), t.identifier('tr')),
              t.importSpecifier(ref(state.observe), t.identifier('useLocaleSnapshot')),
              t.importSpecifier(ref(state.measure), t.identifier('convertDisplayMeasurement')),
              t.importSpecifier(ref(state.unit), t.identifier('displayMeasurementUnit')),
            ], t.stringLiteral('@/lib/localization/runtime')));
          // Metro's import transform needs bindings for the injected import.
          path.scope.crawl();
        },
      },
      Function(path, state) {
        if (state.enabled && path.isArrowFunctionExpression() && !t.isBlockStatement(path.node.body) &&
            /^[A-Z]/.test(componentName(path))) path.get('body').replaceWith(t.blockStatement([t.returnStatement(path.node.body)]));
      },
      JSXElement(path, state) {
        if (!state.enabled) return;
        const children = path.node.children;
        const substitutions = children.filter(x => t.isJSXExpressionContainer(x));
        const copy = children.filter(x => t.isJSXText(x)).map(x => clean(x.value)).join('');
        // Keep whole plain-text sentences together so translations can reorder
        // names/counts/dates. Never stringify rich React children or translate values.
        if (t.isJSXIdentifier(path.node.openingElement.name) &&
            ['Text', 'Body', 'Caption', 'Caps', 'Heading', 'Label', 'Mono'].includes(path.node.openingElement.name.name) &&
            substitutions.length && /[A-Za-z]{2}/.test(copy) && !/^\s*(?:mi|mph)(?:\s+(?:total|shown|recorded))?\s*$/.test(copy) &&
            children.every(x => t.isJSXText(x) || (t.isJSXExpressionContainer(x) && scalarCopy(x.expression, path.scope)))) {
          let message = ''; const parameters = [];
          for (const child of children) {
            if (t.isJSXText(child)) message += clean(child.value);
            else {
              const key = 'p' + parameters.length;
              message += '{' + key + '}';
              parameters.push(t.objectProperty(t.identifier(key), t.logicalExpression('??', expression(path, state, child.expression), t.stringLiteral(''))));
            }
          }
          const result = translated(path, state, message, t.objectExpression(parameters));
          if (!state.opts.extractOnly) path.node.children = [t.jsxExpressionContainer(result)];
        }
        const elements = path.node.children.filter(x => t.isJSXElement(x));
        if (elements.length !== 2) return;
        const [valueElement, unitElement] = elements;
        if (!t.isJSXIdentifier(valueElement.openingElement.name, { name: 'Mono' }) ||
            !t.isJSXIdentifier(unitElement.openingElement.name, { name: 'Text' })) return;
        const values = valueElement.children.filter(x => !t.isJSXText(x) || x.value.trim());
        const units = unitElement.children.filter(x => !t.isJSXText(x) || x.value.trim());
        const numericValues = values.filter(x => t.isJSXExpressionContainer(x));
        if (!numericValues.length || units.length !== 1 ||
            !values.every(x => t.isJSXExpressionContainer(x) || (t.isJSXText(x) && /^[\s/+–—-]*$/.test(x.value))) ||
            !numericValues.every(x => canMeasure(x.expression))) return;
        const source = t.isJSXText(units[0]) ? t.stringLiteral(clean(units[0].value)) :
          t.isJSXExpressionContainer(units[0]) ? units[0].expression : null;
        const branches = t.isConditionalExpression(source) ? [source.consequent, source.alternate] : [source];
        if (!branches.every(x => t.isStringLiteral(x) && /^\s*(mi|mph)(?:\s.*)?$/.test(x.value))) return;
        const originalUnit = branches[0].value.match(/^\s*(mi|mph)/)[1];
        if (!branches.every(x => x.value.match(/^\s*(mi|mph)/)[1] === originalUnit)) return;
        const snapshot = locale(path, state);
        if (!snapshot) return;
        const convertUnitText = node => {
          const match = node.value.match(/^(\s*)(mi|mph)(.*)$/);
          return translated(path, state, `${match[1]}{p0}${match[3]}`, t.objectExpression([
            t.objectProperty(t.identifier('p0'), measuredUnit(originalUnit, snapshot, state)),
          ]));
        };
        if (state.opts.extractOnly) { branches.forEach(convertUnitText); return; }
        let converted = false;
        for (const value of numericValues) converted = measureValue(value.expression, originalUnit, snapshot, state) || converted;
        if (!converted) return;
        const displayUnit = t.isConditionalExpression(source)
          ? t.conditionalExpression(source.test, convertUnitText(source.consequent), convertUnitText(source.alternate))
          : convertUnitText(source);
        unitElement.children = [t.jsxExpressionContainer(displayUnit)];
      },
      JSXOpeningElement(path, state) {
        if (!state.enabled || state.opts.extractOnly || !t.isJSXIdentifier(path.node.name)) return;
        const snapshot = locale(path, state);
        if (!snapshot) return;
        const attributes = path.node.attributes;
        const attribute = name => attributes.find(x => t.isJSXAttribute(x) && t.isJSXIdentifier(x.name, { name }));
        if (path.node.name.name === 'StatBlock') {
          const unit = attribute('unit'), value = attribute('value');
          if (t.isStringLiteral(unit?.value) && ['mi', 'mph'].includes(unit.value.value) &&
              t.isJSXExpressionContainer(value?.value) && measureValue(value.value.expression, unit.value.value, snapshot, state)) {
            unit.value = t.jsxExpressionContainer(measuredUnit(unit.value.value, snapshot, state));
          }
        }
        // RideStats' values are formatted here, but canonical API values stay untouched.
        const stats = attribute('stats');
        if (t.isJSXExpressionContainer(stats?.value) && t.isArrayExpression(stats.value.expression)) {
          for (const item of stats.value.expression.elements) {
            if (!t.isObjectExpression(item)) continue;
            const property = name => item.properties.find(x => t.isObjectProperty(x) && t.isIdentifier(x.key, { name }));
            const unit = property('unit'), value = property('value'), label = property('label');
            if (label && t.isStringLiteral(label.value)) label.value = translated(path, state, label.value.value);
            if (unit && t.isStringLiteral(unit.value) && ['mi', 'mph'].includes(unit.value.value) && value &&
                measureValue(value.value, unit.value.value, snapshot, state)) unit.value = measuredUnit(unit.value.value, snapshot, state);
          }
        }
      },
      JSXText(path, state) {
        if (!state.enabled) return;
        const text = clean(path.node.value);
        if (!/[A-Za-z]/.test(text)) return;
        const leading = text.match(/^\s*/)[0], trailing = text.match(/\s*$/)[0];
        let result = translated(path, state, text.trim());
        if (leading) result = t.binaryExpression('+', t.stringLiteral(leading), result);
        if (trailing) result = t.binaryExpression('+', result, t.stringLiteral(trailing));
        if (!state.opts.extractOnly) path.replaceWith(t.jsxExpressionContainer(result));
      },
      JSXAttribute(path, state) {
        if (!state.enabled || !t.isJSXIdentifier(path.node.name) || !copyProps.has(path.node.name.name)) return;
        const value = path.node.value;
        if (t.isStringLiteral(value)) {
          const result = translated(path, state, value.value);
          if (!state.opts.extractOnly) path.node.value = t.jsxExpressionContainer(result);
        } else if (t.isJSXExpressionContainer(value) && t.isExpression(value.expression)) {
          value.expression = expression(path, state, value.expression);
        }
      },
      JSXExpressionContainer(path, state) {
        if (!state.enabled || !path.parentPath.isJSXElement()) return;
        if (t.isExpression(path.node.expression)) path.node.expression = expression(path, state, path.node.expression);
      },
      CallExpression(path, state) {
        if (!state.enabled) return;
        if (t.isMemberExpression(path.node.callee) && t.isIdentifier(path.node.callee.object, { name: 'Alert' }) &&
            t.isIdentifier(path.node.callee.property, { name: 'alert' })) {
          for (let i = 0; i < Math.min(2, path.node.arguments.length); i++) {
            const value = path.node.arguments[i];
            if (t.isExpression(value)) path.node.arguments[i] = expression(path, state, value);
          }
          return;
        }
        if (!t.isIdentifier(path.node.callee)) return;
        // Opt-in count messages already own their templates. Subscribe the enclosing
        // component before React Compiler caches JSX; never infer count from text.
        if (path.node.callee.name === 'trCount') {
          const snapshot = locale(path, state);
          if (snapshot && !state.opts.extractOnly && path.node.arguments.length < 4) {
            if (path.node.arguments.length === 2) path.node.arguments.push(t.objectExpression([]));
            path.node.arguments.push(ref(snapshot));
          }
          return;
        }
        if (path.node.callee.name === 'tr' && !state.opts.extractOnly) {
          const snapshot = locale(path, state);
          if (snapshot && path.node.arguments.length < 3) {
            if (path.node.arguments.length === 1) path.node.arguments.push(t.objectExpression([]));
            path.node.arguments.push(t.memberExpression(ref(snapshot), t.identifier('language')));
          }
          return;
        }
        const n = formatted.get(path.node.callee.name);
        if (n === undefined) return;
        const snapshot = locale(path, state);
        if (!snapshot || state.opts.extractOnly || path.node.arguments.length > n) return;
        while (path.node.arguments.length < n) path.node.arguments.push(t.identifier('undefined'));
        path.node.arguments.push(t.memberExpression(ref(snapshot), t.identifier('locale')));
        if (path.node.callee.name === 'statPeriodLabel') {
          const name = path.scope.generateUidIdentifier('season');
          path.node.arguments.push(t.arrowFunctionExpression([ref(name)], t.callExpression(ref(state.translate), [
            ref(name), t.objectExpression([]), t.memberExpression(ref(snapshot), t.identifier('language')),
          ])));
          state.used = true;
        }
      },
    },
  };
  // Run the complete pass before Expo's React Compiler sees the program.
  // Otherwise its JSX caches would not know that translated copy uses locale.
  const program = plugin.visitor.Program;
  const nested = { ...plugin.visitor };
  delete nested.Program;
  plugin.visitor = { Program: { enter(path, state) {
    program.enter(path, state);
    if (state.enabled) path.traverse(nested, state);
    program.exit(path, state);
  } } };
  return plugin;
};
