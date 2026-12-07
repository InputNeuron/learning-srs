#!/usr/bin/env node
import { createRequire as __learningSrsRequire } from 'node:module'; const require = __learningSrsRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/store.js
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat
} from "node:fs/promises";
async function ensureStore(paths) {
  await mkdir(paths.events, { recursive: true });
  await mkdir(paths.cards, { recursive: true });
}
async function readJson(file, fallback = void 0) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" && fallback !== void 0) return fallback;
    throw error;
  }
}
function canonicalJson(value) {
  const visit = (node) => {
    if (Array.isArray(node)) return node.map(visit);
    if (node && typeof node === "object") {
      return Object.fromEntries(
        Object.entries(node).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, visit(child)])
      );
    }
    return node;
  };
  return `${JSON.stringify(visit(value), null, 2)}
`;
}
async function writeFileAtomic(file, contents) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
  const handle2 = await open(temporary, "wx", 384);
  try {
    await handle2.writeFile(contents, "utf8");
    await handle2.sync();
  } finally {
    await handle2.close();
  }
  await rename(temporary, file);
}
async function writeJsonAtomic(file, value) {
  await writeFileAtomic(file, canonicalJson(value));
}
function processExists(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}
async function staleLock(lockPath) {
  try {
    const metadata = await readJson(path.join(lockPath, "owner.json"), {});
    if (metadata.hostname === os.hostname() && !processExists(metadata.pid))
      return true;
    return Date.now() - (await stat(lockPath)).mtimeMs > 10 * 60 * 1e3;
  } catch {
    return false;
  }
}
async function withStoreLock(paths, operation) {
  const token = randomUUID();
  await ensureStore(paths);
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      await mkdir(paths.lock);
      await writeJsonAtomic(path.join(paths.lock, "owner.json"), {
        token,
        pid: process.pid,
        hostname: os.hostname(),
        acquiredAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (await staleLock(paths.lock)) {
        await rm(paths.lock, { recursive: true, force: true });
        continue;
      }
      if (attempt === 99)
        throw new Error("Timed out waiting for the learning store lock");
      await sleep(50);
    }
  }
  try {
    return await operation();
  } finally {
    const owner = await readJson(path.join(paths.lock, "owner.json"), {});
    if (owner.token === token)
      await rm(paths.lock, { recursive: true, force: true });
  }
}
function stateFile(paths, cardId) {
  return path.join(paths.cards, `${cardId}.json`);
}
async function listJsonFiles(directory) {
  const results = [];
  async function walk(current) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      const candidate = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(candidate);
      else if (entry.isFile() && entry.name.endsWith(".json"))
        results.push(candidate);
    }
  }
  await walk(directory);
  return results.sort();
}
async function appendEvent(paths, event) {
  const timestamp = event.occurredAt.replaceAll(":", "-");
  const [year, month] = event.occurredAt.slice(0, 7).split("-");
  const target = path.join(
    paths.events,
    year,
    month,
    `${timestamp}-${event.eventId}.json`
  );
  await writeJsonAtomic(target, event);
  return target;
}
var sleep;
var init_store = __esm({
  "src/store.js"() {
    sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
  }
});

// node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = Symbol.for("yaml.alias");
    var DOC = Symbol.for("yaml.document");
    var MAP = Symbol.for("yaml.map");
    var PAIR = Symbol.for("yaml.pair");
    var SCALAR = Symbol.for("yaml.scalar");
    var SEQ = Symbol.for("yaml.seq");
    var NODE_TYPE = Symbol.for("yaml.node.type");
    var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap;
    exports.isNode = isNode;
    exports.isPair = isPair;
    exports.isScalar = isScalar;
    exports.isSeq = isSeq;
  }
});

// node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity = require_identity();
    var BREAK = Symbol("break visit");
    var SKIP = Symbol("skip children");
    var REMOVE = Symbol("remove node");
    function visit(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    function visit_(key, node, visitor, path6) {
      const ctrl = callVisitor(key, node, visitor, path6);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path6, ctrl);
        return visit_(key, ctrl, visitor, path6);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path6 = Object.freeze(path6.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path6);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path6 = Object.freeze(path6.concat(node));
          const ck = visit_("key", node.key, visitor, path6);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path6);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path6) {
      const ctrl = await callVisitor(key, node, visitor, path6);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path6, ctrl);
        return visitAsync_(key, ctrl, visitor, path6);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path6 = Object.freeze(path6.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path6);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path6 = Object.freeze(path6.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path6);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path6);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path6) {
      if (typeof visitor === "function")
        return visitor(key, node, path6);
      if (identity.isMap(node))
        return visitor.Map?.(key, node, path6);
      if (identity.isSeq(node))
        return visitor.Seq?.(key, node, path6);
      if (identity.isPair(node))
        return visitor.Pair?.(key, node, path6);
      if (identity.isScalar(node))
        return visitor.Scalar?.(key, node, path6);
      if (identity.isAlias(node))
        return visitor.Alias?.(key, node, path6);
      return void 0;
    }
    function replaceNode(key, path6, node) {
      const parent = path6[path6.length - 1];
      if (identity.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit;
    exports.visitAsync = visitAsync;
  }
});

// node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle2, prefix] = parts;
            this.tags[handle2] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version2] = parts;
            if (version2 === "1.1" || version2 === "1.2") {
              this.yaml.version = version2;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version2);
              onError(6, `Unsupported YAML version ${version2}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle2, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle2];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle2 === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle2, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle2 + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity.isNode(doc.contents)) {
          const tags = {};
          visit.visit(doc.contents, (_key, node) => {
            if (identity.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle2, prefix] of tagEntries) {
          if (handle2 === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle2} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports.Directives = Directives;
  }
});

// node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root) {
      const anchors = /* @__PURE__ */ new Set();
      visit.visit(root, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name = `${prefix}${i}`;
        if (!exclude.has(name))
          return name;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity.isScalar(ref.node) || identity.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports.anchorIsValid = anchorIsValid;
    exports.anchorNames = anchorNames;
    exports.createNodeAnchors = createNodeAnchors;
    exports.findNewAnchor = findNewAnchor;
  }
});

// node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "node_modules/yaml/dist/doc/applyReviver.js"(exports) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports.applyReviver = applyReviver;
  }
});

// node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity.hasAnchor(value))
          return value.toJSON(arg, ctx);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx.anchors.set(value, data);
        ctx.onCreate = (res2) => {
          data.res = res2;
          delete ctx.onCreate;
        };
        const res = value.toJSON(arg, ctx);
        if (ctx.onCreate)
          ctx.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx?.keep)
        return Number(value);
      return value;
    }
    exports.toJS = toJS;
  }
});

// node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit = require_visit();
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit.visit(doc, {
            Node: (_key, node) => {
              if (identity.isAlias(node) || identity.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        if (found && ctx) {
          const { anchors: anchors2, doc: doc2, maxAliasCount } = ctx;
          let data = anchors2.get(found);
          if (!data) {
            toJS.toJS(found, null, ctx);
            data = anchors2.get(found);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found, anchors2);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const source = this.resolve(ctx.doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx.anchors.get(source).res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx) {
          anchors.anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity.isCollection(node)) {
        let count = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count)
            count = c;
        }
        return count;
      } else if (identity.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node.NodeBase {
      constructor(value) {
        super(identity.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar;
    exports.isScalarValue = isScalarValue;
  }
});

// node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match = tags.filter((t) => t.tag === tagName);
        const tagObj = match.find((t) => !t.format) ?? match[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode(value, tagName, ctx) {
      if (identity.isDocument(value))
        value = value.contents;
      if (identity.isNode(value))
        return value;
      if (identity.isPair(value)) {
        const map = ctx.schema[identity.MAP].createNode?.(ctx.schema, null, ctx);
        map.items.push(value);
        return map;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity.MAP] : Symbol.iterator in Object(value) ? schema[identity.SEQ] : schema[identity.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports.createNode = createNode;
  }
});

// node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var identity = require_identity();
    var Node = require_Node();
    function collectionFromPath(schema, path6, value) {
      let v = value;
      for (let i = path6.length - 1; i >= 0; --i) {
        const k = path6[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path6) => path6 == null || typeof path6 === "object" && !!path6[Symbol.iterator]().next().done;
    var Collection = class extends Node.NodeBase {
      constructor(type, schema) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema)
          copy.schema = schema;
        copy.items = copy.items.map((it) => identity.isNode(it) || identity.isPair(it) ? it.clone(schema) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path6, value) {
        if (isEmptyPath(path6))
          this.add(value);
        else {
          const [key, ...rest] = path6;
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path6) {
        const [key, ...rest] = path6;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path6, keepScalar) {
        const [key, ...rest] = path6;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity.isScalar(node) ? node.value : node;
        else
          return identity.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path6) {
        const [key, ...rest] = path6;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path6, value) {
        const [key, ...rest] = path6;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports.Collection = Collection;
    exports.collectionFromPath = collectionFromPath;
    exports.isEmptyPath = isEmptyPath;
  }
});

// node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
    "use strict";
    var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
    exports.indentComment = indentComment;
    exports.lineComment = lineComment;
    exports.stringifyComment = stringifyComment;
  }
});

// node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text.length <= endStep)
        return text;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next2 = text[i + 1];
            if (next2 && next2 !== " " && next2 !== "\n" && next2 !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text;
      if (onFold)
        onFold();
      let res = text.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold = folds[i2];
        const end2 = folds[i2 + 1] || text.length;
        if (fold === 0)
          res = `
${indent}${text.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold])
            res += `${text[fold]}\\`;
          res += `
${indent}${text.slice(fold + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text[++i];
        } else {
          do {
            ch = text[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text[start];
        }
      }
      return end;
    }
    exports.FOLD_BLOCK = FOLD_BLOCK;
    exports.FOLD_FLOW = FOLD_FLOW;
    exports.FOLD_QUOTED = FOLD_QUOTED;
    exports.foldFlowLines = foldFlowLines;
  }
});

// node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx, isBlock) => ({
      indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    function lineLengthOverLimit(str, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit = lineWidth - indentLength;
      const strLen = str.length;
      if (strLen <= limit)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str[i] === "\n") {
          if (i - start > limit)
            return true;
          start = i + 1;
          if (strLen - start <= limit)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx) {
      const json = JSON.stringify(value);
      if (ctx.options.doubleQuotedAsJSON)
        return json;
      const { implicitKey } = ctx;
      const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      let str = "";
      let start = 0;
      for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
        if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
          str += json.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json[i + 1]) {
            case "u":
              {
                str += json.slice(start, i);
                const code = json.substr(i + 2, 4);
                switch (code) {
                  case "0000":
                    str += "\\0";
                    break;
                  case "0007":
                    str += "\\a";
                    break;
                  case "000b":
                    str += "\\v";
                    break;
                  case "001b":
                    str += "\\e";
                    break;
                  case "0085":
                    str += "\\N";
                    break;
                  case "00a0":
                    str += "\\_";
                    break;
                  case "2028":
                    str += "\\L";
                    break;
                  case "2029":
                    str += "\\P";
                    break;
                  default:
                    if (code.substr(0, 2) === "00")
                      str += "\\x" + code.substr(2);
                    else
                      str += json.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
                i += 1;
              } else {
                str += json.slice(start, i) + "\n\n";
                while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                  str += "\n";
                  i += 2;
                }
                str += indent;
                if (json[i + 2] === " ")
                  str += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str = start ? str + json.slice(start) : json;
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
    }
    function singleQuotedString(value, ctx) {
      if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx);
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function quotedString(value, ctx) {
      const { singleQuote } = ctx.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx);
      }
      const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx.forceBlockIndent = true;
          return blockString(item, ctx, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx);
        }
      }
      const str = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
        const { compat, tags } = ctx.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx);
      }
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function stringifyString(item, ctx, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports.stringifyString = stringifyString;
  }
});

// node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match = tags.filter((t) => t.tag === item.tag);
        if (match.length > 0)
          return match.find((t) => t.format === item.format) ?? match[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity.isScalar(item)) {
        obj = item.value;
        let match = tags.filter((t) => t.identify?.(obj));
        if (match.length > 1) {
          const testMatch = match.filter((t) => t.test);
          if (testMatch.length > 0)
            match = testMatch;
        }
        tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity.isScalar(node) || identity.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify(item, ctx, onComment, onChompKeep) {
      if (identity.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity.isAlias(item)) {
        if (ctx.doc.directives)
          return item.toString(ctx);
        if (ctx.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx.resolvedAliases)
            ctx.resolvedAliases.add(item);
          else
            ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx.doc);
        }
      }
      let tagObj = void 0;
      const node = identity.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str;
      return identity.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity.isCollection(key) || !identity.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity.isCollection(key) || (identity.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx = Object.assign({}, ctx, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str = stringify.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx.inFlow && str.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str === "" ? "?" : explicitKey ? `? ${str}` : str;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str = `? ${str}`;
        if (keyComment && !keyCommentDone) {
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        str = `? ${str}
${indent}:`;
      } else {
        str = `${str}:`;
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx.implicitKey = false;
      if (!explicitKey && !keyComment && identity.isScalar(value))
        ctx.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx.indent = ctx.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
        }
        if (valueStr === "" && !ctx.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx.indent}`;
        }
      } else if (!explicitKey && identity.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str += ws + valueStr;
      if (ctx.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str += stringifyComment.lineComment(str, ctx.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str;
    }
    exports.stringifyPair = stringifyPair;
  }
});

// node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "node_modules/yaml/dist/log.js"(exports) {
    "use strict";
    var node_process = __require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports.debug = debug;
    exports.warn = warn;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge.identify(key) || identity.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
    function addMergeToJSMap(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx, map, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx, map, it);
      else
        mergeValue(ctx, map, source);
    }
    function mergeValue(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (!identity.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx, Map);
      for (const [key, value2] of srcMap) {
        if (map instanceof Map) {
          if (!map.has(key))
            map.set(key, value2);
        } else if (map instanceof Set) {
          map.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
          Object.defineProperty(map, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map;
    }
    function resolveAliasValue(ctx, value) {
      return ctx && identity.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge;
  }
});

// node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log = require_log();
    var merge = require_merge();
    var stringify = require_stringify();
    var identity = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map, { key, value }) {
      if (identity.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map, value);
      else if (merge.isMergeKey(ctx, key))
        merge.addMergeToJSMap(ctx, map, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx);
        if (map instanceof Map) {
          map.set(jsKey, toJS.toJS(value, jsKey, ctx));
        } else if (map instanceof Set) {
          map.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx);
          const jsValue = toJS.toJS(value, stringKey, ctx);
          if (stringKey in map)
            Object.defineProperty(map, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map[stringKey] = jsValue;
        }
      }
      return map;
    }
    function stringifyKey(key, jsKey, ctx) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity.isNode(key) && ctx?.doc) {
        const strCtx = stringify.createStringifyContext(ctx.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports.addPairToJSMap = addPairToJSMap;
  }
});

// node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode.createNode(key, void 0, ctx);
      const v = createNode.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity.isNode(key))
          key = key.clone(schema);
        if (identity.isNode(value))
          value = value.clone(schema);
        return new _Pair(key, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports.Pair = Pair;
    exports.createPair = createPair;
  }
});

// node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx, options) {
      const flow = ctx.inFlow ?? collection.flow;
      const stringify2 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify2(collection, ctx, options);
    }
    function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx;
      const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str2 = stringify.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str2 += stringifyComment.lineComment(str2, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines.push(blockItemPrefix + str2);
      }
      let str;
      if (lines.length === 0) {
        str = flowChars.start + flowChars.end;
      } else {
        str = lines[0];
        for (let i = 1; i < lines.length; ++i) {
          const line = lines[i];
          str += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str = stringify.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
        if (i < items.length - 1) {
          str += ",";
        } else if (ctx.options.trailingComma) {
          if (ctx.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
          }
          if (reqNewline) {
            str += ",";
          }
        }
        if (comment)
          str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
        lines.push(str);
        linesAtValue = lines.length;
      }
      const { start, end } = flowChars;
      if (lines.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
          reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
        }
        if (reqNewline) {
          let str = start;
          for (const line of lines)
            str += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines.push(ic.trimStart());
      }
    }
    exports.stringifyCollection = stringifyCollection;
  }
});

// node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema) {
        super(identity.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map = new this(schema);
        const add2 = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add2(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add2(key, obj[key]);
        }
        if (typeof schema.sortMapEntries === "function") {
          map.items.sort(schema.sortMapEntries);
        }
        return map;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx, map, item);
        return map;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports.YAMLMap = YAMLMap;
    exports.findPair = findPair;
  }
});

// node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLMap = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema, obj, ctx) => YAMLMap.YAMLMap.from(schema, obj, ctx)
    };
    exports.map = map;
  }
});

// node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity.SEQ, schema);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx));
        return seq;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema, obj, ctx) {
        const { replacer } = ctx;
        const seq = new this(schema);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode.createNode(it, void 0, ctx));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
    };
    exports.seq = seq;
  }
});

// node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "node_modules/yaml/dist/schema/common/string.js"(exports) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
    exports.string = string;
  }
});

// node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
    exports.boolTag = boolTag;
  }
});

// node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
    "use strict";
    function stringifyNumber({ format: format2, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num = typeof value === "number" ? value : Number(value);
      if (!isFinite(num))
        return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format2 && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports.stringifyNumber = stringifyNumber;
  }
});

// node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "node_modules/yaml/dist/schema/core/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "node_modules/yaml/dist/schema/core/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var map = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    var schema = [map.map, seq.seq].concat(jsonScalars, jsonError);
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src, "base64");
        } else if (typeof atob === "function") {
          const str = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i = 0; i < str.length; ++i)
            buffer[i] = str.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof node_buffer.Buffer === "function") {
          str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity.isPair(item))
            continue;
          else if (identity.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema, iterable, ctx) {
      const { replacer } = ctx;
      const pairs2 = new YAMLSeq.YAMLSeq(schema);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports.createPairs = createPairs;
    exports.pairs = pairs;
    exports.resolvePairs = resolvePairs;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity = require_identity();
    var toJS = require_toJS();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const pair of this.items) {
          let key, value;
          if (identity.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx);
            value = toJS.toJS(pair.value, key, ctx);
          } else {
            key = toJS.toJS(pair, "", ctx);
          }
          if (map.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map.set(key, value);
        }
        return map;
      }
      static from(schema, iterable, ctx) {
        const pairs$1 = pairs.createPairs(schema, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
    };
    exports.YAMLOMap = YAMLOMap;
    exports.omap = omap;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str, offset, radix, { intAsBigInt }) {
      const sign = str[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str = str.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str = `0b${str}`;
            break;
          case 8:
            str = `0o${str}`;
            break;
          case 16:
            str = `0x${str}`;
            break;
        }
        const n2 = BigInt(str);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str = value.toString(radix);
        return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intBin = intBin;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap.findPair(this.items, key);
        return !keepPair && identity.isPair(pair) ? identity.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
      resolve(map, onError) {
        if (identity.isMap(map)) {
          if (map.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map;
      }
    };
    exports.YAMLSet = YAMLSet;
    exports.set = set;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str, asBigInt) {
      const sign = str[0];
      const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
      const num = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
      return sign === "-" ? num(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num = (n) => n;
      if (typeof value === "bigint")
        num = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num(-1);
      }
      const _60 = num(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match = str.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports.floatTime = floatTime;
    exports.intTime = intTime;
    exports.timestamp = timestamp;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "node_modules/yaml/dist/schema/tags.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema.schema],
      ["failsafe", [map.map, seq.seq, string.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map.map,
      merge: merge.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports.coreKnownTags = coreKnownTags;
    exports.getTags = getTags;
  }
});

// node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity.MAP, { value: map.map });
        Object.defineProperty(this, identity.SCALAR, { value: string.string });
        Object.defineProperty(this, identity.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
    exports.Schema = Schema;
  }
});

// node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options) {
      const lines = [];
      let hasDirectives = options.directives === true;
      if (options.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines.push("---");
      const ctx = stringify.createStringifyContext(doc, options);
      const { commentString } = ctx.options;
      if (doc.commentBefore) {
        if (lines.length !== 1)
          lines.unshift("");
        const cs = commentString(doc.commentBefore);
        lines.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines.push(stringifyComment.indentComment(cs, ""));
          }
          ctx.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
          lines[lines.length - 1] = `--- ${body}`;
        } else
          lines.push(body);
      } else {
        lines.push(stringify.stringify(doc.contents, ctx));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines.push("...");
            lines.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines.push(`... ${cs}`);
          }
        } else {
          lines.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
            lines.push("");
          lines.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines.join("\n") + "\n";
    }
    exports.stringifyDocument = stringifyDocument;
  }
});

// node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode = require_createNode();
    var directives = require_directives();
    var Document = class _Document {
      constructor(value, replacer, options) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options);
        this.options = opt;
        let { version: version2 } = opt;
        if (options?._directives) {
          this.directives = options._directives.atDocument();
          if (this.directives.yaml.explicit)
            version2 = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version: version2 });
        this.setSchema(version2, options);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [identity.NODE_TYPE]: { value: identity.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path6, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path6, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode.createNode(value, tag, ctx);
        if (flow && identity.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options = {}) {
        const k = this.createNode(key, null, options);
        const v = this.createNode(value, null, options);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path6) {
        if (Collection.isEmptyPath(path6)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path6) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path6, keepScalar) {
        if (Collection.isEmptyPath(path6))
          return !keepScalar && identity.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity.isCollection(this.contents) ? this.contents.getIn(path6, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path6) {
        if (Collection.isEmptyPath(path6))
          return this.contents !== void 0;
        return identity.isCollection(this.contents) ? this.contents.hasIn(path6) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path6, value) {
        if (Collection.isEmptyPath(path6)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path6), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path6, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version2, options = {}) {
        if (typeof version2 === "number")
          version2 = String(version2);
        let opt;
        switch (version2) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version2;
            else
              this.directives = new directives.Directives({ version: version2 });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version2);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options.schema instanceof Object)
          this.schema = options.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
          const s = JSON.stringify(options.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options);
      }
    };
    function assertCollection(contents) {
      if (identity.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document;
  }
});

// node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "node_modules/yaml/dist/errors.js"(exports) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    var prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports.YAMLError = YAMLError;
    exports.YAMLParseError = YAMLParseError;
    exports.YAMLWarning = YAMLWarning;
    exports.prettifyError = prettifyError;
  }
});

// node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next: next2, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next2?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next2 && next2.type !== "space" && next2.type !== "newline" && next2.type !== "comma" && (next2.type !== "scalar" || next2.source !== "")) {
        onError(next2.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next2?.type === "block-map" || next2?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports.resolveProps = resolveProps;
  }
});

// node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports.containsNewline = containsNewline;
  }
});

// node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports.flowIndentCheck = flowIndentCheck;
  }
});

// node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity.isScalar(a) && identity.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
      const map = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map.comment)
                map.comment += "\n" + keyProps.comment;
              else
                map.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep, null, valueProps, onError);
          if (ctx.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map.range = [bm.offset, offset, commentEnd ?? offset];
      return map;
    }
    exports.resolveBlockMap = resolveBlockMap;
  }
});

// node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports.resolveBlockSeq = resolveBlockSeq;
  }
});

// node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "node_modules/yaml/dist/compose/resolve-end.js"(exports) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep + cb;
              sep = "";
              break;
            }
            case "newline":
              if (comment)
                sep += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports.resolveEnd = resolveEnd;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
      const isMap = fc.start.source === "{";
      const fcName = isMap ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx.schema);
      coll.flow = true;
      const atRoot = ctx.atRoot;
      if (atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap && ctx.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap && !sep && !props.found) {
          const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx.atKey = false;
          const valueProps = resolveProps.resolveProps(sep ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap && !props.found && ctx.options.strict) {
              if (sep)
                for (const st of sep) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap) {
            const map = coll;
            if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map.items.push(pair);
          } else {
            const map = new YAMLMap.YAMLMap(ctx.schema);
            map.flow = true;
            map.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports.resolveFlowCollection = resolveFlowCollection;
  }
});

// node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
      let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
      const node = identity.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx, scalar, onError) {
      const start = scalar.offset;
      const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines = scalar.source ? splitLines(scalar.source) : [];
      let chompStart = lines.length;
      for (let i = lines.length - 1; i >= 0; --i) {
        const content = lines[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
        let end2 = start + header.length;
        if (scalar.source)
          end2 += scalar.source.length;
        return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar.indent + header.indent;
      let offset = scalar.offset + header.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines[i];
        if (content === "" || content === "\r") {
          if (header.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message);
          }
          if (header.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx.atRoot) {
            const message = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines.length - 1; i >= chompStart; --i) {
        if (lines[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src = header.indent ? "explicit indentation indicator" : "first line";
          const message = `Block scalar lines must not be less indented than their ${src}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep === " ")
            sep = "\n";
          else if (!prevMoreIndented && sep === "\n")
            sep = "\n\n";
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep === "\n")
            value += "\n";
          else
            sep = "\n";
        } else {
          value += sep + content;
          sep = " ";
          prevMoreIndented = false;
        }
      }
      switch (header.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines.length; ++i)
            value += "\n" + lines[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header.length + scalar.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message);
            }
            length += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length };
    }
    function splitLines(source) {
      const split = source.split(/\n( *)/);
      const first = split[0];
      const m = first.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return unfoldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function unfoldLines(source) {
      const line = /(.*?)\r?\n/sy;
      let match = line.exec(source);
      if (!match)
        return source;
      let trimEnd, trimBoth;
      try {
        trimEnd = new RegExp("(?<![ 	])[ 	]+$");
        trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
      } catch {
        trimEnd = /[ \t]+$/;
        trimBoth = /^[ \t]+|[ \t]+$/g;
      }
      let res = match[1].replace(trimEnd, "");
      let sep = " ";
      let pos = line.lastIndex;
      while (match = line.exec(source)) {
        const lm = match[1].replace(trimBoth, "");
        if (lm === "") {
          if (sep === "\n")
            res += sep;
          else
            sep = "\n";
        } else {
          res += sep + lm;
          sep = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match = last.exec(source);
      return res + sep + (match?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold, offset } = foldNewline(source, i);
          res += fold;
          i = offset;
        } else if (ch === "\\") {
          let next2 = source[++i];
          const cc = escapeCodes[next2];
          if (cc)
            res += cc;
          else if (next2 === "\n") {
            next2 = source[i + 1];
            while (next2 === " " || next2 === "	")
              next2 = source[++i + 1];
          } else if (next2 === "\r" && source[i + 1] === "\n") {
            next2 = source[++i + 1];
            while (next2 === " " || next2 === "	")
              next2 = source[++i + 1];
          } else if (next2 === "x" || next2 === "u" || next2 === "U") {
            const length = next2 === "x" ? 2 : next2 === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next2 = source[i + 1];
          while (next2 === " " || next2 === "	")
            next2 = source[++i + 1];
          if (next2 !== "\n" && !(next2 === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold)
        fold = " ";
      return { fold, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length, onError) {
      const cc = source.substr(offset, length);
      const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
      const code = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code);
      } catch {
        const raw = source.substr(offset - 2, length + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        return raw;
      }
    }
    exports.resolveFlowScalar = resolveFlowScalar;
  }
});

// node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar = identity.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar.Scalar(value);
      }
      scalar.range = range;
      scalar.source = value;
      if (type)
        scalar.type = type;
      if (tagName)
        scalar.tag = tagName;
      if (tag.format)
        scalar.format = tag.format;
      if (comment)
        scalar.comment = comment;
      return scalar;
    }
    function findScalarTagByName(schema, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema[identity.SCALAR];
      const matchWithTest = [];
      for (const tag of schema.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema.knownTags[tagName];
      if (kt && !kt.collection) {
        schema.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema[identity.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports.composeScalar = composeScalar;
  }
});

// node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports.emptyScalarPosition = emptyScalarPosition;
  }
});

// node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx, token, props, onError) {
      const atKey = ctx.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message);
          }
          break;
        default: {
          const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx.options.stringKeys && (!identity.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports.composeEmptyNode = composeEmptyNode;
    exports.composeNode = composeNode;
  }
});

// node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "node_modules/yaml/dist/compose/compose-doc.js"(exports) {
    "use strict";
    var Document = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options);
      const doc = new Document.Document(void 0, opts);
      const ctx = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports.composeDoc = composeDoc;
  }
});

// node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src) {
      if (typeof src === "number")
        return [src, src + 1];
      if (Array.isArray(src))
        return src.length === 2 ? src : [src[0], src[1]];
      const { offset, source } = src;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code, message));
          else
            this.errors.push(new errors.YAMLParseError(pos, code, message));
        };
        this.directives = new directives.Directives({ version: options.version || "1.2" });
        this.options = options;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports.Composer = Composer;
  }
});

// node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code, message) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code, message);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code, message);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header = token.props[0];
            if (header.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header.source = head;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports.createScalarToken = createScalarToken;
    exports.resolveAsScalar = resolveAsScalar;
    exports.setScalarValue = setScalarValue;
  }
});

// node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
    "use strict";
    var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep)
        for (const st of sep)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "node_modules/yaml/dist/parse/cst-visit.js"(exports) {
    "use strict";
    var BREAK = Symbol("break visit");
    var SKIP = Symbol("skip children");
    var REMOVE = Symbol("remove item");
    function visit(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    visit.itemAtPath = (cst, path6) => {
      let item = cst;
      for (const [field, index] of path6) {
        const tok = item?.[field];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit.parentCollection = (cst, path6) => {
      const parent = visit.itemAtPath(cst, path6.slice(0, -1));
      const field = path6[path6.length - 1][0];
      const coll = parent?.[field];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path6, item, visitor) {
      let ctrl = visitor(item, path6);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field of ["key", "value"]) {
        const token = item[field];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path6.concat([[field, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field === "key")
            ctrl = ctrl(item, path6);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path6) : ctrl;
    }
    exports.visit = visit;
  }
});

// node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports.createScalarToken = cstScalar.createScalarToken;
    exports.resolveAsScalar = cstScalar.resolveAsScalar;
    exports.setScalarValue = cstScalar.setScalarValue;
    exports.stringify = cstStringify.stringify;
    exports.visit = cstVisit.visit;
    exports.BOM = BOM;
    exports.DOCUMENT = DOCUMENT;
    exports.FLOW_END = FLOW_END;
    exports.SCALAR = SCALAR;
    exports.isCollection = isCollection;
    exports.isScalar = isScalar;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "node_modules/yaml/dist/parse/lexer.js"(exports) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next2 = this.next ?? "stream";
        while (next2 && (incomplete || this.hasChars(1)))
          next2 = yield* this.parseNext(next2);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next2 = this.buffer[indent + offset + 1];
            if (next2 === "\n" || !next2 && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next2) {
        switch (next2) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next2 = this.charAt(1);
            if (this.flowKey || isEmpty(next2) || next2 === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote = this.charAt(0);
        let end = this.buffer.indexOf(quote, this.pos + 1);
        if (quote === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next2 = this.buffer[i2 + 1];
              if (!next2 && !this.atEnd)
                return this.setNext("block-scalar");
              if (next2 === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next2 = this.buffer[i + 1];
            if (isEmpty(next2) || inFlow && flowIndicatorChars.has(next2))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next2 = this.buffer[i + 1];
            if (ch === "\r") {
              if (next2 === "\n") {
                i += 1;
                ch = "\n";
                next2 = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next2 === "#" || inFlow && flowIndicatorChars.has(next2))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports.Lexer = Lexer;
  }
});

// node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports.LineCounter = LineCounter;
  }
});

// node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "node_modules/yaml/dist/parse/parser.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list2, type) {
      for (let i = 0; i < list2.length; ++i)
        if (list2[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list2) {
      for (let i = 0; i < list2.length; ++i) {
        switch (list2[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep;
          if (scalar.end) {
            sep = scalar.end;
            sep.push(this.sourceToken);
            delete scalar.end;
          } else
            sep = [this.sourceToken];
          const map = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map) {
        const it = map.items[map.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map.indent)) {
                const prev = map.items[map.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep = it.sep;
                  sep.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs);
              } else {
                Object.assign(it, { key: fs, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs, sep: [] });
              else if (it.sep)
                this.stack.push(fs);
              else
                Object.assign(it, { key: fs, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep = fc.end.splice(1, fc.end.length);
            sep.push(this.sourceToken);
            const map = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports.Parser = Parser;
  }
});

// node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options) {
      const prettyErrors = options.prettyErrors !== false;
      const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse2(src, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument(src, options);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options));
    }
    function stringify(value, replacer, options) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
      }
      if (typeof options === "string")
        options = options.length;
      if (typeof options === "number") {
        const indent = Math.round(options);
        options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document.Document(value, _replacer, options).toString(options);
    }
    exports.parse = parse2;
    exports.parseAllDocuments = parseAllDocuments;
    exports.parseDocument = parseDocument;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit = require_visit();
    exports.Composer = composer.Composer;
    exports.Document = Document.Document;
    exports.Schema = Schema.Schema;
    exports.YAMLError = errors.YAMLError;
    exports.YAMLParseError = errors.YAMLParseError;
    exports.YAMLWarning = errors.YAMLWarning;
    exports.Alias = Alias.Alias;
    exports.isAlias = identity.isAlias;
    exports.isCollection = identity.isCollection;
    exports.isDocument = identity.isDocument;
    exports.isMap = identity.isMap;
    exports.isNode = identity.isNode;
    exports.isPair = identity.isPair;
    exports.isScalar = identity.isScalar;
    exports.isSeq = identity.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar.Scalar;
    exports.YAMLMap = YAMLMap.YAMLMap;
    exports.YAMLSeq = YAMLSeq.YAMLSeq;
    exports.CST = cst;
    exports.Lexer = lexer.Lexer;
    exports.LineCounter = lineCounter.LineCounter;
    exports.Parser = parser.Parser;
    exports.parse = publicApi.parse;
    exports.parseAllDocuments = publicApi.parseAllDocuments;
    exports.parseDocument = publicApi.parseDocument;
    exports.stringify = publicApi.stringify;
    exports.visit = visit.visit;
    exports.visitAsync = visit.visitAsync;
  }
});

// src/cards.js
import path2 from "node:path";
import { createHash } from "node:crypto";
import { readdir as readdir2, readFile as readFile2 } from "node:fs/promises";
function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)])
    );
  }
  return value;
}
function hashCard(card) {
  const authored = {
    schema: card.schema,
    id: card.id,
    type: card.type,
    tags: card.tags,
    prompt: card.prompt,
    reference_answer: card.reference_answer,
    rubric: card.rubric,
    source: card.source
  };
  return createHash("sha256").update(JSON.stringify(stable(authored))).digest("hex");
}
async function markdownFiles(directory) {
  const entries = await readdir2(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
      if (entry.name === ".srs" && path2.basename(directory) === "Learning")
        continue;
      files.push(...await markdownFiles(path2.join(directory, entry.name)));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(path2.join(directory, entry.name));
    }
  }
  return files.sort();
}
function extractCardBlocks(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let open2 = null;
  for (let index = 0; index < lines.length; index += 1) {
    const current = lines[index];
    if (open2) {
      const close = current.match(/^[ \t]*(`{3,}|~{3,})[ \t]*$/);
      if (close && close[1][0] === open2.marker[0] && close[1].length >= open2.marker.length) {
        if (open2.isCard)
          blocks.push({
            line: open2.line,
            body: open2.body.map(
              (bodyLine) => bodyLine.startsWith(open2.indent) ? bodyLine.slice(open2.indent.length) : bodyLine
            ).join("\n")
          });
        open2 = null;
      } else open2.body.push(current);
      continue;
    }
    const match = current.match(FENCE_OPEN);
    if (!match) continue;
    const [, indent, marker, info] = match;
    if (marker[0] === "`" && info.includes("`")) continue;
    open2 = {
      indent,
      marker,
      line: index + 1,
      isCard: info.trim().split(/\s+/)[0] === "learning-card",
      body: []
    };
  }
  if (open2?.isCard) blocks.push({ line: open2.line, body: null });
  return blocks;
}
function validateCard(raw, location) {
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { errors: [`${location}: card block must be a YAML object`] };
  }
  if (raw.schema !== 1) errors.push(`${location}: schema must be 1`);
  if (typeof raw.id !== "string" || !CARD_ID.test(raw.id))
    errors.push(`${location}: id must match ${CARD_ID}`);
  if (!CARD_TYPES.has(raw.type))
    errors.push(
      `${location}: type must be one of ${[...CARD_TYPES].join(", ")}`
    );
  if (typeof raw.prompt !== "string" || raw.prompt.trim().length < 3)
    errors.push(`${location}: prompt must contain at least 3 characters`);
  if (typeof raw.reference_answer !== "string" || raw.reference_answer.trim().length < 1)
    errors.push(`${location}: reference_answer is required`);
  if (!Array.isArray(raw.tags) || raw.tags.some((tag) => typeof tag !== "string" || !tag.trim()))
    errors.push(`${location}: tags must be an array of non-empty strings`);
  if (raw.rubric !== void 0 && (!Array.isArray(raw.rubric) || raw.rubric.some((item) => typeof item !== "string")))
    errors.push(`${location}: rubric must be an array of strings`);
  if (raw.source !== void 0 && (!Array.isArray(raw.source) || raw.source.some((item) => typeof item !== "string")))
    errors.push(`${location}: source must be an array of strings`);
  return { errors };
}
async function scanCards(root) {
  const files = await markdownFiles(root);
  const cards = [];
  const errors = [];
  for (const file of files) {
    const text = await readFile2(file, "utf8");
    for (const { line, body } of extractCardBlocks(text)) {
      const relativeFile = path2.relative(root, file);
      const location = `${relativeFile}:${line}`;
      if (body === null) {
        errors.push(`${location}: learning-card fence is never closed`);
        continue;
      }
      let raw;
      try {
        raw = import_yaml.default.parse(body);
      } catch (error) {
        errors.push(`${location}: invalid YAML: ${error.message}`);
        continue;
      }
      const result = validateCard(raw, location);
      errors.push(...result.errors);
      if (result.errors.length === 0) {
        const card = {
          schema: raw.schema,
          id: raw.id,
          type: raw.type,
          tags: [...new Set(raw.tags.map((tag) => tag.trim()))].sort(),
          prompt: raw.prompt.trim(),
          reference_answer: raw.reference_answer.trim(),
          rubric: raw.rubric ?? [],
          source: raw.source ?? [],
          file: relativeFile,
          line
        };
        card.contentHash = hashCard(card);
        cards.push(card);
      }
    }
  }
  const ids = /* @__PURE__ */ new Map();
  const prompts = /* @__PURE__ */ new Map();
  for (const card of cards) {
    if (ids.has(card.id))
      errors.push(
        `duplicate card id ${card.id}: ${ids.get(card.id)} and ${card.file}:${card.line}`
      );
    else ids.set(card.id, `${card.file}:${card.line}`);
    const normalizedPrompt = card.prompt.toLowerCase().replace(/\s+/g, " ");
    if (prompts.has(normalizedPrompt))
      errors.push(
        `duplicate prompt: ${prompts.get(normalizedPrompt)} and ${card.file}:${card.line}`
      );
    else prompts.set(normalizedPrompt, `${card.file}:${card.line}`);
  }
  return { cards: cards.sort((a, b) => a.id.localeCompare(b.id)), errors };
}
var import_yaml, SKIPPED_DIRECTORIES, CARD_ID, CARD_TYPES, FENCE_OPEN;
var init_cards = __esm({
  "src/cards.js"() {
    import_yaml = __toESM(require_dist(), 1);
    SKIPPED_DIRECTORIES = /* @__PURE__ */ new Set([
      ".git",
      ".idea",
      ".obsidian",
      ".trash",
      "node_modules",
      "write.lock"
    ]);
    CARD_ID = /^[a-z0-9][a-z0-9._-]{2,127}$/;
    CARD_TYPES = /* @__PURE__ */ new Set(["basic", "cloze", "free-recall", "exercise"]);
    FENCE_OPEN = /^([ \t]*)(`{3,}|~{3,})(.*)$/;
  }
});

// src/paths.js
import path3 from "node:path";
import { access } from "node:fs/promises";
async function exists(candidate) {
  try {
    await access(candidate);
    return true;
  } catch {
    return false;
  }
}
async function findVaultRoot(start = process.cwd()) {
  let current = path3.resolve(start);
  while (true) {
    for (const marker of VAULT_MARKERS)
      if (await exists(path3.join(current, marker))) return current;
    const parent = path3.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}
function learningPaths(root) {
  const learning = path3.join(root, "Learning");
  const store = path3.join(learning, ".srs");
  return {
    root,
    learning,
    store,
    config: path3.join(store, "config.json"),
    events: path3.join(store, "events"),
    cards: path3.join(store, "cards"),
    lock: path3.join(store, "write.lock")
  };
}
var VAULT_MARKERS;
var init_paths = __esm({
  "src/paths.js"() {
    VAULT_MARKERS = [
      path3.join("Learning", ".srs", "config.json"),
      ".obsidian",
      ".git"
    ];
  }
});

// node_modules/ts-fsrs/dist/schema-utils-DX7uVwiJ.mjs
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
function roundTo(num, decimals) {
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}
function isObject(value) {
  return typeof value === "object" && value !== null;
}
function isNumberArray(value) {
  if (!Array.isArray(value)) return false;
  for (const item of value) if (typeof item !== "number" || !Number.isFinite(item)) return false;
  return true;
}
var init_schema_utils_DX7uVwiJ = __esm({
  "node_modules/ts-fsrs/dist/schema-utils-DX7uVwiJ.mjs"() {
  }
});

// node_modules/@open-spaced-repetition/srs-kit/dist/esm/schema-CgTDED3c.js
function isObject2(value) {
  return !!value && !Array.isArray(value) && typeof value === "object";
}
function isFiniteNumber(value) {
  return Number.isFinite(value);
}
function isFunction(fn) {
  return typeof fn === "function";
}
function defineOwnDataField(target, key, value) {
  const record = target;
  if (key in target) {
    const existing = Object.getOwnPropertyDescriptor(target, key);
    if (existing && "value" in existing && existing.writable) {
      record[key] = value;
      return;
    }
  } else {
    const prototype = Object.getPrototypeOf(target);
    if (prototype === Object.prototype || prototype === null) {
      record[key] = value;
      return;
    }
  }
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}
function assignObjectFields(target, source) {
  const fields = source;
  for (const key in fields) if (Object.hasOwn(fields, key)) defineOwnDataField(target, key, fields[key]);
}
function assignEnumerableDataFields(target, ...sources) {
  for (const source of sources) {
    if (source == null) continue;
    const fields = Object(source);
    assignObjectFields(target, fields);
    for (const key of Object.getOwnPropertySymbols(fields)) {
      if (!Object.getOwnPropertyDescriptor(fields, key)?.enumerable) continue;
      defineOwnDataField(target, key, fields[key]);
    }
  }
  return target;
}
function isPromiseLike(value) {
  return "then" in value && typeof value.then === "function";
}
function validateSync(schema, input) {
  const result = schema["~standard"].validate(input);
  if (isPromiseLike(result)) {
    Promise.resolve(result).catch((error) => {
      console.error("Async Standard Schema validation rejected", error);
    });
    throw new TypeError("Async Standard Schema validation is not supported");
  }
  return result;
}
function defineSchema(validate2) {
  return {
    "~standard": {
      version: 1,
      vendor: "@open-spaced-repetition/srs-kit",
      validate: validate2
    },
    parse(input) {
      const result = validate2(input);
      if (result.issues) throw new SRSSchemaError(result.issues);
      return result.value;
    },
    safeParse(input) {
      const result = validate2(input);
      if (result.issues) return {
        success: false,
        issues: result.issues
      };
      return {
        success: true,
        data: result.value
      };
    }
  };
}
function parse(schema, input) {
  const result = validateSync(schema, input);
  if (result.issues) throw new SRSSchemaError(result.issues);
  return result.value;
}
function isValidDate(value) {
  return value instanceof Date && value.getTime() !== 0 && Number.isFinite(value.getTime());
}
function createLazyIterable(keys, getValue) {
  return {
    map(callback) {
      return Array.from(this, (value) => callback(value));
    },
    [Symbol.iterator]() {
      let index = 0;
      const iterator = {
        next() {
          if (index >= keys.length) return {
            value: void 0,
            done: true
          };
          return {
            value: getValue(keys[index++]),
            done: false
          };
        },
        [Symbol.iterator]() {
          return iterator;
        }
      };
      return iterator;
    }
  };
}
function runMiddlewares(handlers, context, terminal) {
  if (handlers.length === 0) {
    terminal(context);
    return;
  }
  let index = -1;
  const dispatch = (nextIndex) => {
    if (nextIndex <= index) throw new Error("Middleware next() called multiple times");
    index = nextIndex;
    if (nextIndex >= handlers.length) {
      terminal(context);
      return;
    }
    const handler = handlers[nextIndex];
    if (!handler) {
      dispatch(nextIndex + 1);
      return;
    }
    handler(context, () => dispatch(nextIndex + 1));
  };
  dispatch(0);
}
var emptyRecordPrototype, SRSSchemaError, emptyObjectSchema, numberSchema, dateSchema, desiredRetentionSchema, elapsedDaysSchema, scheduledDaysSchema, fractionalDaysConfigSchema;
var init_schema_CgTDED3c = __esm({
  "node_modules/@open-spaced-repetition/srs-kit/dist/esm/schema-CgTDED3c.js"() {
    emptyRecordPrototype = Object.freeze(/* @__PURE__ */ Object.create(null));
    SRSSchemaError = class SRSSchemaError2 extends Error {
      issues;
      constructor(issues) {
        super(issues.map((issue) => issue.message).join("\n"));
        this.name = "SRSSchemaError";
        this.issues = issues;
        Error?.captureStackTrace?.(this, SRSSchemaError2);
      }
    };
    emptyObjectSchema = defineSchema((value) => {
      if (!isObject2(value) || Object.keys(value).length > 0) return { issues: [{ message: "Expected empty object" }] };
      return { value: {} };
    });
    numberSchema = defineSchema((value) => isFiniteNumber(value) ? { value } : { issues: [{ message: "Expected finite number" }] });
    dateSchema = defineSchema((value) => isValidDate(value) ? { value } : { issues: [{ message: "Expected valid Date" }] });
    desiredRetentionSchema = defineSchema((value) => isFiniteNumber(value) && value > 0 && value < 1 ? { value } : { issues: [{ message: "desiredRetention must be finite and in (0, 1)" }] });
    elapsedDaysSchema = defineSchema((value) => isFiniteNumber(value) && value >= 0 ? { value } : { issues: [{ message: "elapsedDays must be finite and non-negative" }] });
    scheduledDaysSchema = defineSchema((value) => isFiniteNumber(value) && value >= 0 ? { value } : { issues: [{ message: "scheduledDays must be finite and non-negative" }] });
    fractionalDaysConfigSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected fractional days config" }] };
      const fractionalDays = value.fractionalDays === void 0 ? false : value.fractionalDays;
      if (typeof fractionalDays !== "boolean") return { issues: [{ message: "Expected fractionalDays to be a boolean" }] };
      return { value: { fractionalDays } };
    });
  }
});

// node_modules/@open-spaced-repetition/srs-kit/dist/esm/define-chrono-DVqT65EB.js
function defineChronoTimeNormalizer(validate2) {
  return defineSchema(validate2);
}
function resolveChronoTimeNormalizer(normalize) {
  if (typeof normalize === "function") return defineChronoTimeNormalizer(normalize);
  return normalize;
}
function defineChrono(definition) {
  return {
    schema: {
      time: definition.schema.time,
      ...definition.schema.config ? { config: definition.schema.config } : {},
      ...definition.schema.card ? { card: definition.schema.card } : {},
      ...definition.schema.revlog ? { revlog: definition.schema.revlog } : {}
    },
    normalize: resolveChronoTimeNormalizer(definition.normalize),
    defaultValue: definition.defaultValue ?? {},
    create: definition.create
  };
}
var init_define_chrono_DVqT65EB = __esm({
  "node_modules/@open-spaced-repetition/srs-kit/dist/esm/define-chrono-DVqT65EB.js"() {
    init_schema_CgTDED3c();
  }
});

// node_modules/@open-spaced-repetition/srs-kit/dist/esm/state-B8lS4k1a.js
var Rating, ratings, grades, ratingSchema, gradeSchema, State, states, stateSchema;
var init_state_B8lS4k1a = __esm({
  "node_modules/@open-spaced-repetition/srs-kit/dist/esm/state-B8lS4k1a.js"() {
    init_schema_CgTDED3c();
    Rating = Object.freeze({
      Manual: 0,
      Again: 1,
      Hard: 2,
      Good: 3,
      Easy: 4
    });
    ratings = Object.freeze([
      Rating.Manual,
      Rating.Again,
      Rating.Hard,
      Rating.Good,
      Rating.Easy
    ]);
    grades = Object.freeze([
      Rating.Again,
      Rating.Hard,
      Rating.Good,
      Rating.Easy
    ]);
    ratingSchema = defineSchema((value) => value === Rating.Manual || value === Rating.Again || value === Rating.Hard || value === Rating.Good || value === Rating.Easy ? { value } : { issues: [{ message: "Expected rating" }] });
    gradeSchema = defineSchema((value) => value === Rating.Again || value === Rating.Hard || value === Rating.Good || value === Rating.Easy ? { value } : { issues: [{ message: "Expected grade" }] });
    State = Object.freeze({
      New: 0,
      Learning: 1,
      Review: 2,
      Relearning: 3
    });
    states = Object.freeze([
      State.New,
      State.Learning,
      State.Review,
      State.Relearning
    ]);
    stateSchema = defineSchema((value) => value === State.New || value === State.Learning || value === State.Review || value === State.Relearning ? { value } : { issues: [{ message: "Expected state" }] });
  }
});

// node_modules/@open-spaced-repetition/srs-kit/dist/esm/middleware-CkL5v5zL.js
function defineMiddleware(definition) {
  return definition;
}
var statsConfigSchema, statsFieldsSchema, schedulerStatsMiddleware;
var init_middleware_CkL5v5zL = __esm({
  "node_modules/@open-spaced-repetition/srs-kit/dist/esm/middleware-CkL5v5zL.js"() {
    init_schema_CgTDED3c();
    init_state_B8lS4k1a();
    statsConfigSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected stats config object" }] };
      const { clearStatsOnForget } = value;
      if (clearStatsOnForget === void 0) return { value: { clearStatsOnForget: true } };
      if (typeof clearStatsOnForget !== "boolean") return { issues: [{ message: "Expected boolean clearStatsOnForget" }] };
      return { value: { clearStatsOnForget } };
    });
    statsFieldsSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected stats object" }] };
      const { reps, lapses } = value;
      if (typeof reps !== "number" || !Number.isSafeInteger(reps) || reps < 0) return { issues: [{ message: "Expected non-negative integer reps" }] };
      if (typeof lapses !== "number" || !Number.isSafeInteger(lapses) || lapses < 0) return { issues: [{ message: "Expected non-negative integer lapses" }] };
      return { value: {
        reps,
        lapses
      } };
    });
    schedulerStatsMiddleware = defineMiddleware({
      name: Symbol("srs-kit.stats"),
      schema: {
        config: statsConfigSchema,
        card: statsFieldsSchema
      },
      defaultValue: { card(ctx) {
        if (ctx.operation === "forget" && ctx.config.clearStatsOnForget === false) {
          const card = ctx.input;
          return {
            reps: card.reps,
            lapses: card.lapses
          };
        }
        return {
          reps: 0,
          lapses: 0
        };
      } },
      handlers: {
        review(ctx, next2) {
          next2();
          const card = ctx.input.card;
          const previousState = card.state;
          const previousLapses = card.lapses;
          const isLapse = ctx.input.grade === Rating.Again && previousState === State.Review;
          ctx.result.card.reps = card.reps + 1;
          ctx.result.card.lapses = isLapse ? previousLapses + 1 : previousLapses;
        },
        rollback(ctx, next2) {
          next2();
          const card = ctx.input.card;
          const revlog = ctx.input.revlog;
          const isLapse = revlog.rating === Rating.Again && revlog.state === State.Review;
          ctx.result.card.reps = Math.max(0, card.reps - 1);
          ctx.result.card.lapses = Math.max(0, card.lapses - (isLapse ? 1 : 0));
        }
      }
    });
  }
});

// node_modules/@open-spaced-repetition/srs-kit/dist/esm/model/index.js
function defineModel(definition) {
  return definition;
}
var init_model = __esm({
  "node_modules/@open-spaced-repetition/srs-kit/dist/esm/model/index.js"() {
  }
});

// node_modules/@open-spaced-repetition/srs-kit/dist/esm/status-Bx46bpYh.js
var scheduleStatuses, scheduleStatusSchema;
var init_status_Bx46bpYh = __esm({
  "node_modules/@open-spaced-repetition/srs-kit/dist/esm/status-Bx46bpYh.js"() {
    init_schema_CgTDED3c();
    scheduleStatuses = Object.freeze([
      "new",
      "learning",
      "review"
    ]);
    scheduleStatusSchema = defineSchema((value) => value === "new" || value === "learning" || value === "review" ? { value } : { issues: [{ message: "Expected schedule status" }] });
  }
});

// node_modules/@open-spaced-repetition/srs-kit/dist/esm/scheduler-BnkL-8NY.js
function getAttachedValue(target, key) {
  return target[key];
}
function rememberAttachedValue(target, key, value) {
  Object.defineProperty(target, key, {
    value,
    writable: false,
    enumerable: false,
    configurable: false
  });
  return target;
}
function createSchedulerSchema(ctx) {
  const { model, chrono, middlewares } = ctx;
  const modelConfigSchema = model.schema.config;
  const chronoSchema = chrono.schema;
  const chronoConfigSchema = chronoSchema.config;
  const chronoCardSchema = chronoSchema.card;
  const chronoRevlogSchema = chronoSchema.revlog;
  const middlewareConfigSchemas = [];
  const middlewareCardInitInputSchemas = [];
  const middlewareCardSchemas = [];
  const middlewareRevlogSchemas = [];
  for (const middleware of middlewares) {
    const schema = middleware.schema;
    if (!schema) continue;
    if (schema.config) middlewareConfigSchemas.push(schema.config);
    if (schema.cardInitInput) middlewareCardInitInputSchemas.push(schema.cardInitInput);
    if (schema.card) middlewareCardSchemas.push(schema.card);
    if (schema.revlog) middlewareRevlogSchemas.push(schema.revlog);
  }
  const scheduleStatusSchema2 = defineSchema((value) => {
    if (typeof value !== "string") return { issues: [{ message: "Expected scheduleStatus string" }] };
    let isKnownStatus = scheduleStatuses.includes(value);
    for (const middleware of middlewares) {
      if (isKnownStatus) break;
      isKnownStatus = middleware.scheduleStatus?.includes(value) === true;
    }
    if (!isKnownStatus) return { issues: [{ message: "Expected known scheduleStatus" }] };
    return { value };
  });
  const parseCoreFields = (fields, options) => {
    const scheduleStatus = validateSync(scheduleStatusSchema2, fields.scheduleStatus);
    if (scheduleStatus.issues) return scheduleStatus;
    const state = validateSync(stateSchema, fields.state);
    if (state.issues) return state;
    if (!options?.rating) return { value: {
      state: state.value,
      scheduleStatus: scheduleStatus.value
    } };
    const rating = validateSync(gradeSchema, fields.rating);
    if (rating.issues) return rating;
    return { value: {
      state: state.value,
      scheduleStatus: scheduleStatus.value,
      rating: rating.value
    } };
  };
  return {
    config: defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected scheduler config object" }] };
      const modelResult = validateSync(modelConfigSchema, value);
      if (modelResult.issues) return modelResult;
      const result = {};
      assignObjectFields(result, modelResult.value);
      if (chronoConfigSchema) {
        const chronoResult = validateSync(chronoConfigSchema, value);
        if (chronoResult.issues) return chronoResult;
        assignObjectFields(result, chronoResult.value);
      }
      for (const schema of middlewareConfigSchemas) {
        const middlewareResult = validateSync(schema, value);
        if (middlewareResult.issues) return middlewareResult;
        assignObjectFields(result, middlewareResult.value);
      }
      return { value: rememberAttachedValue(result, parsedModelConfigSymbol, modelResult.value) };
    }),
    cardInitInput: defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected card init input object" }] };
      const { now: now2, ...middlewareValue } = value;
      let firstMiddlewareFields;
      let combinedFields;
      for (const schema of middlewareCardInitInputSchemas) {
        const middlewareResult = validateSync(schema, middlewareValue);
        if (middlewareResult.issues) return middlewareResult;
        const fields = middlewareResult.value;
        if (firstMiddlewareFields === void 0) {
          firstMiddlewareFields = fields;
          continue;
        }
        combinedFields ??= { ...firstMiddlewareFields };
        assignObjectFields(combinedFields, fields);
      }
      return { value: {
        input: combinedFields ?? firstMiddlewareFields ?? {},
        now: now2
      } };
    }),
    card: defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected card object" }] };
      const modelResult = validateSync(model.schema.memoryState, value);
      if (modelResult.issues) return modelResult;
      const memoryState = modelResult.value;
      const card = { ...memoryState };
      if (chronoCardSchema) {
        const chronoCard = validateSync(chronoCardSchema, value);
        if (chronoCard.issues) return chronoCard;
        assignEnumerableDataFields(card, chronoCard.value);
      }
      const coreFields = parseCoreFields(value);
      if (coreFields.issues) return coreFields;
      card.state = coreFields.value.state;
      card.scheduleStatus = coreFields.value.scheduleStatus;
      for (const schema of middlewareCardSchemas) {
        const middlewareCard = validateSync(schema, value);
        if (middlewareCard.issues) return middlewareCard;
        assignEnumerableDataFields(card, middlewareCard.value);
      }
      return { value: rememberAttachedValue(card, parsedCardMemoryStateSymbol, memoryState) };
    }),
    revlog: defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected revlog object" }] };
      const modelResult = validateSync(model.schema.memoryState, value);
      if (modelResult.issues) return modelResult;
      const result = modelResult.value;
      if (chronoRevlogSchema) {
        const chronoRevlog = validateSync(chronoRevlogSchema, value);
        if (chronoRevlog.issues) return chronoRevlog;
        assignEnumerableDataFields(result, chronoRevlog.value);
      }
      const coreFields = parseCoreFields(value, { rating: true });
      if (coreFields.issues) return coreFields;
      result.scheduleStatus = coreFields.value.scheduleStatus;
      result.rating = coreFields.value.rating;
      result.state = coreFields.value.state;
      for (const schema of middlewareRevlogSchemas) {
        const middlewareRevlog = validateSync(schema, value);
        if (middlewareRevlog.issues) return middlewareRevlog;
        assignEnumerableDataFields(result, middlewareRevlog.value);
      }
      return { value: result };
    }),
    scheduleStatus: scheduleStatusSchema2
  };
}
function resolveChronoDefault(value) {
  return isFunction(value) ? value : void 0;
}
function createSchedulerDefaultValue(ctx) {
  const { model, chrono, middlewares } = ctx;
  const chronoCardDefault = resolveChronoDefault(chrono.defaultValue?.card);
  const cardDefaults = middlewares.map((middleware) => middleware.defaultValue?.card).filter(isFunction);
  return { newCard(defaultValue, time) {
    const { config } = defaultValue;
    const card = Object.assign(Object.create(emptyRecordPrototype), model.defaultValue.memoryState({ config }));
    card.state = State.New;
    card.scheduleStatus = "new";
    if (chronoCardDefault) Object.assign(card, chronoCardDefault({
      config,
      time,
      previous: null
    }));
    for (const getDefaults of cardDefaults) Object.assign(card, getDefaults(defaultValue));
    return Object.setPrototypeOf(card, Object.prototype);
  } };
}
function flattenMiddlewares(node) {
  if (!node) return emptyMiddlewares;
  const middlewares = new Array(node.length);
  let index = node.length;
  for (let current = node; current; current = current.parent) middlewares[--index] = current.middleware;
  return middlewares;
}
function defineScheduler(definition) {
  const { model, chrono } = definition;
  function build(node) {
    let middlewares;
    let defaultValue;
    let schedulerSchema;
    let initialized = false;
    const getMiddlewares = () => {
      middlewares ??= flattenMiddlewares(node);
      return middlewares;
    };
    const scheduler = {
      name: model.name,
      modelDef: model,
      chronoDef: chrono,
      get defaultValue() {
        defaultValue ??= createSchedulerDefaultValue({
          model,
          chrono,
          middlewares: getMiddlewares()
        });
        return defaultValue;
      },
      get schema() {
        schedulerSchema ??= createSchedulerSchema({
          model,
          chrono,
          middlewares: getMiddlewares()
        });
        return schedulerSchema;
      },
      create(ctx) {
        if (!initialized) {
          schedulerSchema = scheduler.schema;
          defaultValue = scheduler.defaultValue;
          initialized = true;
        }
        return new BaseScheduler({
          model,
          chrono,
          schema: schedulerSchema,
          defaultValue,
          middlewares,
          config: ctx.config
        });
      },
      use(...added) {
        if (added.length === 0) return scheduler;
        let child = node;
        let length = node?.length ?? 0;
        for (const middleware of added) child = {
          parent: child,
          middleware,
          length: ++length
        };
        return build(child);
      }
    };
    return scheduler;
  }
  return build();
}
var parsedModelConfigSymbol, parsedCardMemoryStateSymbol, DEFAULT_DESIRED_RETENTION, FORWARD_PREPARE_OPTIONS, ReviewInput, BaseScheduler, emptyMiddlewares;
var init_scheduler_BnkL_8NY = __esm({
  "node_modules/@open-spaced-repetition/srs-kit/dist/esm/scheduler-BnkL-8NY.js"() {
    init_schema_CgTDED3c();
    init_state_B8lS4k1a();
    init_status_Bx46bpYh();
    parsedModelConfigSymbol = Symbol("parsedModelConfig");
    parsedCardMemoryStateSymbol = Symbol("parsedCardMemoryState");
    DEFAULT_DESIRED_RETENTION = 0.9;
    FORWARD_PREPARE_OPTIONS = { freezeCard: false };
    ReviewInput = class {
      input;
      constructor(input) {
        this.input = input;
      }
      get card() {
        return this.input.card;
      }
      set card(_value) {
        throw new Error("Review input card cannot be changed");
      }
      get grade() {
        return this.input.grade;
      }
      set grade(_value) {
        throw new Error("Review input grade cannot be changed");
      }
      get now() {
        return this.input.now;
      }
      set now(_value) {
        throw new Error("Review input now cannot be changed");
      }
    };
    BaseScheduler = class {
      config;
      model;
      chrono;
      schedulerDefinition;
      defaultValue;
      schema;
      nextIntervalHandlers;
      reviewHandlers;
      reviewIntervalHandlers;
      rollbackHandlers;
      constructor(ctx) {
        const { model, chrono, schema, defaultValue, middlewares = [] } = ctx;
        this.schedulerDefinition = Object.freeze({
          model,
          chrono
        });
        this.schema = schema;
        this.defaultValue = defaultValue;
        const config = parse(schema.config, ctx.config);
        this.config = config;
        this.model = model.create({
          config: getAttachedValue(config, parsedModelConfigSymbol),
          bypass: true
        });
        this.chrono = Reflect.apply(chrono.create, chrono, [{ config }]);
        this.nextIntervalHandlers = middlewares.map((middleware) => middleware.handlers?.nextInterval);
        this.reviewHandlers = middlewares.map((middleware) => middleware.handlers?.review);
        this.reviewIntervalHandlers = this.reviewHandlers.flatMap((handler, index) => [handler, this.nextIntervalHandlers[index]]);
        this.rollbackHandlers = middlewares.map((middleware) => middleware.handlers?.rollback);
      }
      get definition() {
        return this.schedulerDefinition;
      }
      createNewCard = (options) => {
        const { now: now2, input } = parse(this.schema.cardInitInput, options === void 0 ? {} : options);
        return this.defaultValue.newCard({
          operation: "newCard",
          config: this.config,
          input
        }, this.parseNow(now2));
      };
      newCard = this.createNewCard;
      /**
      * Replays a review history and returns the card and revlog produced by each
      * review.
      *
      * The history is consumed as given: it must already be sorted by review time
      * and must not contain manual ratings.
      */
      forward = (input) => {
        const { history: history2 } = input;
        if (history2.length === 0) return [];
        const results = new Array(history2.length);
        const initialCard = input.initialCard == null ? this.createNewCard({ now: history2[0].reviewTime }) : input.initialCard;
        let card = parse(this.schema.card, initialCard);
        for (let index = 0; index < history2.length; index++) {
          const review2 = history2[index];
          const now2 = review2.reviewTime;
          const prepared = this.prepareParsedReview(card, now2, FORWARD_PREPARE_OPTIONS);
          const result = this.parseReviewResult(this.runReview(prepared, review2.rating, now2));
          results[index] = result;
          card = result.card;
        }
        return results;
      };
      forget = (input) => {
        const card = parse(this.schema.card, input.card);
        const now2 = this.parseNow(input.now);
        return this.defaultValue.newCard({
          operation: "forget",
          config: this.config,
          input: card
        }, now2);
      };
      nextInterval = (memoryState, desiredRetention, context) => {
        const grade = parse(gradeSchema, context.grade);
        const elapsedDays = parse(elapsedDaysSchema, context.elapsedDays);
        const retention = parse(desiredRetentionSchema, desiredRetention);
        const card = Object.freeze(parse(this.schema.card, context.card));
        const _memoryState = getAttachedValue(card, parsedCardMemoryStateSymbol);
        if (!_memoryState) throw new Error("Parsed scheduler card is missing model memory state");
        const nextMemoryState = parse(this.schedulerDefinition.model.schema.memoryState, memoryState);
        const candidate = this.createCandidate(_memoryState, elapsedDays, void 0, [grade, nextMemoryState], retention);
        const ctx = {
          instance: this,
          config: this.config,
          input: Object.freeze({
            card,
            grade,
            desiredRetention: retention
          }),
          elapsedDays,
          scheduledDays: void 0,
          candidate
        };
        runMiddlewares(this.nextIntervalHandlers, ctx, (ctx2) => {
          const memoryState2 = ctx2.candidate.step(ctx2.input.grade);
          ctx2.scheduledDays ??= ctx2.candidate.nextInterval(memoryState2, parse(desiredRetentionSchema, ctx2.candidate.desiredRetention[ctx2.input.grade]));
        });
        return parse(scheduledDaysSchema, ctx.scheduledDays);
      };
      review = (input) => {
        const { card: inputCard, grade: inputGrade } = input;
        const grade = parse(gradeSchema, inputGrade);
        const now2 = this.parseNow(input.now);
        const prepared = this.prepareReview(inputCard, now2);
        return this.parseReviewResult(this.runReview(prepared, grade, now2));
      };
      preview = (input) => {
        const inputCard = input.card;
        const now2 = this.parseNow(input.now);
        const prepared = this.prepareReview(inputCard, now2);
        return createLazyIterable(grades, (grade) => {
          const { card, revlog } = this.parseReviewResult(this.runReview(prepared, grade, now2));
          return {
            grade,
            card,
            revlog
          };
        });
      };
      rollback = (input) => {
        const { card: inputCard, revlog: inputRevlog } = input;
        const revlog = parse(this.schema.revlog, inputRevlog);
        const card = parse(this.schema.card, inputCard);
        const ctx = {
          instance: this,
          config: this.config,
          input: {
            card: Object.freeze(card),
            revlog: Object.freeze(revlog)
          },
          result: { card: {} }
        };
        runMiddlewares(this.rollbackHandlers, ctx, (ctx2) => this.finalizeRollback(ctx2));
        this.applyRollbackChronoDefaults(ctx.result, revlog);
        return parse(this.schema.card, ctx.result.card);
      };
      prepareReview(inputCard, now2) {
        const parsedCard = parse(this.schema.card, inputCard);
        return this.prepareParsedReview(parsedCard, now2);
      }
      prepareParsedReview(parsedCard, now2, { freezeCard = true } = {}) {
        const memoryState = getAttachedValue(parsedCard, parsedCardMemoryStateSymbol);
        if (!memoryState) throw new Error("Parsed scheduler card is missing model memory state");
        const card = freezeCard ? Object.freeze(parsedCard) : parsedCard;
        const time = parse(this.schedulerDefinition.chrono.normalize, {
          card,
          time: now2
        });
        const _elapsedDays = card.state === State.New ? 0 : this.chrono.difference(time.previous ?? time.current, now2);
        const elapsedDays = elapsedDaysSchema.parse(_elapsedDays);
        const retrievability = this.model.forgettingCurve(memoryState, elapsedDays);
        return {
          card,
          time,
          elapsedDays,
          memoryState,
          retrievability,
          candidate: this.createCandidate(memoryState, elapsedDays, retrievability)
        };
      }
      createCandidate(memoryState, elapsedDays, retrievability, initial, desiredRetention = DEFAULT_DESIRED_RETENTION) {
        const memoryStateByGrade = new Map(initial ? [initial] : void 0);
        const gradeByMemoryState = /* @__PURE__ */ new Map();
        const step = (grade) => {
          let nextMemoryState = memoryStateByGrade.get(grade);
          if (nextMemoryState === void 0) {
            retrievability ??= this.model.forgettingCurve(memoryState, elapsedDays);
            nextMemoryState = this.model.step({
              memoryState,
              rating: grade,
              elapsedDays,
              retrievability
            });
            memoryStateByGrade.set(grade, nextMemoryState);
          }
          gradeByMemoryState.set(nextMemoryState, grade);
          return nextMemoryState;
        };
        const findGrade = (nextMemoryState) => gradeByMemoryState.get(nextMemoryState);
        const intervalCache = /* @__PURE__ */ new Map();
        const nextInterval = (nextMemoryState, desiredRetention2) => {
          let inner = intervalCache.get(nextMemoryState);
          if (inner) {
            const cached = inner.get(desiredRetention2);
            if (cached !== void 0) return cached;
          } else {
            inner = /* @__PURE__ */ new Map();
            intervalCache.set(nextMemoryState, inner);
          }
          const value = this.model.nextInterval(nextMemoryState, desiredRetention2);
          inner.set(desiredRetention2, value);
          return value;
        };
        return {
          desiredRetention: {
            [Rating.Again]: desiredRetention,
            [Rating.Hard]: desiredRetention,
            [Rating.Good]: desiredRetention,
            [Rating.Easy]: desiredRetention
          },
          step,
          findGrade,
          nextInterval
        };
      }
      runReview(prepared, grade, now2) {
        const ctx = {
          instance: this,
          config: this.config,
          input: new ReviewInput({
            card: prepared.card,
            grade,
            now: now2
          }),
          elapsedDays: prepared.elapsedDays,
          retrievability: prepared.retrievability,
          scheduledDays: void 0,
          candidate: prepared.candidate,
          result: {
            card: {},
            revlog: {}
          }
        };
        runMiddlewares(this.reviewIntervalHandlers, ctx, (ctx2) => {
          const memoryState = ctx2.candidate.step(ctx2.input.grade);
          ctx2.scheduledDays ??= ctx2.candidate.nextInterval(memoryState, parse(desiredRetentionSchema, ctx2.candidate.desiredRetention[ctx2.input.grade]));
          this.finalizeReview(prepared, ctx2, memoryState);
        });
        this.applyReviewChronoDefaults(prepared, ctx);
        return ctx.result;
      }
      parseReviewResult(result) {
        return {
          card: parse(this.schema.card, result.card),
          revlog: parse(this.schema.revlog, result.revlog)
        };
      }
      finalizeReview(prepared, ctx, newMemoryState) {
        const { memoryState } = prepared;
        const { grade } = ctx.input;
        const result = ctx.result;
        assignEnumerableDataFields(result.card, newMemoryState, {
          state: State.Review,
          scheduleStatus: "review"
        });
        assignEnumerableDataFields(result.revlog, memoryState, {
          rating: grade,
          state: prepared.card.state,
          scheduleStatus: prepared.card.scheduleStatus
        });
        return result;
      }
      finalizeRollback(ctx) {
        const result = ctx.result;
        const revlog = ctx.input.revlog;
        assignEnumerableDataFields(result.card, parse(this.schedulerDefinition.model.schema.memoryState, revlog));
        result.card.state = revlog.state;
        result.card.scheduleStatus = revlog.scheduleStatus;
        return result.card;
      }
      applyReviewChronoDefaults(prepared, ctx) {
        const { result, scheduledDays, input: { now: now2 } } = ctx;
        if (scheduledDays === void 0) throw new Error("Expected scheduledDays after review middleware");
        const chronoCardDefault = this.schedulerDefinition.chrono.defaultValue?.card;
        if (chronoCardDefault) assignEnumerableDataFields(result.card, chronoCardDefault({
          config: this.config,
          time: this.chrono.add(now2, scheduledDays),
          previous: now2
        }));
        const chronoRevlogDefault = this.schedulerDefinition.chrono.defaultValue?.revlog;
        if (chronoRevlogDefault) assignEnumerableDataFields(result.revlog, chronoRevlogDefault({
          config: this.config,
          time: prepared.time.current,
          previous: {
            previous: prepared.time.previous,
            current: now2
          }
        }));
      }
      applyRollbackChronoDefaults(result, revlog) {
        if (!this.schedulerDefinition.chrono.schema.card) return;
        const normalizedTime = parse(this.schedulerDefinition.chrono.normalize, { revlog });
        const isNew = revlog.state === State.New;
        const cardFields = this.schedulerDefinition.chrono.defaultValue?.card?.({
          config: this.config,
          previous: isNew ? null : normalizedTime.previous,
          time: normalizedTime.current
        });
        if (cardFields) assignEnumerableDataFields(result.card, cardFields);
      }
      parseNow(now2) {
        return now2 === void 0 ? this.chrono.now() : parse(this.schedulerDefinition.chrono.schema.time, now2);
      }
    };
    emptyMiddlewares = [];
  }
});

// node_modules/@open-spaced-repetition/srs-kit/dist/esm/index.js
var init_esm = __esm({
  "node_modules/@open-spaced-repetition/srs-kit/dist/esm/index.js"() {
    init_schema_CgTDED3c();
    init_middleware_CkL5v5zL();
    init_state_B8lS4k1a();
    init_model();
    init_scheduler_BnkL_8NY();
  }
});

// node_modules/ts-fsrs/dist/schema-D7q2J7dh.mjs
var FSRSMemoryStateSchema;
var init_schema_D7q2J7dh = __esm({
  "node_modules/ts-fsrs/dist/schema-D7q2J7dh.mjs"() {
    init_schema_utils_DX7uVwiJ();
    init_esm();
    FSRSMemoryStateSchema = defineSchema((value) => {
      if (isObject(value) && isFiniteNumber(value.stability) && isFiniteNumber(value.difficulty)) return { value: {
        stability: value.stability,
        difficulty: value.difficulty
      } };
      return { issues: [{ message: "Expected FSRS memory state" }] };
    });
  }
});

// node_modules/ts-fsrs/dist/error.mjs
var FSRSError, FSRSValidationError;
var init_error = __esm({
  "node_modules/ts-fsrs/dist/error.mjs"() {
    FSRSError = class FSRSError2 extends Error {
      constructor(message = "FSRS Error") {
        super(message);
        this.name = "FSRSError";
        Error.captureStackTrace?.(this, FSRSError2);
      }
    };
    FSRSValidationError = class FSRSValidationError2 extends FSRSError {
      constructor(message) {
        super(message);
        this.name = "FSRSValidationError";
        Error.captureStackTrace?.(this, FSRSValidationError2);
      }
    };
  }
});

// node_modules/ts-fsrs/dist/middlewares-DSIyRr_E.mjs
function getFuzzRange(interval, elapsedDays, maximumInterval, fuzzRanges = FUZZ_RANGES) {
  let delta = 1;
  for (const range of fuzzRanges) delta += range.factor * Math.max(Math.min(interval, range.end) - range.start, 0);
  const cappedInterval = Math.min(interval, maximumInterval);
  let minInterval = Math.max(2, Math.round(cappedInterval - delta));
  const maxInterval = Math.min(Math.round(cappedInterval + delta), maximumInterval);
  if (cappedInterval > elapsedDays) minInterval = Math.max(minInterval, elapsedDays + 1);
  minInterval = Math.min(minInterval, maxInterval);
  return {
    minInterval,
    maxInterval
  };
}
function fnv1a32(str) {
  let hash = 2166136261;
  for (let index = 0; index < str.length; index += 1) {
    hash ^= str.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    let t = a += 1831565813;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function isStepUnit(value) {
  if (typeof value !== "string") return false;
  try {
    const minutes = ConvertStepUnitToMinutes(value);
    return Number.isFinite(minutes * 9e4);
  } catch {
    return false;
  }
}
function isStepList(value) {
  if (!Array.isArray(value) || Object.getOwnPropertyNames(value).length - 1 < value.length) return false;
  for (let index = 0; index < value.length; index++) if (!Object.hasOwn(value, index) || !isStepUnit(value[index])) return false;
  return true;
}
function calculateScheduleDay(candidates, maximumInterval) {
  let scheduledDay;
  let subDay = candidates[0];
  for (let index = 0; index < candidates.length; index++) {
    const interval = candidates[index];
    if (interval >= 1) scheduledDay = Math.min(scheduledDay === void 0 ? interval : Math.max(interval, scheduledDay + 1), maximumInterval);
    else if (scheduledDay === void 0 && index > 0) {
      const raised = Math.max(interval, subDay);
      subDay = subDay > 0 && toSeconds(interval) >= toSeconds(candidates[index - 1]) && toSeconds(raised) === toSeconds(subDay) ? subDay + 1 / SECONDS_PER_DAY : raised;
    }
  }
  return scheduledDay ?? subDay;
}
function evaluateCostAdrRetention(policy, memoryState, costWeight) {
  const { bounds, coefficients } = policy;
  const stability = clamp(memoryState.stability, bounds.sMin, bounds.sMax);
  const difficulty = clamp(memoryState.difficulty, bounds.dMin, bounds.dMax);
  const logMin = Math.log(bounds.sMin);
  const xs = clamp((Math.log(stability) - logMin) / (Math.log(bounds.sMax) - logMin), 0, 1);
  const xd = clamp((difficulty - bounds.dMin) / (bounds.dMax - bounds.dMin), 0, 1);
  const weight = clamp(costWeight, policy.costWeightMin, policy.costWeightMax);
  const logWeightMin = Math.log1p(policy.costWeightMin);
  const z = clamp((Math.log1p(weight) - logWeightMin) / (Math.log1p(policy.costWeightMax) - logWeightMin), 0, 1);
  const features = [
    1,
    xs,
    xd,
    xs * xd,
    xs * xs
  ];
  const dot = (offset) => features.reduce((sum, feature, index) => sum + coefficients[offset + index] * feature, 0);
  const value = dot(0) - softplus(dot(5)) * z - softplus(dot(10)) * z * z;
  const exp = Math.exp(-Math.abs(value));
  const sigmoid = value >= 0 ? 1 / (1 + exp) : exp / (1 + exp);
  return clamp(policy.retentionMin + (policy.retentionMax - policy.retentionMin) * sigmoid, policy.retentionMin, policy.retentionMax);
}
function softplus(value) {
  if (value > 20) return value;
  if (value < -20) return Math.exp(value);
  return Math.log1p(Math.exp(value));
}
function createCardId() {
  const crypto = globalThis.crypto;
  if (typeof crypto?.randomUUID === "function") return crypto.randomUUID();
  const bytes = /* @__PURE__ */ new Uint8Array(16);
  if (typeof crypto?.getRandomValues === "function") crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = bytes[6] & 15 | 64;
  bytes[8] = bytes[8] & 63 | 128;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function parseCardId(value) {
  if (typeof value === "string" && value.length > 0) return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
}
function createSchedulerFuzzingMiddleware(options = {}) {
  const { fuzzingRange = FUZZ_RANGES, rng = fnv1aMulberry32Rng } = options;
  function decorateInterval(ctx, reps) {
    if (!ctx.config.enableFuzz) return;
    const card = ctx.input.card;
    const candidate = ctx.candidate;
    if (!candidate[fuzzingDecoratorSymbol]) {
      const nextInterval = candidate.nextInterval;
      const seed = `${card.cardId}${reps}`;
      candidate.nextInterval = (memoryState, desiredRetention) => {
        const interval = nextInterval(memoryState, desiredRetention);
        if (interval < 2.5) return ctx.config.fractionalDays ? interval : Math.round(interval);
        const { minInterval, maxInterval } = getFuzzRange(interval, ctx.elapsedDays, ctx.config.maximumInterval, fuzzingRange);
        const fuzzFactor = rng(seed)();
        return Math.floor(fuzzFactor * (maxInterval - minInterval + 1) + minInterval);
      };
      candidate[fuzzingDecoratorSymbol] = true;
    }
  }
  return defineMiddleware({
    name: Symbol("ts-fsrs.fuzzing"),
    schema: {
      config: fuzzingConfigSchema,
      cardInitInput: fuzzingCardInitInputSchema,
      card: fuzzingCardFieldsSchema,
      revlog: fuzzingRevlogFieldsSchema
    },
    defaultValue: { card(ctx) {
      if (ctx.operation === "forget") return {
        cardId: ctx.input.cardId,
        reps: ctx.config.clearStatsOnForget === false ? ctx.input.reps : 0
      };
      return {
        cardId: ctx.input.cardId ?? createCardId(),
        reps: 0
      };
    } },
    handlers: {
      nextInterval(ctx, next2) {
        decorateInterval(ctx, ctx.input.card.reps + 1);
        if (ctx.config.enableFuzz) ctx.scheduledDays = void 0;
        next2();
      },
      review(ctx, next2) {
        const card = ctx.input.card;
        if (!ctx.config.enableFuzz) {
          next2();
          ctx.result.card.cardId = card.cardId;
          ctx.result.card.reps ??= card.reps + 1;
          ctx.result.revlog.cardId = card.cardId;
          return;
        }
        const reps = ctx.result.card.reps ?? card.reps + 1;
        decorateInterval(ctx, reps);
        next2();
        ctx.result.card.cardId = card.cardId;
        ctx.result.card.reps ??= reps;
        ctx.result.revlog.cardId = card.cardId;
      },
      rollback(ctx, next2) {
        next2();
        ctx.result.card.cardId = ctx.input.revlog.cardId;
        ctx.result.card.reps ??= Math.max(0, ctx.input.card.reps - 1);
      }
    }
  });
}
function scheduleLearningSteps(ctx, next2) {
  if (!ctx.config.enableShortTerm) {
    next2();
    return;
  }
  const resolved = resolveLearningSteps(ctx);
  next2();
  const { grade } = ctx.input;
  const stepInterval = resolved.stepIntervals[grade];
  if (stepInterval !== void 0 && !resolved.overridesStep[grade]) ctx.scheduledDays = stepInterval;
  return resolved;
}
function resolveLearningSteps(ctx) {
  const candidate = ctx.candidate;
  const cached = candidate[resolvedStepsSymbol];
  if (cached) return cached;
  const { card } = ctx.input;
  const { config } = ctx;
  const stepList = card.state === State.Relearning || card.state === State.Review ? config.relearningSteps : config.learningSteps;
  const steps = calculateLearningSteps(config, card.state, card.learningStep);
  const stepIntervals = {};
  for (const grade of grades) {
    const step = steps[grade];
    if (!step) continue;
    const minutes = Math.round(Math.max(0, step.scheduledMinutes) * SECONDS_PER_MINUTE) / SECONDS_PER_MINUTE;
    if (minutes > 0) stepIntervals[grade] = minutes / MINUTES_PER_DAY;
  }
  const resolved = {
    steps,
    hasSteps: stepList.length > 0,
    stepIntervals,
    overridesStep: {}
  };
  candidate[resolvedStepsSymbol] = resolved;
  const nextInterval = candidate.nextInterval;
  candidate.nextInterval = (memoryState, desiredRetention) => {
    const grade = candidate.findGrade(memoryState);
    if (grade === void 0) return nextInterval(memoryState, desiredRetention);
    const interval = getLearningStepInterval(resolved, grade, config, () => nextInterval(memoryState, desiredRetention));
    const stepInterval = resolved.stepIntervals[grade];
    resolved.overridesStep[grade] = stepInterval !== void 0 && interval !== stepInterval;
    return interval;
  };
  return resolved;
}
function getLearningStepInterval(resolved, grade, { allowModelOverride, graduatingInterval }, modelInterval) {
  const stepInterval = resolved.stepIntervals[grade];
  switch (grade) {
    case Rating.Again:
      if (stepInterval === void 0) return modelInterval();
      return allowModelOverride ? Math.max(stepInterval, Math.min(modelInterval(), graduatingInterval)) : stepInterval;
    default:
      if (stepInterval === void 0) return resolved.hasSteps ? Math.max(modelInterval(), graduatingInterval) : modelInterval();
      return allowModelOverride ? Math.max(stepInterval, modelInterval()) : stepInterval;
  }
}
function nextLearningState(state) {
  if (state === State.New) return State.Learning;
  if (state === State.Review) return State.Relearning;
  return state;
}
var FUZZ_RANGES, fnv1aMulberry32Rng, DECIMAL_PATTERN, ConvertStepUnitToMinutes, calculateLearningSteps, defaultLearningSteps, defaultRelearningSteps, learningStepsConfigSchema, learningStepFieldsSchema, SECONDS_PER_DAY, toSeconds, COST_ADR_DEFAULT_POLICY, costAdrPolicySchema, costAdrConfigSchema, costAdrRetentionsSymbol, schedulerCostAdrMiddleware, desiredRetentionConfigSchema, retentionInjectedSymbol, schedulerDesiredRetentionMiddleware, fuzzingConfigSchema, fuzzingCardInitInputSchema, fuzzingCardFieldsSchema, fuzzingRevlogFieldsSchema, fuzzingDecoratorSymbol, schedulerFuzzingMiddleware, MINUTES_PER_DAY, SECONDS_PER_MINUTE, resolvedStepsSymbol, schedulerLearningStepsMiddleware, leechConfigSchema, leechCardFieldsSchema, schedulerLeechMiddleware, DEFAULT_MAXIMUM_INTERVAL, monotonicIntervalConfigSchema, schedulerMaximumIntervalMiddleware, schedulerMonotonicIntervalMiddleware, scheduledDaysFieldsSchema, schedulerScheduledDaysMiddleware;
var init_middlewares_DSIyRr_E = __esm({
  "node_modules/ts-fsrs/dist/middlewares-DSIyRr_E.mjs"() {
    init_schema_utils_DX7uVwiJ();
    init_schema_D7q2J7dh();
    init_error();
    init_esm();
    FUZZ_RANGES = Object.freeze([
      {
        start: 2.5,
        end: 7,
        factor: 0.15
      },
      {
        start: 7,
        end: 20,
        factor: 0.1
      },
      {
        start: 20,
        end: Number.POSITIVE_INFINITY,
        factor: 0.05
      }
    ]);
    fnv1aMulberry32Rng = (seed) => mulberry32(fnv1a32(seed));
    DECIMAL_PATTERN = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
    ConvertStepUnitToMinutes = (step) => {
      if (typeof step !== "string" || step.length < 2) throw new FSRSValidationError(`Invalid step value: ${step}`);
      const unit = step.slice(-1);
      const numericPart = step.slice(0, -1);
      if (!DECIMAL_PATTERN.test(numericPart)) throw new FSRSValidationError(`Invalid step value: ${step}`);
      const value = Number(numericPart);
      if (!Number.isFinite(value)) throw new FSRSValidationError(`Invalid step value: ${step}`);
      let minutes;
      switch (unit) {
        case "m":
          minutes = value;
          break;
        case "h":
          minutes = value * 60;
          break;
        case "d":
          minutes = value * 1440;
          break;
        default:
          throw new FSRSValidationError(`Invalid step unit: ${step}, expected m/h/d`);
      }
      if (!Number.isFinite(minutes) || !Number.isFinite(minutes * 60)) throw new FSRSValidationError(`Invalid step value: ${step}`);
      return minutes;
    };
    calculateLearningSteps = (config, state, learningStep) => {
      const steps = state === State.Relearning || state === State.Review ? config.relearningSteps : config.learningSteps;
      const stepsLength = steps.length;
      if (stepsLength === 0 || learningStep >= stepsLength) return {};
      const learningStepUnit = steps[Math.max(0, learningStep)];
      if (state === State.Review) return { [Rating.Again]: {
        scheduledMinutes: ConvertStepUnitToMinutes(learningStepUnit),
        nextStep: 0
      } };
      const firstMinutes = ConvertStepUnitToMinutes(steps[0]);
      const secondMinutes = stepsLength > 1 ? ConvertStepUnitToMinutes(steps[1]) : void 0;
      const hardMinutes = secondMinutes === void 0 ? firstMinutes * 1.5 : (firstMinutes + secondMinutes) / 2;
      const result = {
        [Rating.Again]: {
          scheduledMinutes: firstMinutes,
          nextStep: 0
        },
        [Rating.Hard]: {
          scheduledMinutes: hardMinutes,
          nextStep: learningStep
        }
      };
      const nextStepUnit = steps[learningStep + 1];
      if (nextStepUnit) {
        const nextMinutes = learningStep === 0 && secondMinutes !== void 0 ? secondMinutes : ConvertStepUnitToMinutes(nextStepUnit);
        if (nextMinutes > 0) result[Rating.Good] = {
          scheduledMinutes: nextMinutes,
          nextStep: learningStep + 1
        };
      }
      return result;
    };
    defaultLearningSteps = Object.freeze(["1m", "10m"]);
    defaultRelearningSteps = Object.freeze(["10m"]);
    learningStepsConfigSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected learning steps config object" }] };
      const { enableShortTerm, learningSteps, relearningSteps } = value;
      if (typeof enableShortTerm !== "boolean") return { issues: [{ message: "Expected enableShortTerm boolean" }] };
      if (!isStepList(learningSteps)) return { issues: [{ message: "Expected valid learningSteps array" }] };
      if (!isStepList(relearningSteps)) return { issues: [{ message: "Expected valid relearningSteps array" }] };
      const { graduatingInterval = 1, allowModelOverride = false } = value;
      if (!isFiniteNumber(graduatingInterval) || graduatingInterval <= 0) return { issues: [{ message: "Expected positive graduatingInterval days" }] };
      if (typeof allowModelOverride !== "boolean") return { issues: [{ message: "Expected allowModelOverride boolean" }] };
      return { value: {
        enableShortTerm,
        learningSteps,
        relearningSteps,
        graduatingInterval,
        allowModelOverride
      } };
    });
    learningStepFieldsSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected learning step fields object" }] };
      const { learningStep } = value;
      if (learningStep === void 0) return { value: { learningStep: 0 } };
      if (typeof learningStep !== "number" || !Number.isSafeInteger(learningStep) || learningStep < 0) return { issues: [{ message: "Expected non-negative integer learningStep" }] };
      return { value: { learningStep } };
    });
    SECONDS_PER_DAY = 86400;
    toSeconds = (days) => Math.round(days * SECONDS_PER_DAY);
    COST_ADR_DEFAULT_POLICY = Object.freeze({
      coefficients: Object.freeze([
        -0.202,
        9.14,
        -0.0978,
        0.226,
        -5.31,
        -7.44,
        24.1,
        -0.375,
        1.81,
        -22.9,
        -5.82,
        22.3,
        1.72,
        -1.99,
        -19.4
      ]),
      costWeightMin: 0,
      costWeightMax: 1024,
      retentionMin: 0.3,
      retentionMax: 0.995,
      bounds: Object.freeze({
        sMin: 1e-4,
        sMax: 36500,
        dMin: 1,
        dMax: 10
      })
    });
    costAdrPolicySchema = defineSchema((value) => {
      if (!isObject2(value) || !isNumberArray(value.coefficients) || value.coefficients.length !== 15 || value.coefficients.some((coefficient) => coefficient < -64 || coefficient > 64) || !isFiniteNumber(value.costWeightMin) || !isFiniteNumber(value.costWeightMax) || value.costWeightMin < 0 || value.costWeightMax <= value.costWeightMin || Math.log1p(value.costWeightMax) <= Math.log1p(value.costWeightMin) || !isFiniteNumber(value.retentionMin) || !isFiniteNumber(value.retentionMax) || value.retentionMin <= 0 || value.retentionMax <= value.retentionMin || value.retentionMax >= 1) return { issues: [{ message: "Expected valid Cost ADR policy" }] };
      const { bounds } = value;
      if (!isObject2(bounds) || !isFiniteNumber(bounds.sMin) || !isFiniteNumber(bounds.sMax) || !isFiniteNumber(bounds.dMin) || !isFiniteNumber(bounds.dMax) || bounds.sMin <= 0 || bounds.sMax <= bounds.sMin || Math.log(bounds.sMax) <= Math.log(bounds.sMin) || bounds.dMax <= bounds.dMin || !Number.isFinite(bounds.dMax - bounds.dMin)) return { issues: [{ message: "Expected valid Cost ADR bounds" }] };
      return { value: {
        coefficients: Array.from(value.coefficients),
        costWeightMin: value.costWeightMin,
        costWeightMax: value.costWeightMax,
        retentionMin: value.retentionMin,
        retentionMax: value.retentionMax,
        bounds: {
          sMin: bounds.sMin,
          sMax: bounds.sMax,
          dMin: bounds.dMin,
          dMax: bounds.dMax
        }
      } };
    });
    costAdrConfigSchema = defineSchema((value) => {
      if (!isObject2(value) || !isFiniteNumber(value.goalCostWeight) || value.goalCostWeight < 0 || value.goalCostWeight > 1024) return { issues: [{ message: "Expected finite goalCostWeight in [0, 1024]" }] };
      const policy = costAdrPolicySchema["~standard"].validate(value.costAdrPolicy);
      if (policy.issues) return policy;
      return { value: {
        costAdrPolicy: policy.value,
        goalCostWeight: value.goalCostWeight
      } };
    });
    costAdrRetentionsSymbol = Symbol("ts-fsrs.cost-adr.retentions");
    schedulerCostAdrMiddleware = defineMiddleware({
      name: Symbol("ts-fsrs.cost-adr"),
      schema: { config: costAdrConfigSchema },
      handlers: { nextInterval(ctx, next2) {
        const { costAdrPolicy, goalCostWeight } = ctx.config;
        const candidate = ctx.candidate;
        candidate[costAdrRetentionsSymbol] ??= {
          retentions: candidate.desiredRetention,
          lastGrade: 0
        };
        const cached = candidate[costAdrRetentionsSymbol];
        for (const grade of grades) {
          if (grade > ctx.input.grade) break;
          if (grade <= cached.lastGrade) continue;
          cached.retentions[grade] = evaluateCostAdrRetention(costAdrPolicy, parse(FSRSMemoryStateSchema, candidate.step(grade)), goalCostWeight);
          cached.lastGrade = grade;
        }
        next2();
      } }
    });
    desiredRetentionConfigSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected desiredRetention in (0, 1)" }] };
      const retention = value.desiredRetention;
      const desiredRetention = {};
      if (typeof retention === "number") {
        const result = desiredRetentionSchema.safeParse(retention);
        if (!result.success) return { issues: [{ message: "Expected desiredRetention in (0, 1)" }] };
        for (const grade of grades) desiredRetention[grade] = result.data;
      } else {
        if (!isObject2(retention)) return { issues: [{ message: "Expected desiredRetention in (0, 1)" }] };
        for (const grade of grades) {
          const result = desiredRetentionSchema.safeParse(retention[grade]);
          if (!result.success) return { issues: [{ message: "Expected desiredRetention in (0, 1)" }] };
          desiredRetention[grade] = result.data;
        }
      }
      return { value: { desiredRetention } };
    });
    retentionInjectedSymbol = Symbol("ts-fsrs.desired-retention.injected");
    schedulerDesiredRetentionMiddleware = defineMiddleware({
      name: Symbol("ts-fsrs.desired-retention"),
      schema: { config: desiredRetentionConfigSchema },
      handlers: { nextInterval(ctx, next2) {
        const candidate = ctx.candidate;
        if (ctx.input.desiredRetention === void 0 && !candidate[retentionInjectedSymbol]) {
          for (const grade of grades) candidate.desiredRetention[grade] = ctx.config.desiredRetention[grade];
          candidate[retentionInjectedSymbol] = true;
        }
        next2();
      } }
    });
    fuzzingConfigSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected fuzzing config object" }] };
      const { enableFuzz, maximumInterval } = value;
      if (typeof enableFuzz !== "boolean") return { issues: [{ message: "Expected enableFuzz boolean" }] };
      if (typeof maximumInterval !== "number" || !Number.isSafeInteger(maximumInterval) || maximumInterval <= 0) return { issues: [{ message: "Expected positive integer maximumInterval" }] };
      const fractional = fractionalDaysConfigSchema["~standard"].validate(value);
      if (fractional.issues) return fractional;
      return { value: {
        enableFuzz,
        maximumInterval,
        fractionalDays: fractional.value.fractionalDays
      } };
    });
    fuzzingCardInitInputSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected fuzzing card init input object" }] };
      if (value.cardId === void 0) return { value: {} };
      const cardId = parseCardId(value.cardId);
      return cardId === void 0 ? { issues: [{ message: "Expected new card cardId" }] } : { value: { cardId } };
    });
    fuzzingCardFieldsSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected card cardId" }] };
      const cardId = parseCardId(value.cardId);
      if (cardId === void 0) return { issues: [{ message: "Expected card cardId" }] };
      const { reps } = value;
      if (typeof reps !== "number" || !Number.isSafeInteger(reps) || reps < 0) return { issues: [{ message: "Expected non-negative integer reps" }] };
      return { value: {
        cardId,
        reps
      } };
    });
    fuzzingRevlogFieldsSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected revlog cardId" }] };
      const cardId = parseCardId(value.cardId);
      return cardId === void 0 ? { issues: [{ message: "Expected revlog cardId" }] } : { value: { cardId } };
    });
    fuzzingDecoratorSymbol = Symbol("ts-fsrs.fuzzing.decorator");
    schedulerFuzzingMiddleware = createSchedulerFuzzingMiddleware();
    MINUTES_PER_DAY = 1440;
    SECONDS_PER_MINUTE = 60;
    resolvedStepsSymbol = Symbol("ts-fsrs.learning-steps.resolved");
    schedulerLearningStepsMiddleware = defineMiddleware({
      name: Symbol("ts-fsrs.learning-steps"),
      schema: {
        config: learningStepsConfigSchema,
        card: learningStepFieldsSchema,
        revlog: learningStepFieldsSchema
      },
      defaultValue: { card() {
        return { learningStep: 0 };
      } },
      handlers: {
        nextInterval: scheduleLearningSteps,
        review(ctx, next2) {
          const resolved = ctx.config.enableShortTerm ? resolveLearningSteps(ctx) : void 0;
          next2();
          const { card, grade } = ctx.input;
          const { graduatingInterval } = ctx.config;
          const scheduledDays = ctx.scheduledDays;
          const step = resolved?.stepIntervals[grade] !== void 0 ? resolved.steps[grade] : void 0;
          ctx.result.revlog.learningStep = card.learningStep;
          ctx.result.card.learningStep = 0;
          if (grade === Rating.Again && resolved?.overridesStep[grade] === true || scheduledDays !== void 0 && scheduledDays < graduatingInterval) {
            ctx.result.card.state = nextLearningState(card.state);
            ctx.result.card.scheduleStatus = "learning";
            if (step) ctx.result.card.learningStep = Math.max(0, step.nextStep);
          }
        },
        rollback(ctx, next2) {
          next2();
          ctx.result.card.learningStep = ctx.input.revlog.learningStep;
        }
      }
    });
    leechConfigSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected leech config object" }] };
      const leechThreshold = value.leechThreshold === void 0 ? 0 : value.leechThreshold;
      if (typeof leechThreshold !== "number" || !Number.isSafeInteger(leechThreshold) || leechThreshold < 0) return { issues: [{ message: "Expected non-negative integer leechThreshold" }] };
      return { value: { leechThreshold } };
    });
    leechCardFieldsSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected leech card fields" }] };
      const { lapses } = value;
      if (typeof lapses !== "number" || !Number.isSafeInteger(lapses) || lapses < 0) return { issues: [{ message: "Expected non-negative integer lapses" }] };
      return { value: { lapses } };
    });
    schedulerLeechMiddleware = defineMiddleware({
      name: Symbol("ts-fsrs.leech"),
      scheduleStatus: ["suspended"],
      schema: {
        config: leechConfigSchema,
        card: leechCardFieldsSchema
      },
      defaultValue: { card(ctx) {
        return { lapses: ctx.operation === "forget" && ctx.config.clearStatsOnForget === false ? ctx.input.lapses : 0 };
      } },
      handlers: {
        review(ctx, next2) {
          next2();
          const card = ctx.input.card;
          const isLapse = card.state === State.Review && ctx.input.grade === Rating.Again;
          ctx.result.card.lapses ??= isLapse ? card.lapses + 1 : card.lapses;
          const { lapses } = ctx.result.card;
          const { leechThreshold } = ctx.config;
          if (isLapse && leechThreshold > 0 && lapses % leechThreshold === 0) ctx.result.card.scheduleStatus = "suspended";
        },
        rollback(ctx, next2) {
          next2();
          const card = ctx.input.card;
          const revlog = ctx.input.revlog;
          const isLapse = revlog.rating === Rating.Again && revlog.state === State.Review;
          ctx.result.card.lapses ??= Math.max(0, card.lapses - (isLapse ? 1 : 0));
        }
      }
    });
    DEFAULT_MAXIMUM_INTERVAL = 36500;
    monotonicIntervalConfigSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected monotonic interval config" }] };
      const maximumInterval = value.maximumInterval === void 0 ? DEFAULT_MAXIMUM_INTERVAL : value.maximumInterval;
      if (typeof maximumInterval !== "number" || !Number.isSafeInteger(maximumInterval) || maximumInterval <= 0) return { issues: [{ message: "Expected positive integer maximumInterval" }] };
      return { value: { maximumInterval } };
    });
    schedulerMaximumIntervalMiddleware = defineMiddleware({
      name: Symbol("ts-fsrs.maximum-interval"),
      schema: { config: monotonicIntervalConfigSchema },
      handlers: { nextInterval(ctx, next2) {
        next2();
        if (ctx.scheduledDays !== void 0) ctx.scheduledDays = Math.min(ctx.scheduledDays, ctx.config.maximumInterval);
      } }
    });
    schedulerMonotonicIntervalMiddleware = defineMiddleware({
      name: Symbol("ts-fsrs.monotonic-interval"),
      schema: { config: monotonicIntervalConfigSchema },
      handlers: { nextInterval(ctx, next2) {
        const { grade } = ctx.input;
        const interval = (rating) => ctx.candidate.nextInterval(ctx.candidate.step(rating), parse(desiredRetentionSchema, ctx.candidate.desiredRetention[rating]));
        const schedule = (...candidates) => calculateScheduleDay(candidates, ctx.config.maximumInterval);
        next2();
        const scheduledDays = ctx.scheduledDays;
        switch (grade) {
          case Rating.Again:
            ctx.scheduledDays = schedule(scheduledDays);
            break;
          case Rating.Hard:
            ctx.scheduledDays = schedule(interval(Rating.Again), scheduledDays);
            break;
          case Rating.Good:
            ctx.scheduledDays = schedule(interval(Rating.Again), interval(Rating.Hard), scheduledDays);
            break;
          case Rating.Easy:
            ctx.scheduledDays = schedule(interval(Rating.Again), interval(Rating.Hard), interval(Rating.Good), scheduledDays);
        }
      } }
    });
    scheduledDaysFieldsSchema = defineSchema((value) => {
      if (!isObject2(value)) return { issues: [{ message: "Expected object with scheduledDays" }] };
      const scheduledDays = scheduledDaysSchema.safeParse(value.scheduledDays);
      if (!scheduledDays.success) return scheduledDays;
      return { value: { scheduledDays: scheduledDays.data } };
    });
    schedulerScheduledDaysMiddleware = defineMiddleware({
      name: Symbol("ts-fsrs.scheduled-days"),
      schema: {
        config: fractionalDaysConfigSchema,
        card: scheduledDaysFieldsSchema,
        revlog: scheduledDaysFieldsSchema
      },
      defaultValue: { card() {
        return { scheduledDays: 0 };
      } },
      handlers: {
        review(ctx, next2) {
          const previousScheduledDays = ctx.input.card.scheduledDays;
          next2();
          const days = Math.max(0, ctx.scheduledDays ?? 0);
          ctx.result.card.scheduledDays = ctx.config.fractionalDays ? days : Math.floor(days);
          ctx.result.revlog.scheduledDays = previousScheduledDays;
        },
        rollback(ctx, next2) {
          next2();
          ctx.result.card.scheduledDays = ctx.input.revlog.scheduledDays;
        }
      }
    });
  }
});

// node_modules/ts-fsrs/dist/constants-YU7EeO-L.mjs
var FSRS5_DECAY, FSRS5_FACTOR, FSRS5_W17_W18_CEILING, FSRS5_MODEL_BOUNDS, FSRS5_DEFAULT_WEIGHTS, FSRS5ParameterBounds;
var init_constants_YU7EeO_L = __esm({
  "node_modules/ts-fsrs/dist/constants-YU7EeO-L.mjs"() {
    FSRS5_DECAY = 0.5;
    FSRS5_FACTOR = 19 / 81;
    FSRS5_W17_W18_CEILING = 2;
    FSRS5_MODEL_BOUNDS = Object.freeze({
      sMin: 0.01,
      sMax: 36500,
      dMin: 1,
      dMax: 10
    });
    FSRS5_DEFAULT_WEIGHTS = Object.freeze([
      0.40255,
      1.18385,
      3.173,
      15.69105,
      7.1949,
      0.5345,
      1.4604,
      46e-4,
      1.54575,
      0.1192,
      1.01925,
      1.9395,
      0.11,
      0.29605,
      2.2698,
      0.2315,
      2.9898,
      0.51655,
      0.6621
    ]);
    FSRS5ParameterBounds = () => [
      [FSRS5_MODEL_BOUNDS.sMin, 100],
      [FSRS5_MODEL_BOUNDS.sMin, 100],
      [FSRS5_MODEL_BOUNDS.sMin, 100],
      [FSRS5_MODEL_BOUNDS.sMin, 100],
      [FSRS5_MODEL_BOUNDS.dMin, FSRS5_MODEL_BOUNDS.dMax],
      [1e-3, 4],
      [1e-3, 4],
      [1e-3, 0.75],
      [0, 4.5],
      [0, 0.8],
      [1e-3, 3.5],
      [1e-3, 5],
      [1e-3, 0.25],
      [1e-3, 0.9],
      [0, 4],
      [0, 1],
      [1, 6],
      [0, 2],
      [0, 2]
    ];
  }
});

// node_modules/ts-fsrs/dist/fsrs-6-Bt0f3F6X.mjs
function forgetting_curve(decayOrParams, elapsed_days, stability) {
  const { decay, factor } = computeDecayFactor(decayOrParams);
  return roundTo(Math.pow(1 + factor * elapsed_days / stability, decay), 8);
}
var FSRS6_DECAY, FSRS6_W17_W18_CEILING, FSRS6_MODEL_BOUNDS, FSRS6_DEFAULT_WEIGHTS, FSRS6ParameterBounds, decaySchema, clipFSRS6Parameters, checkFSRS6Parameters, migrateFSRS6Parameters, fsrs6ConfigSchema, computeDecayFactor, FSRS6Algorithm, createFSRS6Model, FSRS6Model;
var init_fsrs_6_Bt0f3F6X = __esm({
  "node_modules/ts-fsrs/dist/fsrs-6-Bt0f3F6X.mjs"() {
    init_schema_utils_DX7uVwiJ();
    init_schema_D7q2J7dh();
    init_error();
    init_constants_YU7EeO_L();
    init_esm();
    FSRS6_DECAY = 0.1542;
    FSRS6_W17_W18_CEILING = 2;
    FSRS6_MODEL_BOUNDS = Object.freeze({
      sMin: 1e-3,
      sMax: 36500,
      dMin: 1,
      dMax: 10
    });
    FSRS6_DEFAULT_WEIGHTS = Object.freeze([
      0.212,
      1.2931,
      2.3065,
      8.2956,
      6.4133,
      0.8334,
      3.0194,
      1e-3,
      1.8722,
      0.1666,
      0.796,
      1.4835,
      0.0614,
      0.2629,
      1.6483,
      0.6014,
      1.8729,
      0.5425,
      0.0912,
      0.0658,
      FSRS6_DECAY
    ]);
    FSRS6ParameterBounds = (w17W18Ceiling, enableShortTerm = true) => [
      [FSRS6_MODEL_BOUNDS.sMin, 100],
      [FSRS6_MODEL_BOUNDS.sMin, 100],
      [FSRS6_MODEL_BOUNDS.sMin, 100],
      [FSRS6_MODEL_BOUNDS.sMin, 100],
      [FSRS6_MODEL_BOUNDS.dMin, FSRS6_MODEL_BOUNDS.dMax],
      [1e-3, 4],
      [1e-3, 4],
      [1e-3, 0.75],
      [0, 4.5],
      [0, 0.8],
      [1e-3, 3.5],
      [1e-3, 5],
      [1e-3, 0.25],
      [1e-3, 0.9],
      [0, 4],
      [0, 1],
      [1, 6],
      [0, w17W18Ceiling],
      [0, w17W18Ceiling],
      [enableShortTerm ? 0.01 : 0, 0.8],
      [0.1, 0.8]
    ];
    decaySchema = defineSchema((value) => typeof value === "number" && value >= 0.1 && value <= 0.8 ? { value } : { issues: [{ message: "Expected decay between 0.1 and 0.8" }] });
    clipFSRS6Parameters = (parameters, numRelearningSteps = 0, enableShortTerm = true) => {
      const clip = FSRS6ParameterBounds(2, enableShortTerm).slice(0, parameters.length);
      if (Math.max(0, numRelearningSteps) > 1 && parameters.length >= 19) {
        const w11 = clamp(parameters[11] || 0, clip[11][0], clip[11][1]);
        const w13 = clamp(parameters[13] || 0, clip[13][0], clip[13][1]);
        const w14 = clamp(parameters[14] || 0, clip[14][0], clip[14][1]);
        const value = -(Math.log(w11) + Math.log(Math.pow(2, w13) - 1) + w14 * 0.3) / numRelearningSteps;
        const w17W18Ceiling = clamp(roundTo(Math.sqrt(Math.max(value, 0)), 8), 0.01, 2);
        clip[17] = [clip[17][0], w17W18Ceiling];
        clip[18] = [clip[18][0], w17W18Ceiling];
      }
      return clip.map(([min, max], index) => clamp(parameters[index] || 0, min, max));
    };
    checkFSRS6Parameters = (parameters, numRelearningSteps = 0, enableShortTerm = true) => {
      const clipped = clipFSRS6Parameters(Array.from(parameters), numRelearningSteps, enableShortTerm);
      if (!(parameters.length === FSRS6_DEFAULT_WEIGHTS.length && clipped.every((value, index) => value === parameters[index]))) throw new FSRSValidationError("Expected FSRS6 weights within model bounds.");
      return parameters;
    };
    migrateFSRS6Parameters = (parameters) => {
      if (!Array.isArray(parameters) || parameters.length === 0) return [...FSRS6_DEFAULT_WEIGHTS];
      switch (parameters.length) {
        case 21:
          return Array.from(parameters);
        case 19:
          return Array.from(parameters).concat([0, FSRS5_DECAY]);
        case 17: {
          const weights = Array.from(parameters);
          weights[4] = +(weights[5] * 2 + weights[4]).toFixed(8);
          weights[5] = +(Math.log(weights[5] * 3 + 1) / 3).toFixed(8);
          weights[6] = +(weights[6] + 0.5).toFixed(8);
          return weights.concat([
            0,
            0,
            0,
            FSRS5_DECAY
          ]);
        }
        default:
          throw new FSRSValidationError(`Invalid parameters length "${parameters.length}", expected 17, 19 or 21.`);
      }
    };
    fsrs6ConfigSchema = defineSchema((value) => {
      if (isObject2(value) && isNumberArray(value.weights) && typeof value.enableShortTerm === "boolean" && typeof value.numRelearningSteps === "number" && Number.isSafeInteger(value.numRelearningSteps) && value.numRelearningSteps >= 0) return { value: {
        weights: value.weights,
        enableShortTerm: value.enableShortTerm,
        numRelearningSteps: value.numRelearningSteps
      } };
      return { issues: [{ message: "Expected FSRS6 config" }] };
    });
    computeDecayFactor = (decayOrParams) => {
      const decay = typeof decayOrParams === "number" ? -decayOrParams : -decayOrParams[20];
      const factor = Math.exp(Math.pow(decay, -1) * Math.log(0.9)) - 1;
      return {
        decay,
        factor: roundTo(factor, 8)
      };
    };
    FSRS6Algorithm = class {
      weights;
      enableShortTerm;
      bounds;
      decayWeight = NaN;
      decay = 0;
      factor = 0;
      forgetting_curve;
      constructor(weights, enableShortTerm, bounds) {
        this.weights = weights;
        this.enableShortTerm = enableShortTerm;
        this.bounds = bounds;
        if (!Array.isArray(weights) || weights.length !== 21) throw new FSRSValidationError(`FSRS6Algorithm requires exactly 21 weights, but received ${weights?.length}`);
        this.forgetting_curve = (elapsed_days, stability) => {
          const { decay, factor } = this.getDecayFactor();
          return roundTo(Math.pow(1 + factor * elapsed_days / stability, decay), 8);
        };
      }
      getDecayFactor() {
        const decayWeight = this.weights[20];
        if (decayWeight !== this.decayWeight) {
          const { decay, factor } = computeDecayFactor(decayWeight);
          this.decayWeight = decayWeight;
          this.decay = decay;
          this.factor = factor;
        }
        return {
          decay: this.decay,
          factor: this.factor
        };
      }
      init_stability(g) {
        return clamp(this.weights[g - 1], this.bounds.sMin, this.bounds.sMax);
      }
      init_difficulty(g) {
        const w = this.weights;
        const d = w[4] - Math.exp((g - 1) * w[5]) + 1;
        return roundTo(d, 8);
      }
      next_interval(s, desired_retention) {
        if (!Number.isFinite(desired_retention) || desired_retention <= 0 || desired_retention > 1) throw new FSRSValidationError("Desired retention rate should be in the range (0,1]");
        const { decay, factor } = this.getDecayFactor();
        return Math.max(Math.round(s / factor * (Math.pow(desired_retention, 1 / decay) - 1)), 1);
      }
      /**
      * @see https://github.com/open-spaced-repetition/fsrs4anki/issues/697
      */
      linear_damping(delta_d, old_d) {
        return roundTo(delta_d * (10 - old_d) / 9, 8);
      }
      next_difficulty(d, g) {
        const delta_d = -this.weights[6] * (g - 3);
        const next_d = d + this.linear_damping(delta_d, d);
        return clamp(this.mean_reversion(this.init_difficulty(Rating.Easy), next_d), 1, 10);
      }
      mean_reversion(init2, current) {
        const w = this.weights;
        return roundTo(w[7] * init2 + (1 - w[7]) * current, 8);
      }
      next_recall_stability(d, s, r, g) {
        const w = this.weights;
        const hard_penalty = Rating.Hard === g ? w[15] : 1;
        const easy_bound = Rating.Easy === g ? w[16] : 1;
        return roundTo(clamp(s * (1 + Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp((1 - r) * w[10]) - 1) * hard_penalty * easy_bound), this.bounds.sMin, this.bounds.sMax), 8);
      }
      next_forget_stability(d, s, r) {
        const w = this.weights;
        return roundTo(clamp(w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp((1 - r) * w[14]), this.bounds.sMin, this.bounds.sMax), 8);
      }
      next_short_term_stability(s, g) {
        const w = this.weights;
        const sinc = Math.pow(s, -w[19]) * Math.exp(w[17] * (g - 3 + w[18]));
        const maskedSinc = g >= Rating.Hard ? Math.max(sinc, 1) : sinc;
        return roundTo(clamp(s * maskedSinc, this.bounds.sMin, this.bounds.sMax), 8);
      }
      next_state(memory_state, t, g, r) {
        const { difficulty: d, stability: s } = memory_state ?? {
          difficulty: 0,
          stability: 0
        };
        if (t < 0) throw new FSRSValidationError(`Invalid delta_t "${t}"`);
        if (g < 0 || g > 4) throw new FSRSValidationError(`Invalid grade "${g}"`);
        if (g === Rating.Manual) return {
          difficulty: d,
          stability: s
        };
        const grade = g;
        if (d === 0 && s === 0) return {
          difficulty: clamp(this.init_difficulty(grade), 1, 10),
          stability: this.init_stability(grade)
        };
        if (d < 1 || s < this.bounds.sMin) throw new FSRSValidationError(`Invalid memory state { difficulty: ${d}, stability: ${s} }`);
        const w = this.weights;
        r = typeof r === "number" ? r : this.forgetting_curve(t, s);
        let new_s;
        if (t === 0 && this.enableShortTerm) new_s = this.next_short_term_stability(s, grade);
        else if (g === 1) {
          const s_after_fail = this.next_forget_stability(d, s, r);
          let [w_17, w_18] = [0, 0];
          if (this.enableShortTerm) {
            w_17 = w[17];
            w_18 = w[18];
          }
          const next_s_min = s / Math.exp(w_17 * w_18);
          new_s = clamp(roundTo(next_s_min, 8), this.bounds.sMin, s_after_fail);
        } else new_s = this.next_recall_stability(d, s, r, grade);
        return {
          difficulty: this.next_difficulty(d, grade),
          stability: new_s
        };
      }
    };
    createFSRS6Model = (config) => {
      const bounds = FSRS6_MODEL_BOUNDS;
      const algo = new FSRS6Algorithm(config.weights, config.enableShortTerm, FSRS6_MODEL_BOUNDS);
      const step = ({ memoryState, rating, elapsedDays, retrievability }) => {
        return algo.next_state(memoryState, elapsedDays, rating, retrievability);
      };
      const nextInterval = (memoryState, desiredRetention) => {
        return algo.next_interval(memoryState.stability, desiredRetention);
      };
      const forgettingCurve = (memoryState, elapsedDays) => {
        return algo.forgetting_curve(elapsedDays, memoryState.stability);
      };
      const forward = ({ history: history2, initialState }) => {
        const states2 = [];
        let memoryState = initialState || null;
        for (const review2 of history2) {
          memoryState = step({
            memoryState,
            rating: review2.rating,
            elapsedDays: review2.deltaT
          });
          states2.push(memoryState);
        }
        return states2;
      };
      return {
        config,
        bounds,
        algorithm: algo,
        step,
        nextInterval,
        forgettingCurve,
        forward
      };
    };
    FSRS6Model = defineModel({
      name: "fsrs-6",
      schema: {
        config: fsrs6ConfigSchema,
        memoryState: FSRSMemoryStateSchema
      },
      defaultValue: { memoryState() {
        return {
          stability: 0,
          difficulty: 0
        };
      } },
      create({ config, migrate = true, clip = true, check = true, bypass = false }) {
        if (bypass) return createFSRS6Model(config);
        let weights = migrate ? migrateFSRS6Parameters(config.weights) : config.weights;
        if (clip && Array.isArray(weights)) weights = clipFSRS6Parameters(weights, config.numRelearningSteps, config.enableShortTerm);
        if (check) checkFSRS6Parameters(weights, config.numRelearningSteps, config.enableShortTerm);
        const $config = fsrs6ConfigSchema.parse({
          weights,
          enableShortTerm: config.enableShortTerm,
          numRelearningSteps: config.numRelearningSteps
        });
        return createFSRS6Model(Object.freeze($config));
      }
    });
  }
});

// node_modules/@open-spaced-repetition/srs-kit/dist/esm/chrono/date/index.js
function isValidDate2(value) {
  return dateSchema.safeParse(value).success;
}
function invalidDateFields() {
  return { issues: [{ message: "Expected valid Date fields" }] };
}
function elapsedUtcDays(from, to) {
  return (to.getTime() - from.getTime()) / MS_PER_DAY;
}
function dateDiffInDays(last, cur) {
  const utc1 = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate());
  const utc2 = Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), cur.getUTCDate());
  return Math.floor((utc2 - utc1) / MS_PER_DAY);
}
var MS_PER_DAY, dateCardFieldsSchema, dateRevlogFieldsSchema, differenceByMode, dateChrono, now, compare, add;
var init_date = __esm({
  "node_modules/@open-spaced-repetition/srs-kit/dist/esm/chrono/date/index.js"() {
    init_schema_CgTDED3c();
    init_define_chrono_DVqT65EB();
    MS_PER_DAY = 864e5;
    dateCardFieldsSchema = defineSchema((value) => {
      if (!isObject2(value) || !("dueAt" in value)) return invalidDateFields();
      const { dueAt, lastReviewAt } = value;
      if (!isValidDate2(dueAt)) return invalidDateFields();
      if (lastReviewAt !== void 0 && lastReviewAt !== null && !isValidDate2(lastReviewAt)) return invalidDateFields();
      return { value: {
        dueAt,
        lastReviewAt: lastReviewAt !== void 0 ? lastReviewAt : null
      } };
    });
    dateRevlogFieldsSchema = defineSchema((value) => {
      if (!isObject2(value) || !("reviewTime" in value)) return invalidDateFields();
      const card = dateCardFieldsSchema["~standard"].validate(value);
      if (card.issues) return card;
      const { reviewTime } = value;
      if (!isValidDate2(reviewTime)) return invalidDateFields();
      const revlog = card.value;
      revlog.reviewTime = reviewTime;
      return { value: revlog };
    });
    differenceByMode = {
      elapsed: elapsedUtcDays,
      calendar: dateDiffInDays
    };
    dateChrono = defineChrono({
      schema: {
        config: fractionalDaysConfigSchema,
        card: dateCardFieldsSchema,
        revlog: dateRevlogFieldsSchema,
        time: dateSchema
      },
      normalize(value) {
        if (!isObject2(value)) return { issues: [{ message: "Expected valid Date fields" }] };
        if ("card" in value) {
          const card = dateCardFieldsSchema["~standard"].validate(value.card);
          if (card.issues) return card;
          const time = dateSchema["~standard"].validate(value.time);
          if (time.issues) return time;
          return { value: {
            previous: card.value.lastReviewAt,
            current: card.value.dueAt
          } };
        }
        const revlog = dateRevlogFieldsSchema["~standard"].validate(value.revlog);
        if (revlog.issues) return revlog;
        return { value: {
          previous: revlog.value.lastReviewAt,
          current: revlog.value.dueAt
        } };
      },
      defaultValue: {
        card({ previous, time }) {
          return {
            dueAt: time,
            lastReviewAt: previous ?? null
          };
        },
        revlog({ time, previous }) {
          return {
            dueAt: time,
            lastReviewAt: previous?.previous ?? null,
            reviewTime: previous?.current ?? time
          };
        }
      },
      create({ config }) {
        const differenceMode = config.fractionalDays ? "elapsed" : "calendar";
        const difference = differenceByMode[differenceMode];
        return {
          now,
          compare,
          difference,
          add
        };
      }
    });
    now = () => /* @__PURE__ */ new Date();
    compare = (left, right) => {
      const leftTime = left.getTime();
      const rightTime = right.getTime();
      return leftTime < rightTime ? -1 : leftTime > rightTime ? 1 : 0;
    };
    add = (from, days) => new Date(from.getTime() + days * MS_PER_DAY);
  }
});

// node_modules/ts-fsrs/dist/models/fsrs-3.mjs
var fsrs_3_exports = {};
__export(fsrs_3_exports, {
  FSRS3Algorithm: () => FSRS3Algorithm,
  FSRS3Model: () => FSRS3Model,
  FSRS3ParameterBounds: () => FSRS3ParameterBounds,
  FSRS3_DEFAULT_WEIGHTS: () => FSRS3_DEFAULT_WEIGHTS,
  FSRS3_MODEL_BOUNDS: () => FSRS3_MODEL_BOUNDS,
  checkFSRS3Parameters: () => checkFSRS3Parameters,
  clipFSRS3Parameters: () => clipFSRS3Parameters,
  forgettingCurve: () => forgetting_curve2,
  fsrs3ConfigSchema: () => fsrs3ConfigSchema,
  migrateFSRS3Parameters: () => migrateFSRS3Parameters
});
function forgetting_curve2(elapsed_days, stability) {
  return roundTo(Math.pow(0.9, elapsed_days / stability), 8);
}
var FSRS3Algorithm, FSRS3_MODEL_BOUNDS, FSRS3_DEFAULT_WEIGHTS, FSRS3ParameterBounds, clipFSRS3Parameters, checkFSRS3Parameters, migrateFSRS3Parameters, fsrs3ConfigSchema, createFSRS3Model, FSRS3Model;
var init_fsrs_3 = __esm({
  "node_modules/ts-fsrs/dist/models/fsrs-3.mjs"() {
    init_schema_utils_DX7uVwiJ();
    init_schema_D7q2J7dh();
    init_error();
    init_esm();
    FSRS3Algorithm = class {
      weights;
      bounds;
      constructor(weights, bounds) {
        this.weights = weights;
        this.bounds = bounds;
        if (!Array.isArray(weights) || weights.length !== 13) throw new FSRSValidationError(`FSRS3Algorithm requires exactly 13 weights, but received ${weights?.length}`);
      }
      init_stability(g) {
        const w = this.weights;
        return clamp(w[0] + (g - 1) * w[1], this.bounds.sMin, this.bounds.sMax);
      }
      init_difficulty(g) {
        const w = this.weights;
        return clamp(w[2] + (g - 3) * w[3], this.bounds.dMin, this.bounds.dMax);
      }
      next_interval(s, desired_retention) {
        if (!Number.isFinite(desired_retention) || desired_retention <= 0 || desired_retention > 1) throw new FSRSValidationError("Desired retention rate should be in the range (0,1]");
        const intervalModifier = Math.log(desired_retention) / Math.log(0.9);
        return roundTo(Math.max(Math.round(s * intervalModifier), 1), 8);
      }
      next_difficulty(d, g) {
        const w = this.weights;
        const next_d = d + w[4] * (g - 3);
        return roundTo(clamp(this.mean_reversion(w[2], next_d), this.bounds.dMin, this.bounds.dMax), 8);
      }
      mean_reversion(init2, current) {
        const w = this.weights;
        return roundTo(w[5] * init2 + (1 - w[5]) * current, 8);
      }
      next_recall_stability(d, s, r) {
        const w = this.weights;
        return roundTo(clamp(s * (1 + Math.exp(w[6]) * (11 - d) * Math.pow(s, w[7]) * (Math.exp((1 - r) * w[8]) - 1)), this.bounds.sMin, this.bounds.sMax), 8);
      }
      next_forget_stability(d, s, r) {
        const w = this.weights;
        return roundTo(clamp(w[9] * Math.pow(d, w[10]) * Math.pow(s, w[11]) * Math.exp((1 - r) * w[12]), this.bounds.sMin, this.bounds.sMax), 8);
      }
      forgetting_curve = forgetting_curve2;
      next_state(memory_state, t, g, r) {
        const { difficulty: d, stability: s } = memory_state ?? {
          difficulty: 0,
          stability: 0
        };
        if (t < 0) throw new FSRSValidationError(`Invalid delta_t "${t}"`);
        if (g < 0 || g > 4) throw new FSRSValidationError(`Invalid grade "${g}"`);
        if (g === Rating.Manual) return {
          difficulty: d,
          stability: s
        };
        const grade = g;
        if (d === 0 && s === 0) return {
          difficulty: this.init_difficulty(grade),
          stability: this.init_stability(grade)
        };
        if (d < this.bounds.dMin || s < this.bounds.sMin) throw new FSRSValidationError(`Invalid memory state { difficulty: ${d}, stability: ${s} }`);
        r = typeof r === "number" ? r : this.forgetting_curve(t, s);
        const new_d = this.next_difficulty(d, grade);
        return {
          difficulty: new_d,
          stability: grade === Rating.Again ? this.next_forget_stability(new_d, s, r) : this.next_recall_stability(new_d, s, r)
        };
      }
    };
    FSRS3_MODEL_BOUNDS = Object.freeze({
      sMin: 0.01,
      sMax: 36500,
      dMin: 1,
      dMax: 10
    });
    FSRS3_DEFAULT_WEIGHTS = Object.freeze([
      0.9605,
      1.7234,
      4.8527,
      -1.1917,
      -1.2956,
      0.0573,
      1.7352,
      -0.1673,
      1.065,
      1.8907,
      -0.3832,
      0.5867,
      1.0721
    ]);
    FSRS3ParameterBounds = () => [
      [0.1, 10],
      [0.1, 5],
      [FSRS3_MODEL_BOUNDS.dMin, FSRS3_MODEL_BOUNDS.dMax],
      [-5, -0.1],
      [-5, -0.1],
      [0.05, 0.5],
      [0, 2],
      [-0.8, -0.15],
      [0.01, 1.5],
      [0.5, 5],
      [-2, -0.01],
      [0.01, 0.9],
      [0.01, 2]
    ];
    clipFSRS3Parameters = (parameters) => {
      return FSRS3ParameterBounds().slice(0, parameters.length).map(([min, max], index) => clamp(parameters[index] ?? 0, min, max));
    };
    checkFSRS3Parameters = (parameters) => {
      const clipped = clipFSRS3Parameters(Array.from(parameters));
      if (!(parameters.length === FSRS3_DEFAULT_WEIGHTS.length && clipped.every((value, index) => value === parameters[index]))) throw new FSRSValidationError("Expected FSRS3 weights within model bounds.");
      return parameters;
    };
    migrateFSRS3Parameters = (parameters) => {
      if (!Array.isArray(parameters) || parameters.length === 0) return [...FSRS3_DEFAULT_WEIGHTS];
      return parameters.slice(0, FSRS3_DEFAULT_WEIGHTS.length);
    };
    fsrs3ConfigSchema = defineSchema((value) => {
      if (isObject2(value) && isNumberArray(value.weights)) return { value: { weights: value.weights } };
      return { issues: [{ message: "Expected FSRS3 config" }] };
    });
    createFSRS3Model = (config) => {
      const bounds = FSRS3_MODEL_BOUNDS;
      const algo = new FSRS3Algorithm(config.weights, bounds);
      const step = ({ memoryState, rating, elapsedDays, retrievability }) => {
        return algo.next_state(memoryState, elapsedDays, rating, retrievability);
      };
      const nextInterval = (memoryState, desiredRetention) => {
        return algo.next_interval(memoryState.stability, desiredRetention);
      };
      const forgettingCurve = (memoryState, elapsedDays) => {
        return algo.forgetting_curve(elapsedDays, memoryState.stability);
      };
      const forward = ({ history: history2, initialState }) => {
        const states2 = [];
        let memoryState = initialState || null;
        for (const review2 of history2) {
          memoryState = step({
            memoryState,
            rating: review2.rating,
            elapsedDays: review2.deltaT
          });
          states2.push(memoryState);
        }
        return states2;
      };
      return {
        config,
        bounds,
        algorithm: algo,
        step,
        nextInterval,
        forgettingCurve,
        forward
      };
    };
    FSRS3Model = defineModel({
      name: "fsrs-3",
      schema: {
        config: fsrs3ConfigSchema,
        memoryState: FSRSMemoryStateSchema
      },
      defaultValue: { memoryState() {
        return {
          stability: 0,
          difficulty: 0
        };
      } },
      create({ config, migrate = true, clip = true, check = true, bypass = false }) {
        if (bypass) return createFSRS3Model(config);
        let weights = migrate ? migrateFSRS3Parameters(config.weights) : config.weights;
        if (clip && Array.isArray(weights)) weights = clipFSRS3Parameters(weights);
        if (check) checkFSRS3Parameters(weights);
        const $config = fsrs3ConfigSchema.parse({ weights });
        return createFSRS3Model(Object.freeze($config));
      }
    });
  }
});

// node_modules/ts-fsrs/dist/models/fsrs-4.mjs
var fsrs_4_exports = {};
__export(fsrs_4_exports, {
  FSRS4Algorithm: () => FSRS4Algorithm,
  FSRS4Model: () => FSRS4Model,
  FSRS4_DEFAULT_WEIGHTS: () => FSRS4_DEFAULT_WEIGHTS,
  FSRS4_MODEL_BOUNDS: () => FSRS4_MODEL_BOUNDS,
  checkFSRS4Parameters: () => checkFSRS4Parameters,
  clipFSRS4Parameters: () => clipFSRS4Parameters,
  forgettingCurve: () => forgetting_curve3,
  fsrs4ConfigSchema: () => fsrs4ConfigSchema,
  migrateFSRS4Parameters: () => migrateFSRS4Parameters
});
function forgetting_curve3(elapsed_days, stability) {
  return roundTo(Math.pow(1 + elapsed_days / (9 * stability), -1), 8);
}
var FSRS4Algorithm, FSRS4_MODEL_BOUNDS, FSRS4_DEFAULT_WEIGHTS, FSRS4ParameterBounds, clipFSRS4Parameters, checkFSRS4Parameters, migrateFSRS4Parameters, fsrs4ConfigSchema, createFSRS4Model, FSRS4Model;
var init_fsrs_4 = __esm({
  "node_modules/ts-fsrs/dist/models/fsrs-4.mjs"() {
    init_schema_utils_DX7uVwiJ();
    init_schema_D7q2J7dh();
    init_error();
    init_esm();
    FSRS4Algorithm = class {
      weights;
      bounds;
      constructor(weights, bounds) {
        this.weights = weights;
        this.bounds = bounds;
        if (!Array.isArray(weights) || weights.length !== 17) throw new FSRSValidationError(`FSRS4Algorithm requires exactly 17 weights, but received ${weights?.length}`);
      }
      init_stability(g) {
        return clamp(this.weights[g - 1], this.bounds.sMin, this.bounds.sMax);
      }
      init_difficulty(g) {
        const w = this.weights;
        const d = w[4] - (g - 3) * w[5];
        return clamp(roundTo(d, 8), this.bounds.dMin, this.bounds.dMax);
      }
      next_interval(s, desired_retention) {
        if (!Number.isFinite(desired_retention) || desired_retention <= 0 || desired_retention > 1) throw new FSRSValidationError("Requested retention rate should be in the range (0,1]");
        const intervalModifier = roundTo(9 * (1 / desired_retention - 1), 8);
        return Math.max(Math.round(s * intervalModifier), 1);
      }
      next_difficulty(d, g) {
        const next_d = d - this.weights[6] * (g - 3);
        return clamp(this.mean_reversion(this.weights[4], next_d), this.bounds.dMin, this.bounds.dMax);
      }
      mean_reversion(init2, current) {
        const w = this.weights;
        return roundTo(w[7] * init2 + (1 - w[7]) * current, 8);
      }
      next_recall_stability(d, s, r, g) {
        const w = this.weights;
        const hard_penalty = Rating.Hard === g ? w[15] : 1;
        const easy_bound = Rating.Easy === g ? w[16] : 1;
        return roundTo(clamp(s * (1 + Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp((1 - r) * w[10]) - 1) * hard_penalty * easy_bound), this.bounds.sMin, this.bounds.sMax), 8);
      }
      next_forget_stability(d, s, r) {
        const w = this.weights;
        return roundTo(clamp(w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp((1 - r) * w[14]), this.bounds.sMin, this.bounds.sMax), 8);
      }
      forgetting_curve = forgetting_curve3;
      next_state(memory_state, t, g, r) {
        const { difficulty: d, stability: s } = memory_state ?? {
          difficulty: 0,
          stability: 0
        };
        if (t < 0) throw new FSRSValidationError(`Invalid delta_t "${t}"`);
        if (g < 0 || g > 4) throw new FSRSValidationError(`Invalid grade "${g}"`);
        if (g === Rating.Manual) return {
          difficulty: d,
          stability: s
        };
        const grade = g;
        if (d === 0 && s === 0) return {
          difficulty: this.init_difficulty(grade),
          stability: this.init_stability(grade)
        };
        if (d < this.bounds.dMin || s < this.bounds.sMin) throw new FSRSValidationError(`Invalid memory state { difficulty: ${d}, stability: ${s} }`);
        r = typeof r === "number" ? r : this.forgetting_curve(t, s);
        const new_s = grade === Rating.Again ? this.next_forget_stability(d, s, r) : this.next_recall_stability(d, s, r, grade);
        return {
          difficulty: this.next_difficulty(d, grade),
          stability: new_s
        };
      }
    };
    FSRS4_MODEL_BOUNDS = Object.freeze({
      sMin: 0.01,
      sMax: 36500,
      dMin: 1,
      dMax: 10
    });
    FSRS4_DEFAULT_WEIGHTS = Object.freeze([
      0.4,
      0.9,
      2.3,
      10.9,
      4.93,
      0.94,
      0.86,
      0.01,
      1.49,
      0.14,
      0.94,
      2.18,
      0.05,
      0.34,
      1.26,
      0.29,
      2.61
    ]);
    FSRS4ParameterBounds = () => [
      [FSRS4_MODEL_BOUNDS.sMin, FSRS4_MODEL_BOUNDS.sMax],
      [FSRS4_MODEL_BOUNDS.sMin, FSRS4_MODEL_BOUNDS.sMax],
      [FSRS4_MODEL_BOUNDS.sMin, FSRS4_MODEL_BOUNDS.sMax],
      [FSRS4_MODEL_BOUNDS.sMin, FSRS4_MODEL_BOUNDS.sMax],
      [1, 10],
      [0.1, 5],
      [0.1, 5],
      [0, 0.5],
      [0, 3],
      [0.1, 0.8],
      [0.01, 2.5],
      [0.5, 5],
      [0.01, 0.2],
      [0.01, 0.9],
      [0.01, 2],
      [0, 1],
      [1, 4]
    ];
    clipFSRS4Parameters = (parameters) => {
      return FSRS4ParameterBounds().slice(0, parameters.length).map(([min, max], index) => clamp(parameters[index] ?? 0, min, max));
    };
    checkFSRS4Parameters = (parameters) => {
      const clipped = clipFSRS4Parameters(Array.from(parameters));
      if (!(parameters.length === FSRS4_DEFAULT_WEIGHTS.length && clipped.every((value, index) => value === parameters[index]))) throw new FSRSValidationError("Expected FSRS4 weights within model bounds.");
      return parameters;
    };
    migrateFSRS4Parameters = (parameters) => {
      if (!Array.isArray(parameters) || parameters.length === 0) return [...FSRS4_DEFAULT_WEIGHTS];
      return parameters.slice(0, FSRS4_DEFAULT_WEIGHTS.length);
    };
    fsrs4ConfigSchema = defineSchema((value) => {
      if (isObject2(value) && isNumberArray(value.weights)) return { value: { weights: value.weights } };
      return { issues: [{ message: "Expected FSRS4 config" }] };
    });
    createFSRS4Model = (config) => {
      const bounds = FSRS4_MODEL_BOUNDS;
      const algo = new FSRS4Algorithm(config.weights, FSRS4_MODEL_BOUNDS);
      const step = ({ memoryState, rating, elapsedDays, retrievability }) => {
        return algo.next_state(memoryState, elapsedDays, rating, retrievability);
      };
      const nextInterval = (memoryState, desiredRetention) => {
        return algo.next_interval(memoryState.stability, desiredRetention);
      };
      const forgettingCurve = (memoryState, elapsedDays) => {
        return algo.forgetting_curve(elapsedDays, memoryState.stability);
      };
      const forward = ({ history: history2, initialState }) => {
        const states2 = [];
        let memoryState = initialState || null;
        for (const review2 of history2) {
          memoryState = step({
            memoryState,
            rating: review2.rating,
            elapsedDays: review2.deltaT
          });
          states2.push(memoryState);
        }
        return states2;
      };
      return {
        config,
        bounds,
        algorithm: algo,
        step,
        nextInterval,
        forgettingCurve,
        forward
      };
    };
    FSRS4Model = defineModel({
      name: "fsrs-4",
      schema: {
        config: fsrs4ConfigSchema,
        memoryState: FSRSMemoryStateSchema
      },
      defaultValue: { memoryState() {
        return {
          stability: 0,
          difficulty: 0
        };
      } },
      create({ config, migrate = true, clip = true, check = true, bypass = false }) {
        if (bypass) return createFSRS4Model(config);
        let weights = migrate ? migrateFSRS4Parameters(config.weights) : config.weights;
        if (clip && Array.isArray(weights)) weights = clipFSRS4Parameters(weights);
        if (check) checkFSRS4Parameters(weights);
        const $config = fsrs4ConfigSchema.parse({ weights });
        return createFSRS4Model(Object.freeze($config));
      }
    });
  }
});

// node_modules/ts-fsrs/dist/models/fsrs-4dot5.mjs
var fsrs_4dot5_exports = {};
__export(fsrs_4dot5_exports, {
  FSRS4Dot5Algorithm: () => FSRS4Dot5Algorithm,
  FSRS4Dot5Model: () => FSRS4Dot5Model,
  FSRS4Dot5_DECAY: () => FSRS4Dot5_DECAY,
  FSRS4Dot5_DEFAULT_WEIGHTS: () => FSRS4Dot5_DEFAULT_WEIGHTS,
  FSRS4Dot5_FACTOR: () => FSRS4Dot5_FACTOR,
  FSRS4Dot5_MODEL_BOUNDS: () => FSRS4Dot5_MODEL_BOUNDS,
  checkFSRS4Dot5Parameters: () => checkFSRS4Dot5Parameters,
  clipFSRS4Dot5Parameters: () => clipFSRS4Dot5Parameters,
  forgettingCurve: () => forgetting_curve4,
  fsrs4Dot5ConfigSchema: () => fsrs4Dot5ConfigSchema,
  migrateFSRS4Dot5Parameters: () => migrateFSRS4Dot5Parameters
});
function forgetting_curve4(elapsed_days, stability) {
  return roundTo(Math.pow(1 + FSRS4Dot5_FACTOR * elapsed_days / stability, -FSRS4Dot5_DECAY), 8);
}
var FSRS4Dot5_DECAY, FSRS4Dot5_FACTOR, FSRS4Dot5_MODEL_BOUNDS, FSRS4Dot5_DEFAULT_WEIGHTS, FSRS4Dot5ParameterBounds, FSRS4Dot5Algorithm, clipFSRS4Dot5Parameters, checkFSRS4Dot5Parameters, migrateFSRS4Dot5Parameters, fsrs4Dot5ConfigSchema, createFSRS4Dot5Model, FSRS4Dot5Model;
var init_fsrs_4dot5 = __esm({
  "node_modules/ts-fsrs/dist/models/fsrs-4dot5.mjs"() {
    init_schema_utils_DX7uVwiJ();
    init_schema_D7q2J7dh();
    init_error();
    init_esm();
    FSRS4Dot5_DECAY = 0.5;
    FSRS4Dot5_FACTOR = 19 / 81;
    FSRS4Dot5_MODEL_BOUNDS = Object.freeze({
      sMin: 0.01,
      sMax: 36500,
      dMin: 1,
      dMax: 10
    });
    FSRS4Dot5_DEFAULT_WEIGHTS = Object.freeze([
      0.4872,
      1.4003,
      3.7145,
      13.8206,
      5.1618,
      1.2298,
      0.8975,
      0.031,
      1.6474,
      0.1367,
      1.0461,
      2.1072,
      0.0793,
      0.3246,
      1.587,
      0.2272,
      2.8755
    ]);
    FSRS4Dot5ParameterBounds = () => [
      [FSRS4Dot5_MODEL_BOUNDS.sMin, 100],
      [FSRS4Dot5_MODEL_BOUNDS.sMin, 100],
      [FSRS4Dot5_MODEL_BOUNDS.sMin, 100],
      [FSRS4Dot5_MODEL_BOUNDS.sMin, 100],
      [0, FSRS4Dot5_MODEL_BOUNDS.dMax],
      [0.01, 5],
      [0.01, 5],
      [0, 0.8],
      [0, 6],
      [0, 0.8],
      [0.01, 5],
      [0.2, 6],
      [0.01, 0.4],
      [0.01, 0.9],
      [0.01, 4],
      [0, 1],
      [1, 10]
    ];
    FSRS4Dot5Algorithm = class {
      weights;
      bounds;
      constructor(weights, bounds) {
        this.weights = weights;
        this.bounds = bounds;
        if (!Array.isArray(weights) || weights.length !== 17) throw new FSRSValidationError(`FSRS4Dot5Algorithm requires exactly 17 weights, but received ${weights?.length}`);
      }
      init_stability(g) {
        return clamp(this.weights[g - 1], this.bounds.sMin, this.bounds.sMax);
      }
      init_difficulty(g) {
        const w = this.weights;
        const d = w[4] - (g - 3) * w[5];
        return clamp(roundTo(d, 8), this.bounds.dMin, this.bounds.dMax);
      }
      next_interval(s, desired_retention) {
        if (!Number.isFinite(desired_retention) || desired_retention <= 0 || desired_retention > 1) throw new FSRSValidationError("Desired retention rate should be in the range (0,1]");
        const intervalModifier = roundTo((Math.pow(desired_retention, 1 / -FSRS4Dot5_DECAY) - 1) / FSRS4Dot5_FACTOR, 8);
        return Math.max(Math.round(s * intervalModifier), 1);
      }
      next_difficulty(d, g) {
        const next_d = d - this.weights[6] * (g - 3);
        return clamp(this.mean_reversion(this.weights[4], next_d), this.bounds.dMin, this.bounds.dMax);
      }
      mean_reversion(init2, current) {
        const w = this.weights;
        return roundTo(w[7] * init2 + (1 - w[7]) * current, 8);
      }
      next_recall_stability(d, s, r, g) {
        const w = this.weights;
        const hard_penalty = Rating.Hard === g ? w[15] : 1;
        const easy_bound = Rating.Easy === g ? w[16] : 1;
        return roundTo(clamp(s * (1 + Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp((1 - r) * w[10]) - 1) * hard_penalty * easy_bound), this.bounds.sMin, this.bounds.sMax), 8);
      }
      next_forget_stability(d, s, r) {
        const w = this.weights;
        const next_s = w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp((1 - r) * w[14]);
        return roundTo(clamp(Math.min(next_s, s), this.bounds.sMin, this.bounds.sMax), 8);
      }
      forgetting_curve = forgetting_curve4;
      next_state(memory_state, t, g, r) {
        const { difficulty: d, stability: s } = memory_state ?? {
          difficulty: 0,
          stability: 0
        };
        if (t < 0) throw new FSRSValidationError(`Invalid delta_t "${t}"`);
        if (g < 0 || g > 4) throw new FSRSValidationError(`Invalid grade "${g}"`);
        if (g === Rating.Manual) return {
          difficulty: d,
          stability: s
        };
        const grade = g;
        if (d === 0 && s === 0) return {
          difficulty: this.init_difficulty(grade),
          stability: this.init_stability(grade)
        };
        if (d < this.bounds.dMin || s < this.bounds.sMin) throw new FSRSValidationError(`Invalid memory state { difficulty: ${d}, stability: ${s} }`);
        r = typeof r === "number" ? r : this.forgetting_curve(t, s);
        const new_s = g === Rating.Again ? this.next_forget_stability(d, s, r) : this.next_recall_stability(d, s, r, grade);
        return {
          difficulty: this.next_difficulty(d, grade),
          stability: new_s
        };
      }
    };
    clipFSRS4Dot5Parameters = (parameters) => {
      return FSRS4Dot5ParameterBounds().slice(0, parameters.length).map(([min, max], index) => clamp(parameters[index] || 0, min, max));
    };
    checkFSRS4Dot5Parameters = (parameters) => {
      const clipped = clipFSRS4Dot5Parameters(Array.from(parameters));
      if (!(parameters.length === FSRS4Dot5_DEFAULT_WEIGHTS.length && clipped.every((value, index) => value === parameters[index]))) throw new FSRSValidationError("Expected FSRS4.5 weights within model bounds.");
      return parameters;
    };
    migrateFSRS4Dot5Parameters = (parameters) => {
      if (!Array.isArray(parameters) || parameters.length === 0) return [...FSRS4Dot5_DEFAULT_WEIGHTS];
      return parameters.slice(0, FSRS4Dot5_DEFAULT_WEIGHTS.length);
    };
    fsrs4Dot5ConfigSchema = defineSchema((value) => {
      if (isObject2(value) && isNumberArray(value.weights)) return { value: { weights: value.weights } };
      return { issues: [{ message: "Expected FSRS4.5 config" }] };
    });
    createFSRS4Dot5Model = (config) => {
      const bounds = FSRS4Dot5_MODEL_BOUNDS;
      const algo = new FSRS4Dot5Algorithm(config.weights, FSRS4Dot5_MODEL_BOUNDS);
      const step = ({ memoryState, rating, elapsedDays, retrievability }) => {
        return algo.next_state(memoryState, elapsedDays, rating, retrievability);
      };
      const nextInterval = (memoryState, desiredRetention) => {
        return algo.next_interval(memoryState.stability, desiredRetention);
      };
      const forgettingCurve = (memoryState, elapsedDays) => {
        return algo.forgetting_curve(elapsedDays, memoryState.stability);
      };
      const forward = ({ history: history2, initialState }) => {
        const states2 = [];
        let memoryState = initialState || null;
        for (const review2 of history2) {
          memoryState = step({
            memoryState,
            rating: review2.rating,
            elapsedDays: review2.deltaT
          });
          states2.push(memoryState);
        }
        return states2;
      };
      return {
        config,
        bounds,
        algorithm: algo,
        step,
        nextInterval,
        forgettingCurve,
        forward
      };
    };
    FSRS4Dot5Model = defineModel({
      name: "fsrs-4dot5",
      schema: {
        config: fsrs4Dot5ConfigSchema,
        memoryState: FSRSMemoryStateSchema
      },
      defaultValue: { memoryState() {
        return {
          stability: 0,
          difficulty: 0
        };
      } },
      create({ config, migrate = true, clip = true, check = true, bypass = false }) {
        if (bypass) return createFSRS4Dot5Model(config);
        let weights = migrate ? migrateFSRS4Dot5Parameters(config.weights) : config.weights;
        if (clip && Array.isArray(weights)) weights = clipFSRS4Dot5Parameters(weights);
        if (check) checkFSRS4Dot5Parameters(weights);
        const $config = fsrs4Dot5ConfigSchema.parse({ weights });
        return createFSRS4Dot5Model(Object.freeze($config));
      }
    });
  }
});

// node_modules/ts-fsrs/dist/models/fsrs-5.mjs
var fsrs_5_exports = {};
__export(fsrs_5_exports, {
  FSRS5Algorithm: () => FSRS5Algorithm,
  FSRS5Model: () => FSRS5Model,
  FSRS5_DECAY: () => FSRS5_DECAY,
  FSRS5_DEFAULT_WEIGHTS: () => FSRS5_DEFAULT_WEIGHTS,
  FSRS5_FACTOR: () => FSRS5_FACTOR,
  FSRS5_MODEL_BOUNDS: () => FSRS5_MODEL_BOUNDS,
  FSRS5_W17_W18_CEILING: () => FSRS5_W17_W18_CEILING,
  checkFSRS5Parameters: () => checkFSRS5Parameters,
  clipFSRS5Parameters: () => clipFSRS5Parameters,
  forgettingCurve: () => forgetting_curve5,
  fsrs5ConfigSchema: () => fsrs5ConfigSchema,
  migrateFSRS5Parameters: () => migrateFSRS5Parameters
});
function forgetting_curve5(elapsed_days, stability) {
  return roundTo(Math.pow(1 + FSRS5_FACTOR * elapsed_days / stability, -FSRS5_DECAY), 8);
}
var FSRS5Algorithm, clipFSRS5Parameters, checkFSRS5Parameters, migrateFSRS5Parameters, fsrs5ConfigSchema, createFSRS5Model, FSRS5Model;
var init_fsrs_5 = __esm({
  "node_modules/ts-fsrs/dist/models/fsrs-5.mjs"() {
    init_schema_utils_DX7uVwiJ();
    init_schema_D7q2J7dh();
    init_error();
    init_constants_YU7EeO_L();
    init_esm();
    FSRS5Algorithm = class {
      weights;
      enableShortTerm;
      bounds;
      constructor(weights, enableShortTerm, bounds) {
        this.weights = weights;
        this.enableShortTerm = enableShortTerm;
        this.bounds = bounds;
        if (!Array.isArray(weights) || weights.length !== 19) throw new FSRSValidationError(`FSRS5Algorithm requires exactly 19 weights, but received ${weights?.length}`);
      }
      init_stability(g) {
        return clamp(this.weights[g - 1], this.bounds.sMin, this.bounds.sMax);
      }
      init_difficulty(g) {
        const w = this.weights;
        const d = w[4] - Math.exp((g - 1) * w[5]) + 1;
        return clamp(roundTo(d, 8), this.bounds.dMin, this.bounds.dMax);
      }
      next_interval(s, desired_retention) {
        if (!Number.isFinite(desired_retention) || desired_retention <= 0 || desired_retention > 1) throw new FSRSValidationError("Requested retention rate should be in the range (0,1]");
        const intervalModifier = roundTo((Math.pow(desired_retention, 1 / -FSRS5_DECAY) - 1) / FSRS5_FACTOR, 8);
        return Math.max(Math.round(s * intervalModifier), 1);
      }
      /**
      * @see https://github.com/open-spaced-repetition/fsrs4anki/issues/697
      */
      linear_damping(delta_d, old_d) {
        return roundTo(delta_d * (10 - old_d) / 9, 8);
      }
      next_difficulty(d, g) {
        const delta_d = -this.weights[6] * (g - 3);
        const next_d = d + this.linear_damping(delta_d, d);
        return clamp(this.mean_reversion(this.init_difficulty(Rating.Easy), next_d), this.bounds.dMin, this.bounds.dMax);
      }
      mean_reversion(init2, current) {
        const w = this.weights;
        return roundTo(w[7] * init2 + (1 - w[7]) * current, 8);
      }
      next_recall_stability(d, s, r, g) {
        const w = this.weights;
        const hard_penalty = Rating.Hard === g ? w[15] : 1;
        const easy_bound = Rating.Easy === g ? w[16] : 1;
        return roundTo(clamp(s * (1 + Math.exp(w[8]) * (11 - d) * Math.pow(s, -w[9]) * (Math.exp((1 - r) * w[10]) - 1) * hard_penalty * easy_bound), this.bounds.sMin, this.bounds.sMax), 8);
      }
      next_forget_stability(d, s, r) {
        const w = this.weights;
        return roundTo(clamp(w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp((1 - r) * w[14]), this.bounds.sMin, this.bounds.sMax), 8);
      }
      next_short_term_stability(s, g) {
        const w = this.weights;
        return roundTo(clamp(s * Math.exp(w[17] * (g - 3 + w[18])), this.bounds.sMin, this.bounds.sMax), 8);
      }
      forgetting_curve = forgetting_curve5;
      next_state(memory_state, t, g, r) {
        const { difficulty: d, stability: s } = memory_state ?? {
          difficulty: 0,
          stability: 0
        };
        if (t < 0) throw new FSRSValidationError(`Invalid delta_t "${t}"`);
        if (g < 0 || g > 4) throw new FSRSValidationError(`Invalid grade "${g}"`);
        if (g === Rating.Manual) return {
          difficulty: d,
          stability: s
        };
        const grade = g;
        if (d === 0 && s === 0) return {
          difficulty: this.init_difficulty(grade),
          stability: this.init_stability(grade)
        };
        if (d < this.bounds.dMin || s < this.bounds.sMin) throw new FSRSValidationError(`Invalid memory state { difficulty: ${d}, stability: ${s} }`);
        r = typeof r === "number" ? r : this.forgetting_curve(t, s);
        let new_s;
        if (t === 0 && this.enableShortTerm) new_s = this.next_short_term_stability(s, grade);
        else if (g === Rating.Again) {
          const s_after_fail = this.next_forget_stability(d, s, r);
          let [w_17, w_18] = [0, 0];
          if (this.enableShortTerm) {
            w_17 = this.weights[17];
            w_18 = this.weights[18];
          }
          const next_s_min = s / Math.exp(w_17 * w_18);
          new_s = clamp(roundTo(next_s_min, 8), this.bounds.sMin, s_after_fail);
        } else new_s = this.next_recall_stability(d, s, r, grade);
        return {
          difficulty: this.next_difficulty(d, grade),
          stability: new_s
        };
      }
    };
    clipFSRS5Parameters = (parameters) => {
      return FSRS5ParameterBounds().slice(0, parameters.length).map(([min, max], index) => clamp(parameters[index] || 0, min, max));
    };
    checkFSRS5Parameters = (parameters) => {
      const clipped = clipFSRS5Parameters(Array.from(parameters));
      if (!(parameters.length === FSRS5_DEFAULT_WEIGHTS.length && clipped.every((value, index) => value === parameters[index]))) throw new FSRSValidationError("Expected FSRS5 weights within model bounds.");
      return parameters;
    };
    migrateFSRS5Parameters = (parameters) => {
      if (!Array.isArray(parameters) || parameters.length === 0) return [...FSRS5_DEFAULT_WEIGHTS];
      if (parameters.length > 19) return parameters.slice(0, 19);
      switch (parameters.length) {
        case 19:
          return Array.from(parameters);
        case 17: {
          const weights = Array.from(parameters);
          weights[4] = roundTo(weights[5] * 2 + weights[4], 8);
          weights[5] = roundTo(Math.log(weights[5] * 3 + 1) / 3, 8);
          weights[6] = roundTo(weights[6] + 0.5, 8);
          return weights.concat([0, 0]);
        }
        default:
          throw new FSRSValidationError(`Invalid parameters length "${parameters.length}", expected 17 or 19.`);
      }
    };
    fsrs5ConfigSchema = defineSchema((value) => {
      if (isObject2(value) && isNumberArray(value.weights) && typeof value.enableShortTerm === "boolean") return { value: {
        weights: value.weights,
        enableShortTerm: value.enableShortTerm
      } };
      return { issues: [{ message: "Expected FSRS5 config" }] };
    });
    createFSRS5Model = (config) => {
      const bounds = FSRS5_MODEL_BOUNDS;
      const algo = new FSRS5Algorithm(config.weights, config.enableShortTerm, FSRS5_MODEL_BOUNDS);
      const step = ({ memoryState, rating, elapsedDays, retrievability }) => {
        return algo.next_state(memoryState, elapsedDays, rating, retrievability);
      };
      const nextInterval = (memoryState, desiredRetention) => {
        return algo.next_interval(memoryState.stability, desiredRetention);
      };
      const forgettingCurve = (memoryState, elapsedDays) => {
        return algo.forgetting_curve(elapsedDays, memoryState.stability);
      };
      const forward = ({ history: history2, initialState }) => {
        const states2 = [];
        let memoryState = initialState || null;
        for (const review2 of history2) {
          memoryState = step({
            memoryState,
            rating: review2.rating,
            elapsedDays: review2.deltaT
          });
          states2.push(memoryState);
        }
        return states2;
      };
      return {
        config,
        bounds,
        algorithm: algo,
        step,
        nextInterval,
        forgettingCurve,
        forward
      };
    };
    FSRS5Model = defineModel({
      name: "fsrs-5",
      schema: {
        config: fsrs5ConfigSchema,
        memoryState: FSRSMemoryStateSchema
      },
      defaultValue: { memoryState() {
        return {
          stability: 0,
          difficulty: 0
        };
      } },
      create({ config, migrate = true, clip = true, check = true, bypass = false }) {
        if (bypass) return createFSRS5Model(config);
        let weights = migrate ? migrateFSRS5Parameters(config.weights) : config.weights;
        if (clip && Array.isArray(weights)) weights = clipFSRS5Parameters(weights);
        if (check) checkFSRS5Parameters(weights);
        const $config = fsrs5ConfigSchema.parse({
          weights,
          enableShortTerm: config.enableShortTerm
        });
        return createFSRS5Model(Object.freeze($config));
      }
    });
  }
});

// node_modules/ts-fsrs/dist/models/fsrs-6.mjs
var fsrs_6_exports = {};
__export(fsrs_6_exports, {
  FSRS6Algorithm: () => FSRS6Algorithm,
  FSRS6Model: () => FSRS6Model,
  FSRS6_DECAY: () => FSRS6_DECAY,
  FSRS6_DEFAULT_WEIGHTS: () => FSRS6_DEFAULT_WEIGHTS,
  FSRS6_MODEL_BOUNDS: () => FSRS6_MODEL_BOUNDS,
  FSRS6_W17_W18_CEILING: () => FSRS6_W17_W18_CEILING,
  checkFSRS6Parameters: () => checkFSRS6Parameters,
  clipFSRS6Parameters: () => clipFSRS6Parameters,
  computeDecayFactor: () => computeDecayFactor,
  decaySchema: () => decaySchema,
  forgettingCurve: () => forgetting_curve,
  fsrs6ConfigSchema: () => fsrs6ConfigSchema,
  migrateFSRS6Parameters: () => migrateFSRS6Parameters
});
var init_fsrs_6 = __esm({
  "node_modules/ts-fsrs/dist/models/fsrs-6.mjs"() {
    init_fsrs_6_Bt0f3F6X();
  }
});

// node_modules/ts-fsrs/dist/models/fsrs-7.mjs
var fsrs_7_exports = {};
__export(fsrs_7_exports, {
  FSRS7Algorithm: () => FSRS7Algorithm,
  FSRS7MemoryStateSchema: () => FSRS7MemoryStateSchema,
  FSRS7Model: () => FSRS7Model,
  FSRS7ParameterBounds: () => FSRS7ParameterBounds,
  FSRS7_DEFAULT_WEIGHTS: () => FSRS7_DEFAULT_WEIGHTS,
  FSRS7_MODEL_BOUNDS: () => FSRS7_MODEL_BOUNDS,
  checkFSRS7Parameters: () => checkFSRS7Parameters,
  clipFSRS7Parameters: () => clipFSRS7Parameters,
  curve: () => curve,
  decaySchema: () => decaySchema2,
  fsrs7ConfigSchema: () => fsrs7ConfigSchema,
  migrateFSRS7Parameters: () => migrateFSRS7Parameters
});
function prepare_fast(w, s) {
  const decay = -clamp(w[23] * Math.pow(s, w[33] - 0.3), 0.01, 0.95);
  return {
    decay,
    scale: (Math.exp(Math.min(Math.log(w[25]) / decay, 60)) - 1) / s
  };
}
function fast_component(t, params) {
  const days = Math.max(t, 0);
  const { decay, scale } = params;
  const base = 1 + scale * days;
  return {
    recall: Math.pow(base, decay),
    derivative: decay * Math.pow(base, decay - 1) * scale
  };
}
function prepare_curve(w, state, bounds) {
  const { sMin: sMin2, sMax, stabilityFastMin, stabilityFastMax, dMin: dMin2, dMax: dMax2 } = bounds;
  const s = clamp(state.stability, sMin2, sMax);
  const sFast = clamp(state.stabilityFast, stabilityFastMin, stabilityFastMax);
  const d = clamp(state.difficulty, dMin2, dMax2);
  const fast = prepare_fast(w, sFast);
  const decay = -clamp(w[24], 0.01, 0.95);
  const scale = (Math.pow(w[26], 1 / decay) - 1) * Math.exp((d - 5) * (w[32] - 0.3)) / s;
  const weight1 = w[27] * Math.pow(sFast, -w[29]);
  const weight2 = w[28] * Math.pow(s, w[30]) * Math.exp((d - 5) * (w[31] - 0.5));
  return {
    fast,
    decay,
    scale,
    weight1,
    weight2,
    total: weight1 + weight2
  };
}
function compute_curve(t, params) {
  const { decay, scale, weight1, weight2, total } = params;
  const days = Math.max(t, 0);
  const fast = fast_component(days, params.fast);
  const base = 1 + scale * days;
  const slow = Math.pow(base, decay);
  const derivative = decay * Math.pow(base, decay - 1) * scale;
  return {
    retrievability: (weight1 * fast.recall + weight2 * slow) / total * 0.99998 + 1e-5,
    derivative: (weight1 * fast.derivative + weight2 * derivative) / total * 0.99998,
    fast: fast.recall,
    slow,
    fastWeight: weight1,
    slowWeight: weight2,
    total
  };
}
function curve(weights, elapsedDays, state) {
  return compute_curve(elapsedDays, prepare_curve(weights, state, FSRS7_MODEL_BOUNDS));
}
function clipFSRS7Parameters(parameters) {
  const clipped = Array.from(parameters);
  if (clipped.length < FSRS7_DEFAULT_WEIGHTS.length) return clipped;
  for (const [index, [min, max]] of FSRS7ParameterBounds().entries()) {
    const low = index > 0 && index < 4 ? Math.max(min, clipped[index - 1]) : index === 26 ? Math.max(min, clipped[25]) : min;
    clipped[index] = clamp(Number.isFinite(clipped[index]) ? clipped[index] : low, low, max);
  }
  return clipped;
}
function checkFSRS7Parameters(parameters) {
  if (parameters.length !== FSRS7_DEFAULT_WEIGHTS.length || !clipFSRS7Parameters(parameters).every((value, index) => value === parameters[index])) throw new FSRSValidationError("Expected FSRS7 weights within model bounds.");
  return parameters;
}
function migrateFSRS7Parameters(parameters) {
  if (!parameters || parameters.length === 0) return [...FSRS7_DEFAULT_WEIGHTS];
  if (parameters.length !== FSRS7_DEFAULT_WEIGHTS.length) throw new FSRSValidationError(`Invalid parameters length "${parameters.length}", expected 34. FSRS-7 requires its own weights; replay review history to migrate memory states.`);
  return Array.from(parameters);
}
function createFSRS7Model(config) {
  const bounds = FSRS7_MODEL_BOUNDS;
  const algorithm = new FSRS7Algorithm(config.weights, bounds);
  return {
    config,
    bounds,
    algorithm,
    step: ({ memoryState, elapsedDays, rating, retrievability }) => algorithm.next_state(memoryState, elapsedDays, rating, retrievability),
    nextInterval: (state, desiredRetention) => algorithm.next_interval(state, desiredRetention),
    forgettingCurve: (state, elapsedDays) => algorithm.curve(elapsedDays, state).retrievability,
    forward({ history: history2, initialState }) {
      const states2 = [];
      let state = initialState ?? null;
      for (const { rating, deltaT } of history2) {
        state = algorithm.next_state(state, deltaT, rating);
        states2.push(state);
      }
      return states2;
    }
  };
}
var FSRS7_MODEL_BOUNDS, sMin, dMin, dMax, FSRS7ParameterBounds, FSRS7_DEFAULT_WEIGHTS, MIN_T, LOG_MIN_T, DR_MIN, DR_MAX, FSRS7Algorithm, decaySchema2, fsrs7ConfigSchema, FSRS7MemoryStateSchema, FSRS7Model;
var init_fsrs_7 = __esm({
  "node_modules/ts-fsrs/dist/models/fsrs-7.mjs"() {
    init_schema_utils_DX7uVwiJ();
    init_error();
    init_esm();
    FSRS7_MODEL_BOUNDS = Object.freeze({
      sMin: 1e-4,
      sMax: 36500,
      stabilityFastMin: 1e-4,
      stabilityFastMax: 36500,
      dMin: 1,
      dMax: 10
    });
    ({ sMin, dMin, dMax } = FSRS7_MODEL_BOUNDS);
    FSRS7ParameterBounds = () => [
      [sMin, 100 / 2],
      [sMin, 100],
      [sMin, 100],
      [sMin, 100],
      [dMin, dMax],
      [1e-3, 4],
      [0.1, 4],
      [0, 4],
      [0, 1.2],
      [0.3, 3],
      [0.01, 1.5],
      [0.1, 1],
      [0, 3.5],
      [0, 1],
      [1, 7],
      [0, 4],
      [0, 2],
      [0.5, 6],
      [1e-3, 1.5],
      [1e-3, 1],
      [0, 5],
      [0, 1],
      [1, 7],
      [0.01, 0.25],
      [0.01, 0.95],
      [0.2, 0.85],
      [0.5, 0.99],
      [0.01, 1],
      [0.1, 1],
      [0, 0.9],
      [0.1, 1.1],
      [0, 1],
      [0, 0.6],
      [0, 0.6]
    ];
    FSRS7_DEFAULT_WEIGHTS = Object.freeze([
      0.1104,
      2.2395,
      3.9221,
      11.7841,
      6.1686,
      0.6457,
      3.6807,
      1.9795,
      0,
      1.3826,
      0.7024,
      0.5999,
      0.8146,
      0.6398,
      1,
      1.3207,
      0.6707,
      3.8668,
      0.4416,
      0.0934,
      1.8631,
      0.6162,
      1.0869,
      0.1567,
      0.0801,
      0.2421,
      0.9464,
      0.1433,
      0.7145,
      0,
      0.5667,
      0.3734,
      0.5333,
      0.3048
    ]);
    MIN_T = 1 / 86400;
    LOG_MIN_T = Math.log(MIN_T);
    DR_MIN = 1e-4;
    DR_MAX = 0.9999;
    FSRS7Algorithm = class {
      weights;
      bounds;
      logSMax;
      constructor(weights, bounds) {
        this.weights = weights;
        this.bounds = bounds;
        if (!Array.isArray(weights) || weights.length !== 34 || !weights.every(Number.isFinite)) throw new FSRSValidationError("FSRS7Algorithm requires exactly 34 finite weights");
        this.logSMax = Math.log(bounds.sMax);
      }
      init_stability(grade) {
        return clamp(this.weights[grade - 1], this.bounds.sMin, this.bounds.sMax);
      }
      init_difficulty(grade) {
        const w = this.weights;
        return w[4] - Math.exp(w[5] * (grade - 1)) + 1;
      }
      /**
      * Retrievability and its elapsed-day derivative, plus the raw trace recalls
      * and the unnormalised weights mixing them.
      */
      curve(t, state) {
        return compute_curve(t, prepare_curve(this.weights, state, this.bounds));
      }
      /** Raw fractional days for retention in (0,1); rates >= 0.9999 yield zero. */
      next_interval(state, desiredRetention) {
        const { sMin: sMin2, sMax, stabilityFastMin, stabilityFastMax } = this.bounds;
        if (!Number.isFinite(desiredRetention) || desiredRetention <= 0 || desiredRetention >= 1) throw new FSRSValidationError("Desired retention rate should be in the range (0,1)");
        const target = clamp(desiredRetention, DR_MIN, DR_MAX);
        if (target >= 0.9999) return 0;
        const s = clamp(state.stability, sMin2, sMax);
        const sFast = clamp(state.stabilityFast, stabilityFastMin, stabilityFastMax);
        const maxStability = Math.max(s, sFast);
        const params = prepare_curve(this.weights, state, this.bounds);
        let logT = Math.log(maxStability);
        for (let i = 0; i < 7; i++) {
          logT = clamp(logT, LOG_MIN_T, this.logSMax);
          const t = clamp(Math.exp(logT), MIN_T, sMax);
          const { retrievability, derivative } = compute_curve(t, params);
          logT -= clamp((retrievability - target) / Math.min(derivative * t, -1e-12), -4, 4);
          if (!Number.isFinite(logT)) break;
        }
        const interval = clamp(Math.exp(logT), 0, sMax);
        if (Math.abs(compute_curve(interval, params).retrievability - target) <= 1e-3) return interval;
        let low = 0;
        let high = Math.min(Math.max(maxStability, 1), sMax);
        while (compute_curve(high, params).retrievability > target && high < sMax) high = Math.min(high * 2, sMax);
        for (let i = 0; i < 50; i++) {
          const mid = (low + high) / 2;
          if (compute_curve(mid, params).retrievability > target) low = mid;
          else high = mid;
        }
        return (low + high) / 2;
      }
      next_stability(s, d, r, grade, start) {
        const w = this.weights;
        const fail = w[start + 3] * (Math.pow(s + 1, w[start + 4]) - 1) * Math.exp((1 - r) * w[start + 5]);
        const pls = Math.min(s, fail);
        if (grade === Rating.Again) return pls;
        const hardPenalty = grade === Rating.Hard ? w[start + 6] : 1;
        const easyBonus = grade === Rating.Easy ? w[start + 7] : 1;
        const increase = Math.exp(w[start] - 1.5) * (11 - d) * Math.pow(s, -w[start + 1]) * (Math.exp((1 - r) * w[start + 2]) - 1) * hardPenalty * easyBonus + 1;
        return Math.max(pls, s * increase);
      }
      next_state(memoryState, elapsedDays, rating, retrievability) {
        const { sMin: sMin2, sMax, stabilityFastMin, stabilityFastMax, dMin: dMin2, dMax: dMax2 } = this.bounds;
        if (!Number.isSafeInteger(rating) || rating < Rating.Manual || rating > Rating.Easy) throw new FSRSValidationError(`Invalid grade "${rating}"`);
        const state = memoryState === null ? {
          stability: 0,
          stabilityFast: 0,
          difficulty: 0
        } : memoryState;
        if (rating === Rating.Manual) return {
          stability: state.stability,
          stabilityFast: state.stabilityFast,
          difficulty: state.difficulty
        };
        const grade = rating;
        if (state.stability === 0 && state.stabilityFast === 0 && state.difficulty === 0) {
          const stability2 = this.init_stability(grade);
          return {
            stability: clamp(roundTo(stability2, 8), sMin2, sMax),
            stabilityFast: clamp(roundTo(stability2 * 0.8, 8), stabilityFastMin, stabilityFastMax),
            difficulty: clamp(roundTo(this.init_difficulty(grade), 8), dMin2, dMax2)
          };
        }
        if (state.stability <= 0 || state.stabilityFast <= 0) throw new FSRSValidationError("Invalid FSRS7 memory state: both stabilities must be positive");
        if (retrievability !== void 0 && (!Number.isFinite(retrievability) || retrievability <= 0 || retrievability >= 1)) throw new FSRSValidationError("Retrievability should be in the range (0,1)");
        const s = clamp(state.stability, sMin2, sMax);
        const sFast = clamp(state.stabilityFast, stabilityFastMin, stabilityFastMax);
        const d = clamp(state.difficulty, dMin2, dMax2);
        const r = retrievability ?? compute_curve(elapsedDays, prepare_curve(this.weights, state, this.bounds)).retrievability;
        const stability = this.next_stability(s, d, r, grade, 7);
        let stabilityFast = this.next_stability(sFast, d, fast_component(elapsedDays, prepare_fast(this.weights, sFast)).recall, grade, 15);
        if (grade === Rating.Again) stabilityFast = Math.min(stabilityFast, stability * 0.8);
        let deltaD = -this.weights[6] * (grade - 3);
        if (grade === Rating.Again) deltaD *= r + 0.1;
        const difficulty = 0.01 * this.init_difficulty(Rating.Easy) + 0.99 * (d + (10 - d) * deltaD / 9);
        return {
          stability: clamp(roundTo(stability, 8), sMin2, sMax),
          stabilityFast: clamp(roundTo(stabilityFast, 8), stabilityFastMin, stabilityFastMax),
          difficulty: clamp(roundTo(difficulty, 8), dMin2, dMax2)
        };
      }
    };
    decaySchema2 = defineSchema((value) => {
      if (isFiniteNumber(value) && value >= 0.01 && value <= 0.95) return { value };
      return { issues: [{ message: "Expected finite decay in the range [0.01, 0.95]" }] };
    });
    fsrs7ConfigSchema = defineSchema((value) => {
      if (isObject2(value) && isNumberArray(value.weights) && value.weights.length === FSRS7_DEFAULT_WEIGHTS.length) return { value: { weights: value.weights } };
      return { issues: [{ message: `Expected FSRS7 config with exactly ${FSRS7_DEFAULT_WEIGHTS.length} finite weights` }] };
    });
    FSRS7MemoryStateSchema = defineSchema((value) => {
      if (isObject2(value) && isFiniteNumber(value.stability) && isFiniteNumber(value.stabilityFast) && isFiniteNumber(value.difficulty)) return { value: {
        stability: value.stability,
        stabilityFast: value.stabilityFast,
        difficulty: value.difficulty
      } };
      return { issues: [{ message: "Expected FSRS7 memory state with finite stability, stabilityFast and difficulty" }] };
    });
    FSRS7Model = defineModel({
      name: "fsrs-7",
      schema: {
        config: fsrs7ConfigSchema,
        memoryState: FSRS7MemoryStateSchema
      },
      defaultValue: { memoryState() {
        return {
          stability: 0,
          stabilityFast: 0,
          difficulty: 0
        };
      } },
      create({ config, migrate = true, clip = true, check = true, bypass = false }) {
        if (bypass) return createFSRS7Model(config);
        let weights = migrate ? migrateFSRS7Parameters(config.weights) : config.weights;
        if (clip && Array.isArray(weights)) weights = clipFSRS7Parameters(weights);
        if (check) checkFSRS7Parameters(weights);
        return createFSRS7Model(Object.freeze(fsrs7ConfigSchema.parse({ weights })));
      }
    });
  }
});

// node_modules/ts-fsrs/dist/index.mjs
function createRuntimeDefaultSchedulerDefinition(model) {
  return defineScheduler({
    model,
    chrono: dateChrono
  }).use(...defaultSchedulerMiddlewares);
}
async function getSchedulerPreset(version2) {
  const resolvedVersion = version2 ?? "FSRS-7";
  if (!Object.hasOwn(schedulerPresetLoaders, resolvedVersion)) throw new FSRSValidationError(`Unsupported FSRS version "${version2}"`);
  let preset = schedulerPresetCache.get(resolvedVersion);
  if (!preset) {
    preset = schedulerPresetLoaders[resolvedVersion]().then(({ model, migrateParameters }) => ({
      definition: createRuntimeDefaultSchedulerDefinition(model),
      migrateParameters
    }));
    schedulerPresetCache.set(resolvedVersion, preset);
  }
  return preset;
}
async function DefaultScheduler(options = {}) {
  const version2 = options.version ?? "FSRS-7";
  const isFSRS7 = version2 === "FSRS-7";
  const preset = await getSchedulerPreset(version2);
  const { weights, enableShortTerm = true, desiredRetention = 0.9, learningSteps = defaultLearningSteps, relearningSteps = defaultRelearningSteps, allowModelOverride = isFSRS7, enableFuzz = false, maximumInterval = DEFAULT_MAXIMUM_INTERVAL } = options;
  const migratedWeights = preset.migrateParameters(weights ? Array.from(weights) : void 0, relearningSteps.length, enableShortTerm);
  return preset.definition.create({ config: {
    fractionalDays: isFSRS7,
    weights: migratedWeights,
    enableShortTerm,
    numRelearningSteps: relearningSteps.length,
    desiredRetention,
    learningSteps: Array.from(learningSteps),
    relearningSteps: Array.from(relearningSteps),
    graduatingInterval: options.graduatingInterval,
    allowModelOverride,
    enableFuzz,
    maximumInterval,
    clearStatsOnForget: options.clearStatsOnForget
  } });
}
var Grades, version, FSRSVersion, S_MIN, S_MAX, defaultSchedulerMiddlewares, schedulerPresetLoaders, schedulerPresetCache;
var init_dist = __esm({
  "node_modules/ts-fsrs/dist/index.mjs"() {
    init_error();
    init_middlewares_DSIyRr_E();
    init_fsrs_6_Bt0f3F6X();
    init_esm();
    init_date();
    Grades = Object.freeze([
      Rating.Again,
      Rating.Hard,
      Rating.Good,
      Rating.Easy
    ]);
    version = "6.0.0";
    FSRSVersion = `v${version}`;
    S_MIN = FSRS6_MODEL_BOUNDS.sMin;
    S_MAX = FSRS6_MODEL_BOUNDS.sMax;
    defaultSchedulerMiddlewares = [
      schedulerDesiredRetentionMiddleware,
      schedulerFuzzingMiddleware,
      schedulerStatsMiddleware,
      schedulerScheduledDaysMiddleware,
      schedulerLearningStepsMiddleware,
      schedulerMaximumIntervalMiddleware,
      schedulerMonotonicIntervalMiddleware
    ];
    schedulerPresetLoaders = {
      "FSRS-3": async () => {
        const { FSRS3Model: FSRS3Model2, migrateFSRS3Parameters: migrateFSRS3Parameters2 } = await Promise.resolve().then(() => (init_fsrs_3(), fsrs_3_exports));
        return {
          model: FSRS3Model2,
          migrateParameters: migrateFSRS3Parameters2
        };
      },
      "FSRS-4": async () => {
        const { FSRS4Model: FSRS4Model2, migrateFSRS4Parameters: migrateFSRS4Parameters2 } = await Promise.resolve().then(() => (init_fsrs_4(), fsrs_4_exports));
        return {
          model: FSRS4Model2,
          migrateParameters: migrateFSRS4Parameters2
        };
      },
      "FSRS-4.5": async () => {
        const { FSRS4Dot5Model: FSRS4Dot5Model2, migrateFSRS4Dot5Parameters: migrateFSRS4Dot5Parameters2 } = await Promise.resolve().then(() => (init_fsrs_4dot5(), fsrs_4dot5_exports));
        return {
          model: FSRS4Dot5Model2,
          migrateParameters: migrateFSRS4Dot5Parameters2
        };
      },
      "FSRS-5": async () => {
        const { FSRS5Model: FSRS5Model2, migrateFSRS5Parameters: migrateFSRS5Parameters2 } = await Promise.resolve().then(() => (init_fsrs_5(), fsrs_5_exports));
        return {
          model: FSRS5Model2,
          migrateParameters: migrateFSRS5Parameters2
        };
      },
      "FSRS-6": async () => {
        const { FSRS6Model: FSRS6Model2, migrateFSRS6Parameters: migrateFSRS6Parameters2 } = await Promise.resolve().then(() => (init_fsrs_6(), fsrs_6_exports));
        return {
          model: FSRS6Model2,
          migrateParameters: migrateFSRS6Parameters2
        };
      },
      "FSRS-7": async () => {
        const { FSRS7Model: FSRS7Model2, migrateFSRS7Parameters: migrateFSRS7Parameters2 } = await Promise.resolve().then(() => (init_fsrs_7(), fsrs_7_exports));
        return {
          model: FSRS7Model2,
          migrateParameters: migrateFSRS7Parameters2
        };
      }
    };
    schedulerPresetCache = /* @__PURE__ */ new Map();
  }
});

// src/scheduler.js
import { createHash as createHash2 } from "node:crypto";
function configHash(config) {
  return createHash2("sha256").update(canonicalJson(config)).digest("hex");
}
async function makeScheduler(config) {
  return DefaultScheduler(config.scheduler);
}
function serializeFsrs(value) {
  return JSON.parse(JSON.stringify(value));
}
function deserializeCard(card) {
  return {
    ...card,
    dueAt: new Date(card.dueAt),
    lastReviewAt: card.lastReviewAt ? new Date(card.lastReviewAt) : null
  };
}
function ratingValue(value) {
  const normalized = String(value).toLowerCase();
  const ratings2 = {
    again: Rating.Again,
    hard: Rating.Hard,
    good: Rating.Good,
    easy: Rating.Easy
  };
  if (!(normalized in ratings2))
    throw new Error("rating must be again, hard, good, or easy");
  return ratings2[normalized];
}
var DEFAULT_CONFIG;
var init_scheduler = __esm({
  "src/scheduler.js"() {
    init_dist();
    init_store();
    DEFAULT_CONFIG = {
      schemaVersion: 1,
      scheduler: {
        version: "FSRS-7",
        desiredRetention: 0.9,
        enableShortTerm: true,
        learningSteps: ["1m", "10m"],
        relearningSteps: ["10m"],
        enableFuzz: false,
        maximumInterval: 36500
      }
    };
  }
});

// src/engine.js
import path4 from "node:path";
import { access as access2, cp, mkdir as mkdir2 } from "node:fs/promises";
import { randomUUID as randomUUID2 } from "node:crypto";
import { fileURLToPath } from "node:url";
async function exists2(candidate) {
  try {
    await access2(candidate);
    return true;
  } catch {
    return false;
  }
}
async function openVault(start = process.cwd(), { allowCreate = false } = {}) {
  let root = await findVaultRoot(start);
  if (!root) {
    if (!allowCreate)
      throw new Error(
        `No vault found at or above ${path4.resolve(start)}. Run init there, or point at a folder containing .obsidian, .git, or Learning/.srs/config.json.`
      );
    root = path4.resolve(start);
  }
  const paths = learningPaths(root);
  const config = await readJson(paths.config, DEFAULT_CONFIG);
  return { root, paths, config };
}
async function definitions(ctx) {
  const result = await scanCards(ctx.root);
  if (result.errors.length) throw new Error(result.errors.join("\n"));
  return result.cards;
}
async function loadStates(paths) {
  const files = await listJsonFiles(paths.cards);
  return Promise.all(files.map((file) => readJson(file)));
}
function registeredState(card, event, fsrs, config) {
  return {
    schemaVersion: 1,
    cardId: card.id,
    contentHash: card.contentHash,
    source: { file: card.file, line: card.line },
    revision: event.revision,
    throughEvent: event.eventId,
    scheduler: { ...config.scheduler, configHash: configHash(config) },
    fsrs: serializeFsrs(fsrs)
  };
}
async function makeRegistration(card, previous, config, now2, scheduler, kind) {
  const revision = (previous?.revision ?? 0) + 1;
  const event = {
    schemaVersion: 1,
    eventId: randomUUID2(),
    type: kind,
    cardId: card.id,
    occurredAt: now2.toISOString(),
    revision,
    parentEventId: previous?.throughEvent ?? null,
    contentHash: card.contentHash,
    source: { file: card.file, line: card.line }
  };
  const fsrs = previous ? previous.fsrs : await scheduler.newCard({ cardId: card.id, now: now2 });
  return { event, state: registeredState(card, event, fsrs, config) };
}
async function init(ctx, { skills = true, force = false } = {}) {
  await ensureStore(ctx.paths);
  if (!await readJson(ctx.paths.config, null))
    await writeJsonAtomic(ctx.paths.config, DEFAULT_CONFIG);
  const installedSkills = [];
  const skippedSkills = [];
  if (skills) {
    const skillsRoot = path4.join(ctx.root, ".agents", "skills");
    await mkdir2(skillsRoot, { recursive: true });
    for (const name of VAULT_SKILLS) {
      const target = path4.join(skillsRoot, name);
      if (await exists2(target) && !force) {
        skippedSkills.push(name);
        continue;
      }
      await cp(path4.join(SKILL_TEMPLATES, name), target, {
        recursive: true,
        force: true
      });
      installedSkills.push(name);
    }
  }
  return {
    initialized: path4.relative(ctx.root, ctx.paths.store),
    scheduler: DEFAULT_CONFIG.scheduler.version,
    installedSkills,
    skippedSkills
  };
}
async function validate(ctx) {
  const result = await scanCards(ctx.root);
  if (result.errors.length) throw new Error(result.errors.join("\n"));
  return { valid: true, cards: result.cards.length };
}
async function list(ctx) {
  const cards = await definitions(ctx);
  return cards.map(
    ({ reference_answer: _answer, rubric: _rubric, ...card }) => card
  );
}
async function scan(ctx) {
  const cards = await definitions(ctx);
  const scheduler = await makeScheduler(ctx.config);
  const now2 = /* @__PURE__ */ new Date();
  const changes = [];
  await withStoreLock(ctx.paths, async () => {
    for (const card of cards) {
      const previous = await readJson(stateFile(ctx.paths, card.id), null);
      if (previous?.contentHash === card.contentHash) continue;
      const kind = previous ? "card_content_changed" : "card_registered";
      const { event, state } = await makeRegistration(
        card,
        previous,
        ctx.config,
        now2,
        scheduler,
        kind
      );
      await appendEvent(ctx.paths, event);
      await writeJsonAtomic(stateFile(ctx.paths, card.id), state);
      changes.push({ cardId: card.id, type: kind, revision: state.revision });
    }
  });
  return { scanned: cards.length, changes };
}
async function dueWithDefinitions(ctx, now2 = Date.now()) {
  const cards = await definitions(ctx);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const states2 = await loadStates(ctx.paths);
  const due2 = states2.filter(
    (state) => byId.has(state.cardId) && new Date(state.fsrs.dueAt).getTime() <= now2
  ).sort(
    (a, b) => new Date(a.fsrs.dueAt) - new Date(b.fsrs.dueAt) || a.cardId.localeCompare(b.cardId)
  );
  return { due: due2, byId };
}
function parseLimit(limit, fallback) {
  if (limit === void 0 || limit === null) return fallback;
  const value = Number(limit);
  if (!Number.isInteger(value) || value < 0)
    throw new Error("limit must be a non-negative integer");
  return value;
}
async function due(ctx, { limit } = {}) {
  const { due: states2, byId } = await dueWithDefinitions(ctx);
  return states2.slice(0, parseLimit(limit, states2.length)).map((state) => {
    const card = byId.get(state.cardId);
    return {
      cardId: card.id,
      type: card.type,
      tags: card.tags,
      prompt: card.prompt,
      dueAt: state.fsrs.dueAt,
      revision: state.revision
    };
  });
}
async function deck(ctx, { limit } = {}) {
  const { due: states2, byId } = await dueWithDefinitions(ctx);
  return {
    cards: states2.slice(0, parseLimit(limit, states2.length)).map((state) => {
      const card = byId.get(state.cardId);
      return {
        id: card.id,
        type: card.type,
        tags: card.tags,
        front: card.prompt,
        back: card.reference_answer,
        rubric: card.rubric,
        source: card.source,
        revision: state.revision,
        dueAt: state.fsrs.dueAt
      };
    })
  };
}
async function next(ctx) {
  const { due: states2, byId } = await dueWithDefinitions(ctx);
  if (!states2.length) return { card: null };
  const card = byId.get(states2[0].cardId);
  return {
    card: {
      id: card.id,
      type: card.type,
      tags: card.tags,
      prompt: card.prompt,
      rubric: card.rubric,
      source: card.source
    },
    revision: states2[0].revision,
    dueAt: states2[0].fsrs.dueAt
  };
}
async function review(ctx, input, { requireRevision = false } = {}) {
  if (!input || typeof input !== "object")
    throw new Error("review requires a JSON object");
  if (typeof input.cardId !== "string") throw new Error("cardId is required");
  if (requireRevision && !Number.isInteger(input.expectedRevision))
    throw new Error("expectedRevision is required");
  const cards = await definitions(ctx);
  const card = cards.find((candidate) => candidate.id === input.cardId);
  if (!card) throw new Error(`Unknown card ${input.cardId}`);
  const now2 = input.occurredAt ? new Date(input.occurredAt) : /* @__PURE__ */ new Date();
  if (Number.isNaN(now2.getTime()))
    throw new Error("occurredAt must be an ISO date");
  const grade = ratingValue(input.rating);
  let result;
  await withStoreLock(ctx.paths, async () => {
    const previous = await readJson(stateFile(ctx.paths, card.id), null);
    if (!previous)
      throw new Error(`Card ${card.id} is not registered; run cards scan`);
    if (previous.contentHash !== card.contentHash)
      throw new Error(
        `Card ${card.id} changed; run cards scan before reviewing it`
      );
    if (input.expectedRevision !== void 0 && input.expectedRevision !== previous.revision)
      throw new Error(
        `Revision conflict: expected ${input.expectedRevision}, found ${previous.revision}`
      );
    const scheduler = await makeScheduler(ctx.config);
    const reviewed = await scheduler.review({
      card: deserializeCard(previous.fsrs),
      grade,
      now: now2
    });
    const event = {
      schemaVersion: 1,
      eventId: randomUUID2(),
      type: "review_recorded",
      cardId: card.id,
      occurredAt: now2.toISOString(),
      revision: previous.revision + 1,
      parentEventId: previous.throughEvent,
      contentHash: card.contentHash,
      rating: String(input.rating).toLowerCase(),
      response: input.response ?? null,
      assessment: input.assessment ?? null,
      revlog: serializeFsrs(reviewed.revlog)
    };
    const state = registeredState(card, event, reviewed.card, ctx.config);
    await appendEvent(ctx.paths, event);
    await writeJsonAtomic(stateFile(ctx.paths, card.id), state);
    result = {
      cardId: card.id,
      rating: event.rating,
      revision: state.revision,
      dueAt: state.fsrs.dueAt,
      eventId: event.eventId
    };
  });
  return result;
}
async function replay(ctx) {
  const cards = await definitions(ctx);
  const byId = new Map(cards.map((card) => [card.id, card]));
  const files = await listJsonFiles(ctx.paths.events);
  const events = await Promise.all(files.map((file) => readJson(file)));
  events.sort(
    (a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.eventId.localeCompare(b.eventId)
  );
  const states2 = /* @__PURE__ */ new Map();
  const scheduler = await makeScheduler(ctx.config);
  for (const event of events) {
    const card = byId.get(event.cardId);
    if (!card)
      throw new Error(
        `Event ${event.eventId} references missing card ${event.cardId}`
      );
    const previous = states2.get(card.id);
    if ((previous?.throughEvent ?? null) !== event.parentEventId)
      throw new Error(
        `Fork or missing event before ${event.eventId} for ${card.id}`
      );
    if ((previous?.revision ?? 0) + 1 !== event.revision)
      throw new Error(`Invalid revision in ${event.eventId}`);
    if (event.type === "card_registered" || event.type === "card_content_changed") {
      const fsrs = previous ? previous.fsrs : await scheduler.newCard({
        cardId: card.id,
        now: new Date(event.occurredAt)
      });
      states2.set(
        card.id,
        registeredState(
          {
            ...card,
            contentHash: event.contentHash,
            file: event.source.file,
            line: event.source.line
          },
          event,
          fsrs,
          ctx.config
        )
      );
    } else if (event.type === "review_recorded") {
      if (!previous)
        throw new Error(`Review ${event.eventId} occurs before registration`);
      const reviewed = await scheduler.review({
        card: deserializeCard(previous.fsrs),
        grade: ratingValue(event.rating),
        now: new Date(event.occurredAt)
      });
      states2.set(
        card.id,
        registeredState(
          {
            ...card,
            contentHash: previous.contentHash,
            file: previous.source.file,
            line: previous.source.line
          },
          event,
          reviewed.card,
          ctx.config
        )
      );
    } else throw new Error(`Unknown event type ${event.type}`);
  }
  return { states: states2, eventCount: events.length };
}
async function projectionDrift(ctx, states2) {
  const drift = [];
  for (const [cardId, expected] of states2) {
    const current = await readJson(stateFile(ctx.paths, cardId), null);
    if (canonicalJson(current) !== canonicalJson(expected)) drift.push(cardId);
  }
  for (const state of await loadStates(ctx.paths))
    if (!states2.has(state.cardId)) drift.push(state.cardId);
  return [...new Set(drift)];
}
async function rebuild(ctx, { check = false } = {}) {
  const { states: states2, eventCount } = await replay(ctx);
  const drift = await projectionDrift(ctx, states2);
  if (check && drift.length)
    throw new Error(`Projection drift: ${drift.join(", ")}`);
  if (!check)
    await withStoreLock(ctx.paths, async () => {
      for (const [cardId, expected] of states2)
        await writeJsonAtomic(stateFile(ctx.paths, cardId), expected);
    });
  return {
    events: eventCount,
    cards: states2.size,
    drift,
    mode: check ? "check" : "write"
  };
}
async function status(ctx) {
  const { due: states2 } = await dueWithDefinitions(ctx);
  const registered = await loadStates(ctx.paths);
  return {
    registered: registered.length,
    due: states2.length,
    nextDueAt: states2[0]?.fsrs.dueAt ?? null
  };
}
async function doctor(ctx) {
  const cardScan = await scanCards(ctx.root);
  if (cardScan.errors.length) throw new Error(cardScan.errors.join("\n"));
  const { states: states2, eventCount } = await replay(ctx);
  const drift = await projectionDrift(ctx, states2);
  if (drift.length) throw new Error(`Projection drift: ${drift.join(", ")}`);
  return {
    healthy: true,
    authoredCards: cardScan.cards.length,
    registeredCards: states2.size,
    events: eventCount
  };
}
async function history(ctx, cardId) {
  if (!cardId) throw new Error("history requires a card id");
  const files = await listJsonFiles(ctx.paths.events);
  return (await Promise.all(files.map((file) => readJson(file)))).filter((event) => event.cardId === cardId).sort((a, b) => a.revision - b.revision);
}
var SKILL_TEMPLATES, VAULT_SKILLS;
var init_engine = __esm({
  "src/engine.js"() {
    init_cards();
    init_paths();
    init_scheduler();
    init_store();
    SKILL_TEMPLATES = fileURLToPath(
      new URL("../skills", import.meta.url)
    );
    VAULT_SKILLS = ["author-learning-cards", "study-topic"];
  }
});

// src/mcp.js
var mcp_exports = {};
__export(mcp_exports, {
  TOOLS: () => TOOLS,
  callTool: () => callTool,
  handle: () => handle,
  serve: () => serve,
  vaultStart: () => vaultStart
});
import path5 from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath as fileURLToPath2 } from "node:url";
import { createInterface } from "node:readline";
function insidePackage(candidate) {
  const relative = path5.relative(PACKAGE_ROOT, path5.resolve(candidate));
  return !relative.startsWith("..") && !path5.isAbsolute(relative);
}
async function vaultStart(input, session) {
  if (input.vault) return input.vault;
  if (process.env.LEARNING_SRS_VAULT) return process.env.LEARNING_SRS_VAULT;
  const candidates = [
    ...await session?.roots() ?? [],
    process.env.CLAUDE_PROJECT_DIR,
    process.cwd()
  ].filter(Boolean);
  const start = candidates.find((candidate) => !insidePackage(candidate));
  if (!start)
    throw new Error(
      "Could not tell which vault to use: pass `vault`, or set LEARNING_SRS_VAULT."
    );
  return start;
}
async function callTool(name, input = {}, session) {
  const tool = TOOLS.find((candidate) => candidate.name === name);
  if (!tool)
    throw Object.assign(new Error(`Unknown tool ${name}`), { code: -32602 });
  const ctx = await openVault(await vaultStart(input, session), {
    allowCreate: tool.create === true
  });
  return tool.run(ctx, input);
}
function toolListing() {
  return TOOLS.map(({ name, description, inputSchema, readOnly }) => ({
    name,
    description,
    inputSchema,
    annotations: { readOnlyHint: readOnly === true }
  }));
}
async function handle(message, session) {
  const { id, method, params = {} } = message;
  if (method === "initialize") {
    session?.setClientCapabilities(params.capabilities ?? {});
    const requested = params.protocolVersion;
    return {
      protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "learning-srs", version: pkg.version },
      instructions: "Spaced-repetition store for a Markdown/Obsidian vault. Use next_cards to fetch due cards, quiz the learner without revealing the back, then submit_review once per answer with the card's revision. Never edit Learning/.srs files by hand."
    };
  }
  if (method === "ping") return {};
  if (method === "notifications/roots/list_changed") {
    session?.forgetRoots();
    return void 0;
  }
  if (method === "tools/list") return { tools: toolListing() };
  if (method === "tools/call") {
    try {
      const result = await callTool(
        params.name,
        params.arguments ?? {},
        session
      );
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        structuredContent: Array.isArray(result) ? { items: result } : result
      };
    } catch (error) {
      if (error.code === -32602) throw error;
      return {
        content: [{ type: "text", text: `Error: ${error.message}` }],
        isError: true
      };
    }
  }
  if (id === void 0) return void 0;
  throw Object.assign(new Error(`Method not found: ${method}`), {
    code: -32601
  });
}
function createSession(write) {
  let capabilities = {};
  let cachedRoots = null;
  let nextId = 1;
  const pending = /* @__PURE__ */ new Map();
  return {
    setClientCapabilities(value) {
      capabilities = value;
    },
    forgetRoots() {
      cachedRoots = null;
    },
    async roots() {
      if (!capabilities.roots) return [];
      if (!cachedRoots)
        cachedRoots = this.request("roots/list").then(
          (result) => (result?.roots ?? []).map((root) => root.uri).filter(
            (uri) => typeof uri === "string" && uri.startsWith("file:")
          ).map((uri) => fileURLToPath2(uri))
        ).catch(() => []);
      return cachedRoots;
    },
    request(method, params) {
      const id = `learning-srs-${nextId++}`;
      write({ jsonrpc: "2.0", id, method, ...params ? { params } : {} });
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`${method} timed out`));
        }, ROOTS_TIMEOUT_MS);
        pending.set(id, { resolve, reject, timer });
      });
    },
    // Returns true when the message answered one of our requests.
    settle(message) {
      const waiter = pending.get(message.id);
      if (!waiter || message.method !== void 0) return false;
      pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
      return true;
    }
  };
}
function serve(input = process.stdin, output = process.stdout) {
  const write = (payload) => output.write(`${JSON.stringify(payload)}
`);
  const session = createSession(write);
  let queue = Promise.resolve();
  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on("line", (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      write({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" }
      });
      return;
    }
    if (session.settle(message)) return;
    queue = queue.then(async () => {
      const isRequest = message.id !== void 0 && message.id !== null;
      try {
        const result = await handle(message, session);
        if (isRequest) write({ jsonrpc: "2.0", id: message.id, result });
      } catch (error) {
        if (isRequest)
          write({
            jsonrpc: "2.0",
            id: message.id,
            error: { code: error.code ?? -32603, message: error.message }
          });
      }
    });
  });
  return new Promise((resolve) => lines.on("close", () => queue.then(resolve)));
}
var pkg, SUPPORTED_PROTOCOLS, PACKAGE_ROOT, ROOTS_TIMEOUT_MS, vaultProperty, objectSchema, TOOLS;
var init_mcp = __esm({
  "src/mcp.js"() {
    init_engine();
    pkg = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8")
    );
    SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
    PACKAGE_ROOT = fileURLToPath2(new URL("..", import.meta.url));
    ROOTS_TIMEOUT_MS = 3e3;
    vaultProperty = {
      vault: {
        type: "string",
        description: "Absolute path inside the vault. Defaults to LEARNING_SRS_VAULT, then the client's workspace roots, then CLAUDE_PROJECT_DIR, then the server's working directory."
      }
    };
    objectSchema = (properties = {}, required = []) => ({
      type: "object",
      properties: { ...properties, ...vaultProperty },
      required,
      additionalProperties: false
    });
    TOOLS = [
      {
        name: "status",
        description: "Count registered and due learning cards and give the next due time.",
        inputSchema: objectSchema(),
        readOnly: true,
        run: (ctx) => status(ctx)
      },
      {
        name: "next_cards",
        description: "Return up to `limit` due cards with front, back, rubric, source, and the revision to pass back to submit_review. Show the learner only the front until they answer.",
        inputSchema: objectSchema({
          limit: { type: "integer", minimum: 0, default: 10 }
        }),
        readOnly: true,
        run: (ctx, input) => deck(ctx, { limit: input.limit ?? 10 })
      },
      {
        name: "submit_review",
        description: "Record one graded review as an immutable event and reschedule the card. Call once per answer, immediately; a revision conflict means fetch next_cards again.",
        inputSchema: objectSchema(
          {
            cardId: { type: "string" },
            rating: { type: "string", enum: ["again", "hard", "good", "easy"] },
            expectedRevision: {
              type: "integer",
              description: "The revision returned by next_cards for this card."
            },
            response: {
              type: "string",
              description: "The learner's exact unaided answer."
            },
            assessment: {
              type: "string",
              description: "Concise assessment against the rubric."
            },
            occurredAt: { type: "string", description: "ISO time; default now." }
          },
          ["cardId", "rating", "expectedRevision"]
        ),
        run: (ctx, input) => {
          const { vault: _vault, ...review2 } = input;
          return review(ctx, review2, { requireRevision: true });
        }
      },
      {
        name: "scan_cards",
        description: "Register new or changed learning-card blocks. Run after authoring or editing cards and before a study session.",
        inputSchema: objectSchema(),
        run: (ctx) => scan(ctx)
      },
      {
        name: "validate_cards",
        description: "Validate every learning-card block in the vault.",
        inputSchema: objectSchema(),
        readOnly: true,
        run: (ctx) => validate(ctx)
      },
      {
        name: "list_cards",
        description: "List authored cards without answers or rubrics.",
        inputSchema: objectSchema(),
        readOnly: true,
        run: (ctx) => list(ctx)
      },
      {
        name: "history",
        description: "Return the event history for one card.",
        inputSchema: objectSchema({ cardId: { type: "string" } }, ["cardId"]),
        readOnly: true,
        run: (ctx, input) => history(ctx, input.cardId)
      },
      {
        name: "check",
        description: "Replay the event log and verify the committed projections match it (detects Git forks and drift).",
        inputSchema: objectSchema(),
        readOnly: true,
        run: (ctx) => doctor(ctx)
      },
      {
        name: "init_vault",
        description: "Create Learning/.srs/config.json in a vault. Set installSkills to also copy skills into .agents/skills for agents that do not load plugins.",
        inputSchema: objectSchema({
          installSkills: { type: "boolean", default: false }
        }),
        create: true,
        run: (ctx, input) => init(ctx, { skills: input.installSkills === true })
      }
    ];
  }
});

// src/cli.js
init_store();
init_engine();
var args = process.argv.slice(2);
var has = (flag) => args.includes(flag);
var valueAfter = (flag) => {
  const index = args.indexOf(flag);
  return index === -1 ? void 0 : args[index + 1];
};
var format = (value) => typeof value === "string" ? value : JSON.stringify(value, null, 2);
var emit = (value) => process.stdout.write(
  has("--json") ? canonicalJson(value) : `${format(value)}
`
);
async function readStdinJson() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  if (!text.trim()) throw new Error("review requires a JSON object on stdin");
  return JSON.parse(text);
}
function usage() {
  return `Usage: learning-srs <command> [--json] [--vault PATH]

Commands:
  init [--force] [--no-skills]
  cards validate|list|scan
  due [--limit N]
  deck [--limit N]
  next
  review --stdin
  rebuild [--check]
  status
  history CARD_ID
  doctor
  mcp            run the MCP server on stdio`;
}
async function main() {
  if (has("--help") || !args.length)
    return process.stdout.write(`${usage()}
`);
  if (args[0] === "mcp") {
    const { serve: serve2 } = await Promise.resolve().then(() => (init_mcp(), mcp_exports));
    return serve2();
  }
  const start = valueAfter("--vault") || process.env.LEARNING_SRS_VAULT || process.cwd();
  const ctx = await openVault(start, {
    allowCreate: args[0] === "init"
  });
  const limit = valueAfter("--limit");
  const [command, sub] = args;
  if (command === "init")
    return emit(
      await init(ctx, {
        skills: !has("--no-skills"),
        force: has("--force")
      })
    );
  if (command === "cards" && sub === "validate")
    return emit(await validate(ctx));
  if (command === "cards" && sub === "list")
    return emit(await list(ctx));
  if (command === "cards" && sub === "scan")
    return emit(await scan(ctx));
  if (command === "due") return emit(await due(ctx, { limit }));
  if (command === "deck") return emit(await deck(ctx, { limit }));
  if (command === "next") return emit(await next(ctx));
  if (command === "review")
    return emit(await review(ctx, await readStdinJson()));
  if (command === "rebuild")
    return emit(await rebuild(ctx, { check: has("--check") }));
  if (command === "status") return emit(await status(ctx));
  if (command === "history") return emit(await history(ctx, sub));
  if (command === "doctor") return emit(await doctor(ctx));
  throw new Error(usage());
}
main().catch((error) => {
  process.stderr.write(
    `${has("--json") ? canonicalJson({ error: error.message }) : `Error: ${error.message}
`}`
  );
  process.exitCode = 1;
});
