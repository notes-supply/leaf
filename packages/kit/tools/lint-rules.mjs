const hookFramework = /^(react|preact|solid-js|vue)(\/|$)/;
const globals = new Set(["window", "self", "globalThis", "global"]);
const raw = new Set([
  "addEventListener",
  "removeEventListener",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
  "MutationObserver",
  "ResizeObserver",
  "WebSocket",
  "clearTimeout",
  "clearInterval",
  "cancelAnimationFrame",
]);
const listening = new Set(["addEventListener", "removeEventListener"]);

function nameOf(node) {
  if (!node.computed) return node.property.name;
  return typeof node.property.value === "string" ? node.property.value : undefined;
}

const moduleLet = {
  meta: { schema: [] },
  create(context) {
    return {
      VariableDeclaration(node) {
        if (node.kind !== "let") return;
        const at = node.parent;
        if (at.type === "Program" || (at.type === "ExportNamedDeclaration" && at.parent.type === "Program"))
          context.report({ node, message: "No `let` at the top of a module: give the state an owner." });
      },
    };
  },
};

const hookFrameworkRule = {
  meta: { schema: [] },
  create(context) {
    const check = (node) => {
      const value =
        node?.type === "TemplateLiteral" && node.expressions.length === 0 ? node.quasis[0]?.value.cooked : node?.value;
      if (typeof value === "string" && hookFramework.test(value))
        context.report({ node, message: "No hook framework: the kit's scope owns what a component would." });
    };
    return {
      ImportExpression(node) {
        if (node.source.type === "TemplateLiteral") check(node.source);
      },
      CallExpression(node) {
        if (node.callee.type === "Identifier" && node.callee.name === "require") check(node.arguments[0]);
      },
    };
  },
};

const rawBrowser = {
  meta: { schema: [] },
  create(context) {
    const report = (node, name) =>
      context.report({ node, message: `Ask a scope for this (\`${name}\`): packages/kit/src/scope.ts.` });
    const theGlobal = new Set();
    return {
      Program(node) {
        const global = context.sourceCode.getScope(node);
        const known = global.variables.filter((v) => v.defs.length === 0).flatMap((v) => v.references);
        for (const { identifier: id, isValueReference } of new Set([...global.through, ...known])) {
          if (!isValueReference || id.parent.type === "TSTypeQuery" || id.parent.type === "TSQualifiedName") continue;
          if (raw.has(id.name)) report(id, id.name);
          else if (globals.has(id.name)) theGlobal.add(id);
        }
      },
      MemberExpression(node) {
        const name = nameOf(node);
        if (listening.has(name) || (raw.has(name) && theGlobal.has(node.object))) report(node, name);
      },
      Property(node) {
        if (node.parent.type !== "ObjectPattern") return;
        const name = node.computed ? node.key.value : (node.key.name ?? node.key.value);
        const from = node.parent.parent.init ?? node.parent.parent.right;
        if (listening.has(name) || (raw.has(name) && theGlobal.has(from))) report(node.key, name);
      },
    };
  },
};

const formats = new Set(["toLocaleString", "NumberFormat", "maximumFractionDigits", "minimumFractionDigits"]);

function rateIn(text, afterValue) {
  if (/\/min\b/.test(text)) return "/min";
  const at = text.indexOf(" a minute");
  return at >= 0 && (afterValue || /\d/.test(text.slice(0, at))) ? "a minute" : null;
}

const saidNumber = {
  meta: { schema: [] },
  create(context) {
    const report = (node, what) =>
      context.report({
        node,
        message: `Say this number with \`say.ts\` (\`${what}\`): packages/core/src/say.ts, or packages/kit/src/say.ts on a page.`,
      });
    return {
      MemberExpression(node) {
        const name = nameOf(node);
        if (formats.has(name)) report(node, name);
      },
      Property(node) {
        const name = node.computed ? node.key.value : (node.key.name ?? node.key.value);
        if (formats.has(name)) report(node.key, name);
      },
      Literal(node) {
        const said = typeof node.value === "string" ? rateIn(node.value, false) : null;
        if (said) report(node, said);
      },
      TemplateLiteral(node) {
        for (const [i, part] of node.quasis.entries()) {
          const said = rateIn(part.value.cooked ?? part.value.raw, i > 0);
          if (said) report(part, said);
        }
      },
    };
  },
};

export default {
  meta: { name: "leaf" },
  rules: {
    "raw-browser": rawBrowser,
    "module-let": moduleLet,
    "hook-framework": hookFrameworkRule,
    "said-number": saidNumber,
  },
};
