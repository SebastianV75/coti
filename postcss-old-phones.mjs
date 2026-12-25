/**
 * PostCSS fallbacks for the oldest browsers in `package.json` (`browserslist`):
 * - Chrome 90–103 ignore standalone `translate`, `rotate` and `scale`: mirror them as `transform`
 *   inside `@supports not (translate: 0)`.
 * - Chrome < 108, Safari < 15.4 and Firefox < 101 ignore `dvh`/`svh`/`lvh`: mirror them as `vh`
 *   inside `@supports not (height: 1<unit>)`.
 * Modern browsers skip every fallback block, so their styles stay unchanged.
 *
 * It also lowers the weight that `postcss-cascade-layers` adds, see `lowerLayerWeight`.
 */

const TRANSFORM_PROPS = new Set(["translate", "rotate", "scale"]);
const VIEWPORT_UNIT = /\b(\d*\.?\d+)([dsl])vh\b/gi;
const PCT_VALUE = /^(-?\d*\.?\d+)%$/;

/** Split a CSS value on top-level whitespace, keeping `calc(...)` and `var(...)` intact. */
function splitArgs(value) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (/\s/.test(ch) && depth === 0) {
      if (i > start) parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  if (start < value.length) parts.push(value.slice(start));
  return parts;
}

/** Chrome < 108 rejects percentages inside `transform: scale()`. */
function scaleArg(token) {
  const m = PCT_VALUE.exec(token);
  return m ? String(Number(m[1]) / 100) : token;
}

function toTransformFunction(prop, value) {
  const args = splitArgs(value.trim());
  if (!args.length || args[0] === "none") return null;
  if (prop === "translate") {
    return args.length === 3 ? `translate3d(${args.join(", ")})` : `translate(${args.join(", ")})`;
  }
  if (prop === "rotate") {
    return args.length === 4 ? `rotate3d(${args.join(", ")})` : `rotate(${args[0]})`;
  }
  if (prop === "scale") {
    const nums = args.map(scaleArg);
    return nums.length === 3 ? `scale3d(${nums.join(", ")})` : `scale(${nums.join(", ")})`;
  }
  return null;
}

function insideSupports(node, test) {
  for (let cur = node.parent; cur; cur = cur.parent) {
    if (cur.type === "atrule" && cur.name === "supports" && test(cur.params)) return true;
  }
  return false;
}

const LAYER_WEIGHT = ":not(#\\#)";

/**
 * `postcss-cascade-layers` replaces each layer with a number of `:not(#\#)`, and each one weighs as much as an id.
 * Tailwind's reset gets some too, so it would beat the styles that libraries add at runtime (sonner's toasts lost their
 * padding and border). Removing the reset's share from every rule keeps the order between layers and lets the reset
 * lose to any other style, as it does with `@layer`. `!important` rules keep theirs: their order is the reverse one.
 */
function lowerLayerWeight(root) {
  let reset = 0;
  root.walkRules((rule) => {
    for (const selector of rule.selectors) {
      const weight = selector.split(LAYER_WEIGHT).length - 1;
      if (weight && selector === `*${LAYER_WEIGHT.repeat(weight)}`) reset = Math.max(reset, weight);
    }
  });
  if (!reset) return;
  root.walkRules((rule) => {
    if (!rule.selector.includes(LAYER_WEIGHT) || rule.nodes.some((node) => node.important)) return;
    rule.selectors = rule.selectors.map((selector) => {
      let left = reset;
      return selector.replaceAll(LAYER_WEIGHT, (match) => (left-- > 0 ? "" : match));
    });
  });
}

function buildTransformValue(decls) {
  // CSS Transforms Level 2 order: translate -> rotate -> scale.
  const ordered = ["translate", "rotate", "scale"]
    .map((prop) => (decls[prop] ? toTransformFunction(prop, decls[prop]) : null))
    .filter(Boolean);
  return ordered.length ? ordered.join(" ") : null;
}

const plugin = () => ({
  postcssPlugin: "coti-old-phones",
  OnceExit(root, { AtRule, Rule, Declaration }) {
    lowerLayerWeight(root);

    const ruleInserts = [];
    const keyframeInserts = [];

    root.walkAtRules("keyframes", (atRule) => {
      if (insideSupports(atRule, (p) => p.includes("animation-timeline") || p.includes("not (translate: 0)"))) return;
      let needs = false;
      atRule.walkDecls((d) => {
        if (TRANSFORM_PROPS.has(d.prop) && d.value !== "none") needs = true;
      });
      if (!needs) return;
      const cloned = atRule.clone();
      cloned.walkRules((frame) => {
        const found = {};
        const toRemove = [];
        frame.walkDecls((d) => {
          if (TRANSFORM_PROPS.has(d.prop)) {
            found[d.prop] = d.value;
            toRemove.push(d);
          }
        });
        const transform = buildTransformValue(found);
        if (transform) {
          for (const d of toRemove) d.remove();
          frame.append(new Declaration({ prop: "transform", value: transform }));
        }
      });
      const wrap = new AtRule({ name: "supports", params: "not (translate: 0)" });
      wrap.append(cloned);
      keyframeInserts.push([atRule, wrap]);
    });

    root.walkRules((rule) => {
      if (rule.parent?.type === "atrule" && rule.parent.name === "keyframes") return;

      // 1. Standalone translate/rotate/scale -> transform fallback for Chrome < 104.
      if (!insideSupports(rule, (p) => p.includes("animation-timeline") || p.includes("not (translate: 0)"))) {
        const found = {};
        const scaleVars = [];
        rule.walkDecls((d) => {
          if (TRANSFORM_PROPS.has(d.prop) && d.value !== "none") found[d.prop] = d.value;
          if (/^--tw-scale-[xyz]$/.test(d.prop) && PCT_VALUE.test(d.value.trim())) {
            scaleVars.push([d.prop, scaleArg(d.value.trim())]);
          }
        });
        const transform = buildTransformValue(found);
        if (transform) {
          const fallbackRule = new Rule({ selector: rule.selector });
          for (const [prop, value] of scaleVars) fallbackRule.append(new Declaration({ prop, value }));
          fallbackRule.append(new Declaration({ prop: "transform", value: transform }));
          const wrap = new AtRule({ name: "supports", params: "not (translate: 0)" });
          wrap.append(fallbackRule);
          ruleInserts.push([rule, wrap]);
        }
      }

      // 2. dvh/svh/lvh -> vh fallback for Chrome < 108, Safari < 15.4 and Firefox < 101.
      if (!insideSupports(rule, (p) => /not \(height: 1[dsl]vh\)/.test(p))) {
        const byUnit = new Map();
        rule.walkDecls((d) => {
          const matches = [...d.value.matchAll(VIEWPORT_UNIT)];
          if (!matches.length) return;
          const unit = `${matches[0][2].toLowerCase()}vh`;
          const list = byUnit.get(unit) ?? [];
          list.push([d.prop, d.value.replace(VIEWPORT_UNIT, "$1vh")]);
          byUnit.set(unit, list);
        });
        for (const [unit, decls] of byUnit) {
          const fallbackRule = new Rule({ selector: rule.selector });
          for (const [prop, value] of decls) fallbackRule.append(new Declaration({ prop, value }));
          const wrap = new AtRule({ name: "supports", params: `not (height: 1${unit})` });
          wrap.append(fallbackRule);
          ruleInserts.push([rule, wrap]);
        }
      }
    });

    for (const [anchor, node] of [...ruleInserts, ...keyframeInserts]) {
      anchor.after(node);
    }
  },
});

plugin.postcss = true;
export default plugin;
